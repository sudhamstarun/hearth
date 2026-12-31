# hearth

On-demand local Splash 1.9.3 controller for Apple Silicon. Powers **Pi** and **Atrium** with zero boot overhead.

## Setup

```sh
chmod +x ~/Developer/hearth/bin/hearth
ln -sf ~/Developer/hearth/bin/hearth ~/.local/bin/hearth
```

Add to `~/.zshrc`:

```sh
export SPLASH_PORT=8080
```

## Daily commands

```sh
hearth pi            # Start Splash if stopped, then open Pi
hearth use qwen4     # Switch to Qwen4-35B-A3B-GGUF:UD-Q4_K_M (kv=nvfp4)
hearth use muse      # Switch to Muse-Glimmer-1.5-30B-MLX-4bit (kv=q4_gs32_zpf16)
hearth release       # Free GPU memory now (keeps server ready)
hearth status        # Show service, active model, GPU cap, and API health
hearth stop          # Stop Splash and reset iogpu.wired_limit_mb=0
```

## Notes

- Splash runs on `http://127.0.0.1:8080` so it never collides with Atrium on port `8000`.
- `--served-model-name local` lets Atrium point at `local` permanently across model switches.
- The LaunchAgent plist lives in `~/.config/hearth/com.user.hearth.plist`, never `~/Library/LaunchAgents/`.
- Edit [config.env](config.env) to change defaults (`DEFAULT_MODEL`, `MAX_CONTEXT`, `IDLE_RELEASE`, cache limits, and RAM profiles).
