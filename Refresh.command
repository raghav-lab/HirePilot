#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ];then echo 'Run Start.command once first.';exit 1;fi
mkdir -p private
.venv/bin/python collect.py examples/boards.json private/openings.csv
echo "Use Discover → Import jobs to load private/openings.csv."
