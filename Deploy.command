#!/bin/bash
set -eu
cd "$(dirname "$0")"
command -v npx >/dev/null || { echo "Install Node.js 22+ from https://nodejs.org/ and try again."; exit 1; }
echo "Deploying the HirePilot app on your Cloudflare account. Only web/ and the Cloudflare worker are published."
npx --yes wrangler@4 login
npx --yes wrangler@4 deploy
echo "Copy the deployment URL above. Optional Chrome pairing setup follows."
read -r -p "Generate an extension for this address? [y/N] " reply
case "$reply" in y|Y) python3 extension-site.py ;; esac
