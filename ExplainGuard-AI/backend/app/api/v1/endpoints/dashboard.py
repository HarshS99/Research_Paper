"""
Dashboard stats, model metrics, XAI global importance, CSV upload, drift simulation,
model versioning/rollback, settings, and audit logs.
"""
import json
import os
import shutil
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import joblib
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, desc, update

from app.database.session import get_db
from app.models.transaction import Transaction
from app.models.model_version import DriftEvent, ModelVersion, AuditLog
from app.schemas.schemas import DashboardStats, TrainRequest, TrainResponse, ThresholdUpdate
from app.core.security import get_current_user, require_admin
from app.ml.drift.adwin_monitor import get_drift_monitor
from app.core.config import settings

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/stats", response_model=DashboardStats)
async def get_stats(
    _user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    total_q = await db.execute(select(func.count()).select_from(Transaction))
    total = total_q.scalar() or 0

    fraud_q = await db.execute(
        select(func.count()).select_from(Transaction).where(Transaction.decision == "BLOCK")
    )
    fraud = fraud_q.scalar() or 0

    review_q = await db.execute(
        select(func.count()).select_from(Transaction).where(Transaction.decision == "REVIEW")
    )
    review = review_q.scalar() or 0

    legit = max(total - fraud - review, 0)

    lat_q = await db.execute(select(func.avg(Transaction.inference_ms)).select_from(Transaction))
    avg_latency = lat_q.scalar() or 0.0

    # Real time-series aggregation from stored transactions
    txns_q = await db.execute(
        select(Transaction.created_at, Transaction.decision, Transaction.risk_level)
        .order_by(Transaction.created_at)
    )
    rows = txns_q.all()

    buckets = defaultdict(lambda: {"total": 0, "fraud": 0, "review": 0})
    risk_counts = {"LOW": 0, "MEDIUM": 0, "HIGH": 0}
    for created_at, decision, risk_level in rows:
        label = created_at.strftime("%H:%M") if created_at else "N/A"
        buckets[label]["total"] += 1
        if str(decision) == "BLOCK":
            buckets[label]["fraud"] += 1
        elif str(decision) == "REVIEW":
            buckets[label]["review"] += 1
        rl = str(risk_level or "LOW").replace("RiskLevel.", "")
        if rl in risk_counts:
            risk_counts[rl] += 1

    volume_series = [
        {"time": k, **v} for k, v in list(buckets.items())[-12:]
    ]
    risk_distribution = [
        {"name": "Low Risk (Approved)", "value": risk_counts["LOW"], "color": "#10b981"},
        {"name": "Medium Risk (Review)", "value": risk_counts["MEDIUM"], "color": "#f59e0b"},
        {"name": "High Risk (Blocked)", "value": risk_counts["HIGH"], "color": "#f43f5e"},
    ]

    monitor = get_drift_monitor()

    return DashboardStats(
        total_transactions=total,
        total_fraud=fraud,
        total_legitimate=legit,
        total_review=review,
        fraud_rate=round(fraud / total, 4) if total else 0.0,
        avg_inference_ms=round(float(avg_latency), 3),
        model_version=settings.MODEL_VERSION,
        drift_status=monitor.status(),
        volume_series=volume_series,
        risk_distribution=risk_distribution,
    )


@router.get("/drift")
async def get_drift_status(
    _user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    monitor = get_drift_monitor()
    db_events_q = await db.execute(
        select(DriftEvent).order_by(desc(DriftEvent.detected_at)).limit(30)
    )
    db_events = [
        {
            "id": e.id,
            "detected_at": e.detected_at.isoformat() if e.detected_at else "",
            "feature": e.feature,
            "n_obs": e.n_obs,
            "description": e.description,
            "model_version": e.model_version,
            "retrain_triggered": e.retrain_triggered,
        }
        for e in db_events_q.scalars().all()
    ]
    versions_q = await db.execute(select(ModelVersion).order_by(desc(ModelVersion.created_at)))
    versions = [
        {
            "version": v.version,
            "algorithm": v.algorithm,
            "is_active": v.is_active,
            "training_rows": v.training_rows,
            "metrics": v.metrics,
            "created_at": v.created_at.isoformat() if v.created_at else "",
        }
        for v in versions_q.scalars().all()
    ]
    return {
        "status": monitor.status(),
        "series": monitor.recent_series(),
        "events": db_events if db_events else monitor.drift_events[-20:],
        "model_versions": versions,
    }


@router.post("/drift/simulate")
async def simulate_drift_stream(
    user=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Inject a non-stationary baseline stream followed by shifted fraud probabilities
    into River ADWIN so evaluators can verify real-time drift detection.
    """
    import random
    monitor = get_drift_monitor()
    detected_events = []

    # Baseline benign stream
    for _ in range(120):
        val = random.uniform(0.01, 0.08)
        if monitor.update(val):
            detected_events.append(monitor.drift_events[-1])

    # Shifted elevated-risk stream
    for _ in range(120):
        val = random.uniform(0.65, 0.96)
        if monitor.update(val):
            ev = monitor.drift_events[-1]
            detected_events.append(ev)
            db.add(DriftEvent(
                feature=ev["feature"],
                n_obs=ev["n_obs"],
                description=ev["description"],
                model_version=settings.MODEL_VERSION,
                retrain_triggered=False,
            ))

    db.add(AuditLog(
        user_id=user.id,
        action="drift_simulation",
        resource="adwin_monitor",
        detail={"events_detected": len(detected_events), "total_obs": monitor.n_obs},
    ))
    await db.commit()

    return {
        "status": "completed",
        "events_detected": len(detected_events),
        "monitor": monitor.status(),
        "series": monitor.recent_series(),
    }


@router.get("/model-metrics")
async def get_model_metrics(
    _user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    metrics_path = Path(settings.ML_ARTIFACTS_DIR) / "metrics" / "model_comparison.json"
    if not metrics_path.exists():
        raise HTTPException(404, "No model metrics found — please train a model first.")
    with open(metrics_path) as f:
        data = json.load(f)

    # Support both old flat structure and enriched structure seamlessly
    if "models" not in data:
        data = {"models": data, "meta": {}, "imbalance_comparison": [], "global_shap": []}

    versions_q = await db.execute(select(ModelVersion).order_by(desc(ModelVersion.created_at)))
    data["versions"] = [
        {
            "version": v.version,
            "algorithm": v.algorithm,
            "is_active": v.is_active,
            "training_rows": v.training_rows,
            "metrics": v.metrics,
            "notes": v.notes,
            "created_at": v.created_at.isoformat() if v.created_at else "",
        }
        for v in versions_q.scalars().all()
    ]
    return data


@router.get("/explainability/global")
async def get_global_explainability(_user=Depends(get_current_user)):
    shap_path = Path(settings.ML_ARTIFACTS_DIR) / "metrics" / "global_shap.json"
    if not shap_path.exists():
        raise HTTPException(404, "Global SHAP metrics not generated yet — please train first.")
    with open(shap_path) as f:
        return {"features": json.load(f)}


@router.post("/datasets/upload")
async def upload_dataset(
    file: UploadFile = File(...),
    user=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Safely validate and store an uploaded CSV dataset."""
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Only .csv files are permitted")

    raw_dir = Path(settings.DATA_DIR) / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    safe_name = os.path.basename(file.filename).replace(" ", "_")
    dest_path = raw_dir / "active_dataset.csv"
    archive_path = raw_dir / f"{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}_{safe_name}"

    with open(archive_path, "wb") as out:
        shutil.copyfileobj(file.file, out)
    shutil.copy2(archive_path, dest_path)

    from app.ml.preprocessing.pipeline import inspect_dataset
    try:
        report = inspect_dataset(str(dest_path))
    except Exception as e:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(400, f"Invalid CSV dataset: {e}")

    db.add(AuditLog(
        user_id=user.id,
        action="dataset_upload",
        resource="dataset",
        resource_id=safe_name,
        detail={"n_rows": report["n_rows"], "schema": report["schema_detected"]},
    ))
    await db.commit()
    return report


@router.get("/datasets/preview")
async def preview_active_dataset(_user=Depends(get_current_user)):
    """Inspect active dataset (uploaded CSV if present, otherwise synthetic)."""
    from app.ml.preprocessing.pipeline import inspect_dataset
    uploaded = Path(settings.DATA_DIR) / "raw" / "active_dataset.csv"
    ulb = Path(settings.DATA_DIR) / "raw" / "creditcard.csv"
    syn = Path(settings.DATA_DIR) / "synthetic" / "transactions.csv"

    target = uploaded if uploaded.exists() else (ulb if ulb.exists() else syn)
    if not target.exists():
        raise HTTPException(404, "No dataset found yet")
    return inspect_dataset(str(target))


@router.post("/train", response_model=TrainResponse)
async def trigger_training(
    payload: TrainRequest,
    user=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Controlled model training & promotion workflow (admin only):
      1. Prepare chronological dataset
      2. Train all models + SMOTE-ENN + IF + global SHAP
      3. Compare Hybrid test F1 against active model before promotion
      4. Persist versioned artifact and ModelVersion row
    """
    from app.ml.preprocessing.pipeline import prepare_pipeline
    from app.ml.training.train import train_all
    from app.ml.inference.scorer import invalidate_cache

    try:
        if payload.dataset_path:
            dataset_path = payload.dataset_path
        else:
            uploaded = Path(settings.DATA_DIR) / "raw" / "active_dataset.csv"
            if uploaded.exists():
                dataset_path = str(uploaded)
            else:
                from app.ml.preprocessing.generate_data import save_dataset
                path = str(Path(settings.DATA_DIR) / "synthetic" / "transactions.csv")
                save_dataset(path, n_total=payload.n_synthetic)
                dataset_path = path

        # Determine next version label
        count_q = await db.execute(select(func.count()).select_from(ModelVersion))
        next_num = (count_q.scalar() or 0) + 1
        new_version = f"v{next_num}"

        data = prepare_pipeline(dataset_path)
        results = train_all(data, version=new_version)

        metrics_summary = {name: r["test_metrics"] for name, r in results.items()}
        new_f1 = results["Hybrid"]["test_metrics"]["f1"]

        # Check current active model F1
        active_q = await db.execute(select(ModelVersion).where(ModelVersion.is_active == True))  # noqa
        active_mv = active_q.scalar_one_or_none()
        prev_f1 = (active_mv.metrics or {}).get("Hybrid", {}).get("f1", 0.0) if active_mv else 0.0

        promoted = (active_mv is None) or (new_f1 >= prev_f1 - 0.02)
        if promoted:
            await db.execute(update(ModelVersion).values(is_active=False))
            settings.MODEL_VERSION = new_version
            invalidate_cache()
        else:
            # Restore active model artifact if validation criterion failed
            if active_mv and active_mv.artifact_path and Path(active_mv.artifact_path).exists():
                shutil.copy2(active_mv.artifact_path, Path(settings.ML_ARTIFACTS_DIR) / "models" / "primary_model.pkl")

        artifact_path = str(Path(settings.ML_ARTIFACTS_DIR) / "models" / f"primary_model_{new_version}.pkl")
        db.add(ModelVersion(
            version=new_version,
            algorithm="XGBoost+SMOTEENN+IsolationForest",
            is_active=promoted,
            artifact_path=artifact_path,
            metrics=metrics_summary,
            training_rows=data["meta"]["n_train"],
            notes=f"Source: {data['meta']['source']} | Promoted: {promoted}",
        ))
        db.add(AuditLog(
            user_id=user.id,
            action="model_training",
            resource="model_version",
            resource_id=new_version,
            detail={"promoted": promoted, "hybrid_f1": new_f1, "source": data["meta"]["source"]},
        ))
        await db.commit()

        return TrainResponse(
            status="success",
            model_version=new_version if promoted else settings.MODEL_VERSION,
            promoted=promoted,
            metrics=metrics_summary,
        )
    except Exception as e:
        raise HTTPException(500, f"Training failed: {e}")


@router.post("/models/{version}/activate")
async def activate_model_version(
    version: str,
    user=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Rollback or promote a specific saved model version."""
    from app.ml.inference.scorer import invalidate_cache

    q = await db.execute(select(ModelVersion).where(ModelVersion.version == version))
    mv = q.scalar_one_or_none()
    if not mv:
        raise HTTPException(404, f"Model version {version} not found")
    if not mv.artifact_path or not Path(mv.artifact_path).exists():
        raise HTTPException(400, f"Artifact file missing for {version}")

    shutil.copy2(mv.artifact_path, Path(settings.ML_ARTIFACTS_DIR) / "models" / "primary_model.pkl")
    await db.execute(update(ModelVersion).values(is_active=False))
    mv.is_active = True
    settings.MODEL_VERSION = version
    invalidate_cache()

    db.add(AuditLog(
        user_id=user.id,
        action="model_rollback_or_activate",
        resource="model_version",
        resource_id=version,
    ))
    await db.commit()
    return {"status": "activated", "model_version": version}


@router.get("/settings")
async def get_settings(_user=Depends(get_current_user)):
    return {
        "app_name": settings.APP_NAME,
        "app_version": settings.APP_VERSION,
        "model_version": settings.MODEL_VERSION,
        "risk_threshold_high": settings.RISK_THRESHOLD_HIGH,
        "risk_threshold_review": settings.RISK_THRESHOLD_REVIEW,
        "rate_limit_per_minute": settings.RATE_LIMIT_PER_MINUTE,
        "database_url": "sqlite+aiosqlite (local)" if "sqlite" in settings.DATABASE_URL else "postgresql",
    }


@router.patch("/settings")
async def update_settings(
    payload: ThresholdUpdate,
    user=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    high = payload.risk_threshold_high if payload.risk_threshold_high is not None else settings.RISK_THRESHOLD_HIGH
    review = payload.risk_threshold_review if payload.risk_threshold_review is not None else settings.RISK_THRESHOLD_REVIEW
    if review >= high:
        raise HTTPException(400, "Review threshold must be strictly lower than High/Block threshold")

    settings.RISK_THRESHOLD_HIGH = high
    settings.RISK_THRESHOLD_REVIEW = review
    if payload.rate_limit_per_minute is not None:
        settings.RATE_LIMIT_PER_MINUTE = payload.rate_limit_per_minute

    db.add(AuditLog(
        user_id=user.id,
        action="settings_update",
        resource="config",
        detail={"risk_threshold_high": high, "risk_threshold_review": review},
    ))
    await db.commit()
    return await get_settings(user)


@router.get("/audit-logs")
async def get_audit_logs(
    _user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    q = await db.execute(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(40))
    return [
        {
            "id": a.id,
            "user_id": a.user_id,
            "action": a.action,
            "resource": a.resource,
            "resource_id": a.resource_id,
            "detail": a.detail,
            "created_at": a.created_at.isoformat() if a.created_at else "",
        }
        for a in q.scalars().all()
    ]


@router.get("/simulation/transactions")
async def simulate_transactions(
    n: int = 10,
    _user=Depends(get_current_user),
):
    """Generate synthetic transactions (normal, borderline suspicious, high-risk) flagged is_synthetic=True."""
    from app.ml.preprocessing.generate_data import generate_dataset
    import random
    import uuid

    df = generate_dataset(n_total=max(n, 20), fraud_rate=0.25).head(n)
    records = df.to_dict(orient="records")
    for idx, r in enumerate(records):
        r["transaction_id"] = f"SIM-{uuid.uuid4().hex[:8].upper()}"
        r["transaction_type"] = str(r.get("merchant_category", "ONLINE")).upper()
        r["is_synthetic"] = True
        r["true_label"] = int(r.pop("Class", 0))
        # Inject realistic borderline gray-zone pattern (~20% of batch) for REVIEW queue
        if idx % 5 == 2:
            r["amount"] = round(random.uniform(3400, 4200), 2)
            r.pop("log_amount", None)
            r["transaction_hour"] = 3
            r["day_of_week"] = 0
            r["is_weekend"] = 0
            r["is_new_merchant"] = 1
            r["is_international"] = 1
            r["device_mismatch"] = 0
            r["is_high_risk_country"] = 0
            r["failed_attempts_24h"] = 0
            r["distance_from_home_km"] = 50.0
            r["velocity_1h"] = 3.0
            r["velocity_24h"] = 4.0
            r["card_age_days"] = 365.0
            r["amount_ratio"] = round(random.uniform(2.0, 3.0), 2)
    return records
