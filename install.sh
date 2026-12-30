#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
root=$(pwd -P)
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ "$(uname)" != Darwin ]]; then echo "Use install.ps1 on Windows. This installer requires macOS."; exit 1; fi
data="${RELAY_DATA:-$HOME/Library/Application Support/Relay}"
mkdir -p "$data" "$HOME/.local/bin" "$HOME/Applications"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]<22))'; then
  brew install node
fi
command -v whisper-cli >/dev/null || brew install whisper-cpp
command -v gh >/dev/null || brew install gh
command -v git >/dev/null || brew install git
model="$data/turbo.bin"
hash=394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2
verify() { [[ "$(shasum -a 256 "$1" | cut -d' ' -f1)" == "$hash" ]]; }
if [[ ! -f "$model" ]] || ! verify "$model"; then
  echo "Installing local Whisper speech recognition (574 MB)…"
  curl -fLsS --retry 3 https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin -o "$model.part"
  verify "$model.part" || { echo "Whisper checksum failed"; exit 1; }
  mv "$model.part" "$model"
fi
if [[ ! -x "Relay Bridge.app/Contents/MacOS/RelayBridge" ]]; then
  ./build-bridge.sh || echo "Desktop chats need Xcode Command Line Tools. Rerun after installing them."
fi
for dest in "$HOME/.local/bin/relay" "$HOME/Applications/Relay.command"; do
  if [[ -e "$dest" || -L "$dest" ]]; then
    if [[ ! -L "$dest" || "$(readlink "$dest")" != "$root/Start Relay.command" ]]; then
      echo "Keeping existing $dest"
    fi
  else
    ln -s "$root/Start Relay.command" "$dest"
  fi
done
exec node launch.mjs
