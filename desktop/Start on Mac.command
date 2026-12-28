#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
if ! command -v node >/dev/null; then
  echo "Node.js is needed first. Opening the download page."
  echo "Install the LTS version, then double-click this file again."
  open https://nodejs.org
  exit 1
fi
if [ ! -f node_modules/.installed ]; then
  echo "Setting up for the first time. This can take a minute."
  npm install || { echo "Setup did not finish. Check your internet connection and try again."; exit 1; }
  touch node_modules/.installed
fi
echo "Keep this window open while you use the app."
node server/index.js --open
