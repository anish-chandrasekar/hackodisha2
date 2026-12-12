#!/bin/bash
set -e
cd "$(dirname "$0")"
PY=python3
if [ -x .venv/bin/python ]; then PY=.venv/bin/python; fi
if ! "$PY" -c 'import fastapi, uvicorn, multipart, httpx, dotenv' 2>/dev/null || ! "${PDF_PYTHON:-$PY}" -c 'import pypdfium2, PIL' 2>/dev/null; then
  echo "Installing the app dependencies into .venv"
  python3 -m venv .venv
  PY=.venv/bin/python
  "$PY" -m pip install -r requirements.txt
fi
echo "KFS-Proof  http://127.0.0.1:8121"
if [ "$(uname)" = Darwin ]; then (sleep 2; open http://127.0.0.1:8121) & fi
exec "$PY" -m uvicorn backend.main:app --host 127.0.0.1 --port 8121 --no-access-log
