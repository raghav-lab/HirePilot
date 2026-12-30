#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
python3 -c 'import sys;assert sys.version_info>=(3,10),"Python 3.10+ required"'
node -e 'if (+process.versions.node.split(".")[0]<22) throw Error("Use Node.js 22 or newer")'
if [ ! -x .venv/bin/python ];then python3 -m venv .venv;fi
.venv/bin/python -m pip install -q --upgrade pip
.venv/bin/python -m pip install -q -r requirements.txt
npm ci
npm run build
npm test
.venv/bin/python -m unittest discover -s tests
tempdir=$(mktemp -d)
trap 'rm -rf "$tempdir"' EXIT
.venv/bin/python hosting/build.py "$tempdir/service.mjs"
node tests/worker.mjs "$tempdir/service.mjs"
echo "Checks finished. No applications or messages were sent."
