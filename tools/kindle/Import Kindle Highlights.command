#!/bin/bash
# Double-click this in Finder to import your Kindle highlights.
# It runs import_kindle_highlights.py from this same folder.
cd "$(dirname "$0")" || exit 1
echo "── Reading List · Kindle highlight import ──"
python3 import_kindle_highlights.py "$@"
echo ""
echo "Done. You can close this window."
