#!/usr/bin/env bash
set -euo pipefail

# Install hearth CLI and Pi model-switching extension on Apple Silicon.
REPO_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v splash >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "Installing Splash via Homebrew..."
    brew install incoai/tap/splash
  else
    echo "Warning: Homebrew not found. Install Splash manually: brew install incoai/tap/splash" >&2
  fi
fi

chmod +x "${REPO_DIR}/bin/hearth"
mkdir -p "${HOME}/.local/bin"
if [[ "$(readlink "${HOME}/.local/bin/hearth" 2>/dev/null || true)" != "${REPO_DIR}/bin/hearth" ]]; then
  ln -sf "${REPO_DIR}/bin/hearth" "${HOME}/.local/bin/hearth"
fi
echo "Linked ~/.local/bin/hearth -> ${REPO_DIR}/bin/hearth"

mkdir -p "${HOME}/.pi/agent/extensions"
if [[ "$(readlink "${HOME}/.pi/agent/extensions/hearth-switch.ts" 2>/dev/null || true)" != "${REPO_DIR}/pi/hearth-switch.ts" ]]; then
  ln -sf "${REPO_DIR}/pi/hearth-switch.ts" "${HOME}/.pi/agent/extensions/hearth-switch.ts"
fi
echo "Linked ~/.pi/agent/extensions/hearth-switch.ts -> ${REPO_DIR}/pi/hearth-switch.ts"

if [[ -z "${HF_TOKEN:-}" && ! -f "${HOME}/.cache/huggingface/token" ]]; then
  echo ""
  echo "Optional: Save a read-only Hugging Face token to avoid Hub rate limits:"
  echo "  echo 'export HF_TOKEN=\"hf_...\"' >> ~/.zshrc.local && chmod 600 ~/.zshrc.local"
fi

echo ""
echo "Done. Run 'hearth use qwen36 --wait 1800' or 'hearth pi' to start."
