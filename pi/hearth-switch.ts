import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
	ProviderChatModelConfig,
} from "@earendil-works/pi-coding-agent";

interface HearthModelSpec {
	alias: string;
	id: string;
	name: string;
	label: string;
	rank: number;
	contextWindow: number;
	maxTokens: number;
}

const RAM_ONLY_MODELS: readonly HearthModelSpec[] = [
	{
		alias: "qwen36",
		id: "unsloth/Qwen3.6-35B-A3B-GGUF:UD-Q4_K_M",
		name: "Qwen3.6-35B-A3B (qwen36)",
		label: "fast MoE · RAM-only",
		rank: 1,
		contextWindow: 131072,
		maxTokens: 32768,
	},
	{
		alias: "muse",
		id: "mlx-community/Muse-Glimmer-1.5-30B-MLX-4bit",
		name: "Muse-Glimmer-1.5-30B (muse)",
		label: "coding · RAM-only",
		rank: 2,
		contextWindow: 131072,
		maxTokens: 32768,
	},
];

const OPTIONAL_MODELS: readonly HearthModelSpec[] = [
	{
		alias: "qwen4",
		id: "unsloth/Qwen4-35B-A3B-GGUF:UD-Q4_K_M",
		name: "Qwen4-35B-A3B (qwen4)",
		label: "streams PLE on 36 GB",
		rank: 3,
		contextWindow: 131072,
		maxTokens: 32768,
	},
];

const ALL_SPECS: readonly HearthModelSpec[] = [...RAM_ONLY_MODELS, ...OPTIONAL_MODELS];
const SPEC_BY_ID = new Map(ALL_SPECS.map((spec) => [spec.id, spec]));
const SPEC_BY_ALIAS = new Map(ALL_SPECS.map((spec) => [spec.alias, spec]));

function getSplashPort(): string {
	return process.env.SPLASH_PORT?.trim() || "8080";
}

function getHearthBinary(): string {
	const localBin = join(homedir(), ".local", "bin", "hearth");
	return existsSync(localBin) ? localBin : "hearth";
}

function readActiveStateModel(): string | undefined {
	const statePath = join(homedir(), ".config", "hearth", "state");
	if (!existsSync(statePath)) return undefined;
	try {
		const raw = readFileSync(statePath, "utf8");
		for (const line of raw.split("\n")) {
			if (line.startsWith("MODEL=")) {
				return line.slice("MODEL=".length).trim();
			}
		}
	} catch {
		return undefined;
	}
	return undefined;
}

function toProviderModel(spec: HearthModelSpec): ProviderChatModelConfig {
	return {
		id: spec.id,
		name: spec.name,
		label: spec.label,
		rank: spec.rank,
		reasoning: true,
		thinkingLevelMap: {
			off: "none",
			low: "low",
			medium: "medium",
			high: "high",
			xhigh: "xhigh",
		},
		input: ["text", "image"],
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		contextWindow: spec.contextWindow,
		maxTokens: spec.maxTokens,
		compat: {
			supportsMidConvoSystemMessages: true,
		},
	};
}

async function getLoadedSplashModelIds(port: string): Promise<Set<string>> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 1500);
	try {
		const response = await fetch(`http://127.0.0.1:${port}/v1/models`, {
			signal: controller.signal,
		});
		if (!response.ok) return new Set();
		const payload = (await response.json()) as { data?: Array<{ id?: string }> };
		const ids = new Set<string>();
		for (const entry of payload.data ?? []) {
			if (typeof entry?.id === "string") {
				ids.add(entry.id);
			}
		}
		return ids;
	} catch {
		return new Set();
	} finally {
		clearTimeout(timer);
	}
}

export default function hearthSwitchExtension(pi: ExtensionAPI): void {
	const port = getSplashPort();
	const providerName = `splash-${port}`;
	const hearthBin = getHearthBinary();

	// Keep the two RAM-only models in Pi's switcher; include qwen4 only if currently active.
	const initialSpecs: HearthModelSpec[] = [...RAM_ONLY_MODELS];
	const activeModel = readActiveStateModel();
	if (activeModel && !initialSpecs.some((spec) => spec.id === activeModel)) {
		const extra = SPEC_BY_ID.get(activeModel);
		if (extra) initialSpecs.push(extra);
	}

	const apiKey = process.env.SPLASH_API_KEY ? "!printenv SPLASH_API_KEY" : "local";
	pi.registerProvider(providerName, {
		baseUrl: `http://127.0.0.1:${port}/v1`,
		api: "openai-completions",
		apiKey,
		models: initialSpecs.map(toProviderModel),
	});

	let switchQueue: Promise<void> = Promise.resolve();
	let switchingModelId: string | null = null;
	let activeSwitch: Promise<boolean> | null = null;

	function readLastErrHint(): string | undefined {
		const errPath = join(homedir(), "Library", "Logs", "hearth.err.log");
		if (!existsSync(errPath)) return undefined;
		try {
			const lines = readFileSync(errPath, "utf8").trim().split("\n").slice(-5);
			const match = [...lines].reverse().find((line) => line.startsWith("error:"));
			return match?.trim();
		} catch {
			return undefined;
		}
	}

	async function ensureSplashModel(spec: HearthModelSpec, ctx: ExtensionContext): Promise<boolean> {
		if (activeSwitch && switchingModelId === spec.id) {
			return activeSwitch;
		}

		// Serialize all LaunchAgent switches so two hearth calls never collide on com.user.hearth.
		const previous = switchQueue;
		let releaseQueue!: () => void;
		switchQueue = new Promise<void>((resolve) => {
			releaseQueue = resolve;
		});

		const run = (async () => {
			await previous;

			const loaded = await getLoadedSplashModelIds(port);
			if (loaded.has(spec.id)) {
				return true;
			}

			switchingModelId = spec.id;
			ctx.ui.setStatus("hearth", `Switching Splash -> ${spec.alias}...`);
			ctx.ui.notify(
				`Switching Splash to ${spec.alias} (${spec.label}). First run downloads weights.`,
				"info",
			);

			const result = await pi.exec(hearthBin, ["use", spec.alias, "--wait", "1800"]);
			ctx.ui.setStatus("hearth", undefined);

			if (result.code !== 0) {
				const errHint = readLastErrHint();
				const errText = (result.stderr || result.stdout || "hearth use failed").trim();
				const lastLine = errHint || errText.split("\n").pop() || "hearth use failed";
				ctx.ui.notify(`Failed to switch Splash to ${spec.alias}: ${lastLine}`, "error");
				return false;
			}

			ctx.ui.notify(`Splash ready: ${spec.alias}`, "info");
			return true;
		})();

		activeSwitch = run;
		try {
			return await run;
		} finally {
			if (activeSwitch === run) {
				activeSwitch = null;
				switchingModelId = null;
			}
			releaseQueue();
		}
	}

	// Automatically hot-swap Splash when the user picks a different local model in /model or Ctrl+P.
	pi.on("model_select", async (event, ctx) => {
		if (event.model.provider !== providerName) return;
		const spec = SPEC_BY_ID.get(event.model.id);
		if (!spec) return;

		const ok = await ensureSplashModel(spec, ctx);
		if (!ok && event.previousModel && event.previousModel.id !== event.model.id) {
			await pi.setModel(event.previousModel);
		}
	});

	pi.registerCommand("hearth", {
		description: "Switch local RAM-only Splash model (qwen36 or muse), check status, or release RAM",
		getArgumentCompletions(prefix) {
			const items = [
				{ value: "qwen36", label: "qwen36 — Qwen3.6-35B-A3B (fast MoE, RAM-only)" },
				{ value: "muse", label: "muse — Muse-Glimmer-1.5-30B (coding, RAM-only)" },
				{ value: "status", label: "status — Show active Splash model and GPU cap" },
				{ value: "release", label: "release — Unwire Splash GPU memory now" },
			];
			const needle = prefix.trim().toLowerCase();
			return needle ? items.filter((item) => item.value.startsWith(needle)) : items;
		},
		async handler(args, ctx) {
			let choice = args.trim().toLowerCase();

			if (!choice) {
				const options = RAM_ONLY_MODELS.map((spec) => `${spec.alias} — ${spec.name} (${spec.label})`);
				const selected = await ctx.ui.select("Switch Splash model (RAM-only)", options);
				if (!selected) return;
				choice = selected.split(" — ")[0].trim();
			}

			if (choice === "status" || choice === "release") {
				const result = await pi.exec(hearthBin, [choice]);
				const output = (result.stdout || result.stderr || "").trim();
				ctx.ui.notify(output || `hearth ${choice} finished`, result.code === 0 ? "info" : "error");
				return;
			}

			if (choice === "qwen3.6") choice = "qwen36";
			if (choice === "muse-glimmer") choice = "muse";

			const spec = SPEC_BY_ALIAS.get(choice);
			if (!spec) {
				ctx.ui.notify("Use: /hearth qwen36 | /hearth muse | /hearth status | /hearth release", "warning");
				return;
			}

			const ok = await ensureSplashModel(spec, ctx);
			if (!ok) return;

			const model = ctx.modelRegistry.find(providerName, spec.id);
			if (!model) {
				ctx.ui.notify(`Model ${spec.id} is not registered under ${providerName}.`, "error");
				return;
			}
			await pi.setModel(model);
		},
	});
}
