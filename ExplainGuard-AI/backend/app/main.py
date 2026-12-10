"""
ExplainGuard AI — FastAPI Application Entry Point
"""
import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.ws_manager import manager
from app.database.session import init_db
from app.api.v1 import api_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()

    from app.database.session import AsyncSessionLocal
    from app.models.user import User
    from app.models.transaction import Transaction
    from app.models.model_version import ModelVersion
    from app.core.security import hash_password
    from app.ml.drift.adwin_monitor import get_drift_monitor
    from sqlalchemy import select, func

    async with AsyncSessionLocal() as session:
        # Seed default role users if absent
        defaults = [
            ("admin@explainGuard.ai", "admin1234", "Chief Risk Officer", "admin"),
            ("analyst@explainGuard.ai", "analyst1234", "Senior Fraud Analyst", "analyst"),
            ("viewer@explainGuard.ai", "viewer1234", "Compliance Auditor", "viewer"),
        ]
        for email, pwd, name, role in defaults:
            res = await session.execute(select(User).where(func.lower(User.email) == email.lower()))
            if not res.scalar_one_or_none():
                session.add(User(
                    email=email,
                    hashed_password=hash_password(pwd),
                    full_name=name,
                    role=role,
                ))

        # Seed initial ModelVersion if primary_model.pkl exists
        mv_res = await session.execute(select(ModelVersion))
        if not mv_res.scalars().first():
            model_path = Path(settings.ML_ARTIFACTS_DIR) / "models" / "primary_model.pkl"
            metrics_path = Path(settings.ML_ARTIFACTS_DIR) / "metrics" / "model_comparison.json"
            if model_path.exists():
                metrics_summary = {}
                train_rows = 28000
                if metrics_path.exists():
                    with open(metrics_path) as f:
                        raw_m = json.load(f)
                    models_dict = raw_m.get("models", raw_m)
                    metrics_summary = {k: v.get("test", {}) for k, v in models_dict.items()}
                    train_rows = raw_m.get("meta", {}).get("n_train", 28000)
                session.add(ModelVersion(
                    version="v1",
                    algorithm="XGBoost+SMOTEENN+IsolationForest",
                    is_active=True,
                    artifact_path=str(model_path),
                    metrics=metrics_summary,
                    training_rows=train_rows,
                    notes="Initial trained baseline",
                ))
        await session.commit()

        # Hydrate ADWIN drift monitor with existing DB observations
        tx_probs_q = await session.execute(
            select(Transaction.fraud_probability)
            .where(Transaction.fraud_probability.is_not(None))
            .order_by(Transaction.created_at)
        )
        probs = [float(p) for p in tx_probs_q.scalars().all() if p is not None]
        if probs:
            get_drift_monitor().hydrate(probs)

    yield


app = FastAPI(
    title="ExplainGuard AI",
    description="Explainable & Drift-Adaptive Hybrid Fraud Detection Platform",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS + ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/health")
async def health():
    return {"status": "ok", "version": settings.APP_VERSION}


@app.websocket("/ws/live-feed")
async def live_feed(websocket: WebSocket):
    """Real-time WebSocket stream broadcasting newly scored transactions."""
    await manager.connect(websocket)
    try:
        await websocket.send_text(json.dumps({"type": "connected", "status": "live"}))
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)
