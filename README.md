<div align="center">

<img src="assets/logo.png" alt="hearth logo" width="144" height="144" />

# hearth

**The warm, on-demand local LLM engine behind your coding agents and personal AI hub.**

A fast, zero-boot controller for [**Splash**](https://github.com/incoai/splash) on Apple Silicon — built to power [**Pi**](https://pi.dev) and [**Atrium**](https://github.com/sudhamstarun/atrium) with one-command model switching, coupled GPU memory limits, and instant RAM reclaim.

<p>
  <img src="https://img.shields.io/badge/macOS-Apple%20Silicon%20(M3%2B)-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS Apple Silicon M3+" />
  <img src="https://img.shields.io/badge/engine-Splash%201.9%2B-FF6B35?style=flat-square" alt="Splash 1.9+" />
  <img src="https://img.shields.io/badge/shell-bash-1F2937?style=flat-square&logo=gnubash&logoColor=white" alt="Bash" />
  <img src="https://img.shields.io/badge/boot%20overhead-0%25%20CPU%20%7C%200%20MB-FFB84D?style=flat-square" alt="Zero boot overhead" />
  <img src="https://img.shields.io/badge/API-OpenAI%20%2F%20v1-10A37F?style=flat-square" alt="OpenAI /v1 compatible" />
</p>

[Quick Start](#-quick-start) · [Why hearth?](#-why-hearth) · [Commands](#-commands) · [Models & Profiles](#-models--gpu-profiles) · [Atrium & Mac Studio](#-pairing-with-atrium--scaling-up)

</div>

---

## ⚡ Quick Start

```sh
hearth pi            # Start Splash (qwen36) if stopped, then launch Pi
hearth pi muse       # Switch to Muse-Glimmer-1.5-30B and launch Pi
hearth use muse      # Swap to Muse-Glimmer-1.5-30B-MLX-4bit in one command
hearth release       # Unwire GPU memory immediately (keeps server warm)
hearth stop          # Stop Splash and reset iogpu.wired_limit_mb=0
```

---

## 🔥 Why `hearth`?

Running `splash serve` by hand means juggling `sudo sysctl`, port collisions, long flags, crash loops, and client configs every time you switch models or close your laptop. `hearth` wraps all of that into a single bash CLI with zero background footprint:

- **Zero-boot LaunchAgent.** Renders the plist to `~/.config/hearth/com.user.hearth.plist` via Python `plistlib` — never `~/Library/LaunchAgents/`. Nothing starts on reboot.
- **Coupled GPU memory cap.** Raises `iogpu.wired_limit_mb` when you start and resets it to `0` on `hearth stop`. Auto-scales from `hw.memsize`.
- **Zero-reconfig model switching.** Advertises a stable `--served-model-name local` alias alongside the real model ID. Atrium stays pointed at `local` permanently, while `splash pi` picks up exact context limits, vision flags, and thinking maps automatically.
- **Race-free restarts & fail-fast errors.** Waits for both `launchctl` exit and TCP port release before re-binding, verifies `/ready` *and* the active model ID on `/v1/models`, preserves state across `restart`, and aborts immediately on startup crashes instead of hanging.
- **RAM-only defaults.** Caps context at `128K`, disables SSD prefix caching completely (`--max-cache-disk 0`), and uses `--idle-release 10m` for automatic memory reclaim.
- **In-Pi model switching.** Symlink `pi/hearth-switch.ts` into `~/.pi/agent/extensions/` to switch between `qwen36` and `muse` directly inside Pi via `/model`, `Ctrl+P`, or `/hearth`.
- **Loopback-safe.** Binds to `127.0.0.1:8080` so it never collides with Atrium on port `8000`, and passes `--noproxy '*'` on all local health checks.

---

## 🏗 How It Fits Together

```mermaid
flowchart LR
    Pi["Pi Coding Agent<br/>(splash pi)"] -->|"http://127.0.0.1:8080/v1"| Hearth
    Atrium["Atrium Hub<br/>(:8000 · model=local)"] -->|"ATRIUM_LLM_LIFECYCLE=hearth"| Hearth
    Hearth["hearth<br/>on-demand launchd + sysctl"] --> Splash["Splash 1.9+<br/>Metal · DFlash2 · 128K ctx"]
    Splash --> RAM["Unified Memory<br/>30 GB cap · idle-release 10m"]
    Splash --> SSD["Persistent Prefix Cache<br/>16G quota · 100G/day cap"]
```

---

## 📦 Installation

### 1. Clone and run the installer

```sh
git clone https://github.com/sudhamstarun/hearth.git ~/Developer/hearth
~/Developer/hearth/install.sh
```

`install.sh` installs Splash if needed, links `~/.local/bin/hearth`, and links `~/.pi/agent/extensions/hearth-switch.ts` for in-Pi model switching.

### 2. Set `SPLASH_PORT` and `HF_TOKEN`

Your dotfiles `.zshrc` sets `SPLASH_PORT=8080` and loads `~/.zshrc.local`. Add a free read-only Hugging Face token in `~/.zshrc.local` to avoid Hub rate limits:

```sh
echo 'export HF_TOKEN="hf_your_token_here"' >> ~/.zshrc.local
chmod 600 ~/.zshrc.local
source ~/.zshrc.local
```

### 3. *(Optional)* Passwordless GPU cap

Skip `sudo` password prompts on `start` / `stop` with a rule scoped strictly to `iogpu.wired_limit_mb`:

```sh
echo "$(whoami) ALL=(root) NOPASSWD: /usr/sbin/sysctl iogpu.wired_limit_mb=*" \
  | sudo tee /etc/sudoers.d/hearth-wired-limit >/dev/null
sudo chmod 0440 /etc/sudoers.d/hearth-wired-limit
sudo visudo -c -f /etc/sudoers.d/hearth-wired-limit
```

---

## 🎮 Commands

| Command | Description |
| :--- | :--- |
| `hearth pi [qwen36\|muse\|qwen4] [--profile <p>] [args...]` | Start or switch Splash if needed, then run `splash pi --port 8080 -- [args...]` |
| `hearth start [model] [--profile <p>] [--wait <s>]` | Start Splash via on-demand LaunchAgent *(alias: `on`)* |
| `hearth stop` | Stop LaunchAgent and reset `iogpu.wired_limit_mb=0` *(alias: `off`)* |
| `hearth restart [model] [--profile <p>]` | Stop and start Splash (keeps active model and profile when omitted) |
| `hearth use <model> [--profile <p>]` | Switch to `qwen36`, `muse`, `qwen4`, or any `OWNER/REPO[:VARIANT]` |
| `hearth release` | Call `POST /v1/memory/release` to free GPU memory now *(keeps server ready)* |
| `hearth status` | Show service state, active model, profile, GPU cap, and API health |
| `hearth models` | Show configured aliases and models installed in Splash |
| `hearth logs` | Tail `~/Library/Logs/hearth.err.log` *(download progress is in `hearth.out.log`)* |
| `hearth help` | Print CLI usage |

---

## 🧠 Models & GPU Profiles

### Built-in model aliases

| Alias | Model ID | KV Format | Highlights |
| :--- | :--- | :--- | :--- |
| `qwen36` *(default)* | `unsloth/Qwen3.6-35B-A3B-GGUF:UD-Q4_K_M` | `int8` | Fast 3B-active MoE, RAM-only on 36 GB, vision, DFlash2 draft |
| `muse` / `muse-glimmer` | `mlx-community/Muse-Glimmer-1.5-30B-MLX-4bit` | `q4_gs32_zpf16` | Strong coding & agent dense model, RAM-only on 36 GB, vision, DFlash2 draft |
| `qwen4` *(optional)* | `unsloth/Qwen4-35B-A3B-GGUF:UD-Q4_K_M` | `nvfp4` | 1M context, streams 11.5 GB PLE table from SSD on 36 GB |

Pass any other Hugging Face model ref directly with `hearth use OWNER/REPO[:VARIANT]` (defaults to `kv=int8`). Passing the full ID of `qwen4` or `muse` keeps its tuned KV format automatically.

### GPU wired memory profiles

Profiles scale automatically from `hw.memsize`:

| Profile | Leaves for macOS | 36 GB M3 Pro Cap | Best for |
| :--- | :--- | :--- | :--- |
| `max` *(default)* | `6 GB` | **`30 GB`** (`30720 MB`) | Peak coding speed & long context |
| `balanced` | `12 GB` | **`24 GB`** (`24576 MB`) | Heavy multitasking (browser, Docker, IDE) |
| `safe` | Stock macOS | **`0`** *(no `sudo`)* | Quick runs without changing kernel limits |

### Verified snapshot · M3 Pro (36 GB)

Observed with `qwen4` (`unsloth/Qwen4-35B-A3B-GGUF:UD-Q4_K_M`, `max` profile):

- **Cached weight load:** `7.78 s`
- **Routed experts in memory:** `19,233 MiB` (fully resident)
- **Embedding table:** `10,986 MiB` streamed from SSD (`190 MiB` row cache, 32 readers)
- **Default cap:** `128K` context (`MAX_CONTEXT="128K"`; model supports up to `1024K`)
- **Persistent prefix cache:** `15.9 GiB` SSD quota, `100.0 GiB/day` write budget

---

## ⚙️ Configuration

Edit [`config.env`](config.env) to tune defaults — `hearth` compares the rendered plist on start and automatically restarts if any setting changes.

| Key | Default | Purpose |
| :--- | :--- | :--- |
| `SPLASH_HOST` | `127.0.0.1` | Bind host (`0.0.0.0` and IPv6 are normalized for health checks) |
| `SPLASH_PORT` | `${SPLASH_PORT:-8080}` | Listen port (avoids Atrium on `8000`) |
| `SERVED_MODEL_NAME` | `local` | Stable alias accepted alongside the real model ID |
| `DEFAULT_MODEL` | `qwen36` | Model started when none is specified |
| `MAX_CONTEXT` | `128K` | Context cap passed as `--max-context` |
| `IDLE_RELEASE` | `10m` | Idle duration before Splash unwires GPU memory |
| `MAX_CONCURRENT_REQUESTS` | `2` | State arenas (tuned for Pi + Atrium on 36 GB) |
| `PERSISTENT_CACHE` | `0` | Keep SSD cache across restarts (`1` requires `MAX_CACHE_DISK > 0`) |
| `MAX_CACHE_DISK` | `0` | SSD prefix-cache quota (`0` disables SSD prefix caching completely) |
| `MAX_CACHE_DISK_WRITES` | `0` | Daily SSD write budget (ignored when `MAX_CACHE_DISK=0`) |
| `DEFAULT_PROFILE` | `max` | Default GPU wired memory profile |

---

## 🏛 Pairing with Atrium & Scaling Up

### Local laptop (M3 Pro 36 GB)

Add these lines to Atrium's `.env`:

```dotenv
ATRIUM_LLM_PROVIDER=openai
ATRIUM_LLM_BASE_URL=http://127.0.0.1:8080
ATRIUM_LLM_LIFECYCLE=hearth
ATRIUM_LLM_MAX_CONCURRENCY=1
ATRIUM_MODEL=local
ATRIUM_FAST_MODEL=local
ATRIUM_DRAFT_MODEL=local
ATRIUM_FAST_MODEL_THINK=false
ATRIUM_MAIL_SYNC_INTERVAL_SECONDS=1800
```

- `atrium up` starts `hearth` if stopped, then brings up Atrium + Tailscale Serve.
- `atrium down` stops everything cleanly (`atrium down --keep-llm` leaves `hearth` running for Pi).
- Raising `ATRIUM_MAIL_SYNC_INTERVAL_SECONDS` to `1800` stops mail polling from waking Splash immediately after `--idle-release 10m`.

### Future Mac Studio (128 GB over Tailscale)

1. Run `~/Developer/hearth/install.sh` on the Mac Studio.
2. Add machine-local overrides in `~/Developer/hearth/config.local.env` (gitignored):

```dotenv
DEFAULT_MODEL="qwen4"
IDLE_RELEASE="off"
MAX_CONTEXT="256K"
MAX_CONCURRENT_REQUESTS="4"
```

3. Expose Splash with `tailscale serve --bg 8080`, stop `hearth` on the laptop, and update 3 lines in Atrium's `.env`:

```dotenv
ATRIUM_LLM_LIFECYCLE=external
ATRIUM_LLM_BASE_URL=https://studio.<your-tailnet>.ts.net
ATRIUM_LLM_MAX_CONCURRENCY=2
```

---

## 🗂 Logs & Runtime Files

| Path | Purpose |
| :--- | :--- |
| `~/.config/hearth/com.user.hearth.plist` | Rendered on-demand LaunchAgent plist |
| `~/.config/hearth/state` | Active model, KV format, profile, and port |
| `~/Library/Logs/hearth.out.log` | Splash startup, downloads, warmup, and `Ready` banner |
| `~/Library/Logs/hearth.err.log` | Splash engine telemetry, cache stats, and errors |
| `~/Library/Caches/Splash/prefix-cache/` | Persistent encrypted KV prefix cache |

---

<div align="center">

<sub>Built to pair with <a href="https://github.com/sudhamstarun/atrium"><b>atrium</b></a> · Powered by <a href="https://github.com/incoai/splash"><b>Splash</b></a> · Unofficial utility, not affiliated with Inco AI.</sub>

</div>
