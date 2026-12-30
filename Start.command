#!/bin/bash
set -eu
cd "$(dirname "$0")"
python3 -c 'import sys;assert sys.version_info>=(3,10),"Install Python 3.10 or later from python.org"'
if [ ! -f .venv/bin/python ]; then python3 -m venv .venv; fi
.venv/bin/python -m pip install -q -r requirements.txt
echo "Open http://127.0.0.1:9031 and leave this window running. Press Control-C to stop."
if [ "$(uname)" = Darwin ]; then (sleep 3;open http://127.0.0.1:9031) & fi
exec .venv/bin/python server.py
