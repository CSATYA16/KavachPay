#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [ ! -x "$ROOT_DIR/backend/.venv/bin/uvicorn" ]; then
  echo "Error: backend/.venv not found. Create it with:"
  echo "  python3.12 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements.txt"
  exit 1
fi

if [ ! -d "$ROOT_DIR/node_modules" ]; then
  echo "Installing frontend dependencies..."
  npm install --legacy-peer-deps
fi

cleanup() {
  echo ""
  echo "Shutting down KavachPay servers..."
  if [ -n "${BACKEND_PID:-}" ] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    kill "$BACKEND_PID" 2>/dev/null || true
  fi
  if [ -n "${FRONTEND_PID:-}" ] && kill -0 "$FRONTEND_PID" 2>/dev/null; then
    kill "$FRONTEND_PID" 2>/dev/null || true
  fi
  wait 2>/dev/null || true
  exit 0
}

trap cleanup INT TERM

echo "Starting KavachPay FastAPI backend on http://localhost:8000 ..."
"$ROOT_DIR/backend/.venv/bin/uvicorn" main:app --app-dir "$ROOT_DIR/backend" --host 0.0.0.0 --port 8000 &
BACKEND_PID=$!

echo "Starting KavachPay Vite frontend on http://0.0.0.0:3000 ..."
npm run dev -- --host 0.0.0.0 &
FRONTEND_PID=$!

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}' || true)"

echo ""
echo "KavachPay & BharatFlow UPI Sandbox are running!"
echo "  Studio (Desktop) : http://localhost:3000"
echo "  Standalone Mobile: http://localhost:3000/?mode=mobile"
if [ -n "$LAN_IP" ]; then
  echo "  Phone (UPI App)  : http://${LAN_IP}:3000/?mode=mobile"
  echo "  Phone (Guardian) : http://${LAN_IP}:3000/?mode=guardian"
fi
echo "  Backend Health   : http://localhost:8000/api/health"
echo "Press Ctrl+C to stop both servers."
echo ""

wait "$BACKEND_PID" "$FRONTEND_PID"
