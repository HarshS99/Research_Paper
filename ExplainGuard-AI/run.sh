#!/bin/bash
# ==============================================================================
# ExplainGuard AI — One-Click Launch Script
# Starts FastAPI Backend (Port 8000) and React Vite Frontend (Port 5173)
# ==============================================================================

set -e
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_ROOT"

echo "=================================================================="
echo "  ExplainGuard AI: Real-Time Explainable Fraud Detection System"
echo "  Project BT0593 · Galgotias University · SDG Goal 16"
echo "=================================================================="

# Detect Framework Python
if [ -f "/Library/Frameworks/Python.framework/Versions/3.10/bin/python3" ]; then
    PY="/Library/Frameworks/Python.framework/Versions/3.10/bin/python3"
    UVICORN="/Library/Frameworks/Python.framework/Versions/3.10/bin/uvicorn"
else
    PY="python3"
    UVICORN="uvicorn"
fi

echo "[1/3] Checking Model Artifacts & Database..."
if [ ! -f "ml_artifacts/models/primary_model.pkl" ]; then
    echo "  → Model artifacts missing. Running setup & training pipeline..."
    MPLCONFIGDIR=/tmp "$PY" scripts/setup_and_train.py
else
    echo "  ✓ Model artifacts and SQLite database ready."
fi

echo "[2/3] Starting FastAPI Backend on http://0.0.0.0:8000..."
cd backend
MPLCONFIGDIR=/tmp "$UVICORN" app.main:app --host 0.0.0.0 --port 8000 &
BACKEND_PID=$!
cd ..

echo "[3/3] Starting React Frontend on http://localhost:5173..."
cd frontend
if [ ! -f "dist/index.html" ] || [ "${1:-}" = "--rebuild" ]; then
    echo "  → Building React frontend bundle..."
    ./node_modules/.bin/vite build
fi
"$PY" -m http.server 5173 --directory dist --bind 0.0.0.0 &
FRONTEND_PID=$!
cd ..

echo ""
echo "=================================================================="
echo "  ✓ ExplainGuard AI is LIVE!"
echo "  → Frontend UI:      http://localhost:5173"
echo "  → Backend REST API: http://localhost:8000/docs"
echo "  → Default Login:    admin@explainGuard.ai / admin1234"
echo "=================================================================="
echo "Press CTRL+C to terminate both servers."

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true; exit" INT TERM
wait
