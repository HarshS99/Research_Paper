"""
Transaction analysis and scoring endpoints.
Handles single-transaction scoring, batch scoring, search/pagination, XAI explanations, and analyst review workflow.
"""
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc, asc, or_

from app.database.session import get_db
from app.models.transaction import Transaction
from app.models.model_version import DriftEvent, AuditLog
from app.schemas.schemas import TransactionIn, PredictionOut, TransactionOut, TransactionReview
from app.ml.inference.scorer import score_transaction, load_primary_model
from app.ml.explainability.explain import (
    compute_shap, compute_lime, build_explanation_text, _get_feature_names
)
from app.ml.drift.adwin_monitor import get_drift_monitor
from app.core.security import get_current_user, require_analyst
from app.core.ws_manager import manager

router = APIRouter(prefix="/transactions", tags=["Transactions"])


async def _analyze_and_save(
    payload: TransactionIn,
    db: AsyncSession,
    is_synthetic: Optional[bool] = None,
) -> tuple:
    model_pkg = load_primary_model()
    txn_dict = payload.model_dump(exclude={"true_label", "is_synthetic"})

    result = score_transaction(txn_dict, model_pkg)

    # Exact TreeSHAP explanation
    feature_names = _get_feature_names(result["X_aug"])
    shap_result = compute_shap(model_pkg["model"], result["X_aug"], feature_names)
    explanation_text = build_explanation_text(shap_result, result["decision"])

    # Feed prediction stream to ADWIN drift monitor
    monitor = get_drift_monitor()
    drift_triggered = monitor.update(result["fraud_probability"])
    if drift_triggered:
        db.add(DriftEvent(
            feature="fraud_probability",
            n_obs=monitor.n_obs,
            description=f"ADWIN drift detected at observation #{monitor.n_obs}",
            model_version=result["model_version"],
            retrain_triggered=False,
        ))

    # Persist to DB
    synthetic_flag = payload.is_synthetic if is_synthetic is None else is_synthetic
    txn = Transaction(
        transaction_id=payload.transaction_id or f"TXN-{uuid.uuid4().hex[:10].upper()}",
        amount=payload.amount,
        transaction_type=payload.transaction_type,
        merchant=payload.merchant,
        merchant_category=payload.merchant_category,
        transaction_hour=payload.transaction_hour,
        day_of_week=payload.day_of_week,
        is_weekend=payload.is_weekend,
        is_international=payload.is_international,
        is_new_merchant=payload.is_new_merchant,
        device_mismatch=payload.device_mismatch,
        is_high_risk_country=payload.is_high_risk_country,
        velocity_1h=payload.velocity_1h,
        velocity_24h=payload.velocity_24h,
        amount_ratio=payload.amount_ratio,
        distance_from_home_km=payload.distance_from_home_km,
        card_age_days=payload.card_age_days,
        failed_attempts_24h=payload.failed_attempts_24h,
        fraud_probability=result["fraud_probability"],
        anomaly_score=result["anomaly_score"],
        risk_level=result["risk_level"],
        decision=result["decision"],
        model_version=result["model_version"],
        explanation=explanation_text,
        shap_values={f["feature"]: f["shap"] for f in shap_result.get("top_features", [])},
        inference_ms=result["inference_ms"],
        is_synthetic=synthetic_flag,
        true_label=payload.true_label,
    )
    db.add(txn)
    await db.commit()
    await db.refresh(txn)

    # Broadcast live event over WebSocket
    await manager.broadcast({
        "type": "transaction_scored",
        "data": {
            "id": txn.id,
            "transaction_id": txn.transaction_id,
            "amount": txn.amount,
            "transaction_type": txn.transaction_type,
            "fraud_probability": txn.fraud_probability,
            "anomaly_score": txn.anomaly_score,
            "risk_level": txn.risk_level,
            "decision": txn.decision,
            "inference_ms": txn.inference_ms,
            "is_synthetic": txn.is_synthetic,
            "created_at": txn.created_at.isoformat(),
        },
    })

    return txn, result, shap_result, explanation_text


@router.post("/analyze", response_model=PredictionOut)
async def analyze_transaction(
    payload: TransactionIn,
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    txn, result, shap_result, explanation_text = await _analyze_and_save(payload, db)
    return PredictionOut(
        transaction_id=txn.transaction_id,
        fraud_probability=result["fraud_probability"],
        anomaly_score=result["anomaly_score"],
        hybrid_score=result["hybrid_score"],
        risk_level=result["risk_level"],
        decision=result["decision"],
        model_version=result["model_version"],
        threshold=result["threshold"],
        inference_ms=result["inference_ms"],
        explanation=explanation_text,
        shap_top=shap_result.get("top_features", []),
        db_id=txn.id,
    )


@router.post("/analyze/batch", response_model=list[PredictionOut])
async def analyze_batch(
    payloads: list[TransactionIn],
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    if len(payloads) > 500:
        raise HTTPException(400, "Batch size limit is 500")
    out = []
    for payload in payloads:
        txn, result, shap_result, explanation_text = await _analyze_and_save(payload, db)
        out.append(PredictionOut(
            transaction_id=txn.transaction_id,
            fraud_probability=result["fraud_probability"],
            anomaly_score=result["anomaly_score"],
            hybrid_score=result["hybrid_score"],
            risk_level=result["risk_level"],
            decision=result["decision"],
            model_version=result["model_version"],
            threshold=result["threshold"],
            inference_ms=result["inference_ms"],
            explanation=explanation_text,
            shap_top=shap_result.get("top_features", []),
            db_id=txn.id,
        ))
    return out


@router.get("/", response_model=list[TransactionOut])
async def list_transactions(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    risk_level: Optional[str] = None,
    decision: Optional[str] = None,
    search: Optional[str] = None,
    sort_by: str = Query("created_at"),
    sort_dir: str = Query("desc"),
    _user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    order_col = getattr(Transaction, sort_by, Transaction.created_at)
    q = select(Transaction).order_by(asc(order_col) if sort_dir == "asc" else desc(order_col))
    if risk_level:
        q = q.where(Transaction.risk_level == risk_level.upper())
    if decision:
        q = q.where(Transaction.decision == decision.upper())
    if search:
        pattern = f"%{search.strip()}%"
        q = q.where(
            or_(
                Transaction.transaction_id.ilike(pattern),
                Transaction.transaction_type.ilike(pattern),
                Transaction.merchant.ilike(pattern),
            )
        )
    q = q.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(q)
    return result.scalars().all()


@router.get("/{transaction_id}", response_model=TransactionOut)
async def get_transaction(
    transaction_id: str,
    _user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Transaction).where(Transaction.transaction_id == transaction_id)
    )
    txn = result.scalar_one_or_none()
    if not txn:
        raise HTTPException(404, "Transaction not found")
    return txn


@router.get("/{transaction_id}/explain")
async def explain_transaction_detail(
    transaction_id: str,
    _user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Compute live TreeSHAP and LIME surrogate explanations for an existing transaction."""
    result = await db.execute(
        select(Transaction).where(Transaction.transaction_id == transaction_id)
    )
    txn = result.scalar_one_or_none()
    if not txn:
        raise HTTPException(404, "Transaction not found")

    model_pkg = load_primary_model()
    txn_dict = {
        "amount": txn.amount,
        "transaction_hour": txn.transaction_hour,
        "day_of_week": txn.day_of_week,
        "is_weekend": int(txn.is_weekend),
        "is_international": int(txn.is_international),
        "is_new_merchant": int(txn.is_new_merchant),
        "device_mismatch": int(txn.device_mismatch),
        "is_high_risk_country": int(txn.is_high_risk_country),
        "velocity_1h": txn.velocity_1h,
        "velocity_24h": txn.velocity_24h,
        "amount_ratio": txn.amount_ratio,
        "distance_from_home_km": txn.distance_from_home_km,
        "card_age_days": txn.card_age_days,
        "failed_attempts_24h": txn.failed_attempts_24h,
    }
    scored = score_transaction(txn_dict, model_pkg)
    feature_names = _get_feature_names(scored["X_aug"])
    shap_res = compute_shap(model_pkg["model"], scored["X_aug"], feature_names)
    reasons = build_explanation_text(shap_res, scored["decision"])

    X_bg = model_pkg.get("X_train_sample")
    lime_res = {"lime_features": []}
    if X_bg is not None and len(X_bg) > 0:
        lime_res = compute_lime(model_pkg["model"], X_bg, scored["X_aug"], feature_names)

    return {
        "transaction_id": txn.transaction_id,
        "fraud_probability": scored["fraud_probability"],
        "anomaly_score": scored["anomaly_score"],
        "hybrid_score": scored["hybrid_score"],
        "decision": scored["decision"],
        "risk_level": scored["risk_level"],
        "reasons": reasons,
        "shap": shap_res,
        "lime": lime_res,
    }


@router.patch("/{transaction_id}/review", response_model=TransactionOut)
async def review_transaction(
    transaction_id: str,
    payload: TransactionReview,
    user=Depends(require_analyst),
    db: AsyncSession = Depends(get_db),
):
    allowed = {"legitimate", "confirmed_fraud", "escalated"}
    if payload.review_decision not in allowed:
        raise HTTPException(400, f"Invalid review_decision; must be one of {sorted(allowed)}")

    result = await db.execute(
        select(Transaction).where(Transaction.transaction_id == transaction_id)
    )
    txn = result.scalar_one_or_none()
    if not txn:
        raise HTTPException(404, "Transaction not found")
    txn.review_decision = payload.review_decision
    txn.review_notes = payload.review_notes
    txn.reviewed_by = user.email

    db.add(AuditLog(
        user_id=user.id,
        action="transaction_review",
        resource="transaction",
        resource_id=transaction_id,
        detail={"review_decision": payload.review_decision, "notes": payload.review_notes},
    ))
    await db.commit()
    await db.refresh(txn)
    return txn
