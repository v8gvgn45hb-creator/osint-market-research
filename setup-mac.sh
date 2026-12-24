#!/bin/bash
# Sets up the AI router and the searchable history on a Mac. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"; here=$PWD
say() { printf '\n\033[1m%s\033[0m\n' "$1"; }
yes() { local a; read -r -p "$1 [y/N] " a; [[ $a == [yYjJ]* ]]; }

say "1. Checking what is installed"
command -v node >/dev/null || { echo "Node.js is missing. Install it from https://nodejs.org, open a new Terminal window and run this again."; exit 1; }
node -e 'const [a,b]=process.versions.node.split(".");process.exit(a>22||a==22&&b>=13?0:1)' || { echo "Node.js $(node -v) is too old. Install the current version from https://nodejs.org and run this again."; exit 1; }
echo "Node.js $(node -v)"
command -v claude >/dev/null && echo "Claude Code found" || echo "Claude Code not found. The desktop app can still be connected."

say "2. Names the router and the history must hold back"
terms="$here/ai-router/blocked-terms.txt"
[ -f "$terms" ] || { echo "# One term per line" > "$terms"; chmod 600 "$terms"; }
echo "Type client, employer and project names, one per line. Press Enter on an empty line when you are done."
while read -r -p "> " t && [ -n "$t" ]; do grep -qixF -- "$t" "$terms" || printf '%s\n' "$t" >> "$terms"; done
echo "$(grep -cv '^#' "$terms" || true) names are blocked. They are stored only in $terms"

say "3. Claude Code and Codex logs"
export AI_HISTORY_LOGS=no
yes "May their logs on this Mac become searchable? Say no if you use them for client work." && AI_HISTORY_LOGS=yes

say "4. Installing"
(cd ai-router && npm install --no-fund --no-audit --loglevel=error)
(cd ai-memory && npm install --no-fund --no-audit --loglevel=error)

say "5. ChatGPT, through Codex"
if yes "Connect your ChatGPT account?"; then
  command -v codex >/dev/null || npm install -g @openai/codex || echo "That failed. If it says EACCES, install Codex with: brew install --cask codex"
  if command -v codex >/dev/null; then codex login status >/dev/null 2>&1 && echo "Already signed in" || codex login || echo "Not signed in yet. Run later: codex login"; fi
fi

say "6. Gemini"
if yes "Connect Gemini? You need a key from https://aistudio.google.com"; then
  echo "Paste the key when asked. It stays invisible and goes into your Mac's Keychain."
  security add-generic-password -U -a "$(id -un)" -s "ai-router GEMINI_API_KEY" -w || echo "The key was not saved. Run this script again to retry."
fi

say "7. Connecting Claude"
(cd ai-memory && node --disable-warning=ExperimentalWarning cli.mjs setup)
rc="$HOME/.zshrc"; line="alias ai-continue='node --disable-warning=ExperimentalWarning \"$here/ai-memory/cli.mjs\" continue'"
grep -qF "alias ai-continue=" "$rc" 2>/dev/null || printf '\n# Carry on with ChatGPT when the Claude limit runs out\n%s\n' "$line" >> "$rc"

say "Done. Open a new Terminal window, start claude, and ask: List the models you can ask."
