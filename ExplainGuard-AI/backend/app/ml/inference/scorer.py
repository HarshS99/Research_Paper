"""
Inference engine: load trained models and score individual/batch transactions.
"""
import numpy as np
import joblib
import time
from pathlib import Path
from typing import Dict, Any, List, Optional

from app.core.config import settings
from app.ml.preprocessing.pipeline import FEATURE_COLS, preprocess_single
from app.models import RiskLevel, Decision

MODELS_DIR = Path(settings.ML_ARTIFACTS_DIR) / "models"

_cache: Dict[str, Any] = {}


def load_primary_model() -> Dict[str, Any]:
    global _cache
    if "primary" not in _cache:
        path = MODELS_DIR / "primary_model.pkl"
        if not path.exists():
            raise FileNotFoundError("No trained model found. Please train first.")
        _cache["primary"] = joblib.load(path)
    return _cache["primary"]


def _get_anomaly_score(iforest, X_scaled: np.ndarray, if_min: Optional[float] = None, if_max: Optional[float] = None) -> float:
    raw = float(iforest.decision_function(X_scaled)[0])
    if if_min is not None and if_max is not None and (if_max - if_min) > 1e-9:
        score = 1.0 - (raw - if_min) / (if_max - if_min + 1e-9)
    else:
        score = 1.0 - (1.0 / (1.0 + np.exp(raw * 5.0)))
    return float(np.clip(score, 0.0, 1.0))


def _classify(fraud_prob: float, anomaly_score: float, alpha: float) -> tuple[str, str]:
    hybrid = alpha * fraud_prob + (1.0 - alpha) * anomaly_score
    if hybrid >= settings.RISK_THRESHOLD_HIGH:
        risk, decision = RiskLevel.HIGH, Decision.BLOCK
    elif hybrid >= settings.RISK_THRESHOLD_REVIEW:
        risk, decision = RiskLevel.MEDIUM, Decision.REVIEW
    else:
        risk, decision = RiskLevel.LOW, Decision.APPROVE
    return risk, decision


def score_transaction(txn_dict: dict, model_pkg: Optional[Dict] = None) -> Dict[str, Any]:
    """
    Score a single transaction using the trained hybrid ensemble.
    Returns full prediction payload and latency.
    """
    if model_pkg is None:
        model_pkg = load_primary_model()

    t0 = time.perf_counter()

    scaler    = model_pkg["scaler"]
    model     = model_pkg["model"]
    iforest   = model_pkg["iforest"]
    threshold = model_pkg["threshold"]
    alpha     = model_pkg.get("alpha", 0.7)
    if_min    = model_pkg.get("if_min")
    if_max    = model_pkg.get("if_max")

    X_scaled = preprocess_single(txn_dict, scaler)
    anomaly_score = _get_anomaly_score(iforest, X_scaled, if_min, if_max)

    # Augment with IF score
    X_aug = np.hstack([X_scaled, [[anomaly_score]]])
    fraud_prob = float(model.predict_proba(X_aug)[0, 1])

    risk, decision = _classify(fraud_prob, anomaly_score, alpha)
    inference_ms = (time.perf_counter() - t0) * 1000.0

    return {
        "fraud_probability": round(fraud_prob, 4),
        "anomaly_score":     round(anomaly_score, 4),
        "hybrid_score":      round(alpha * fraud_prob + (1.0 - alpha) * anomaly_score, 4),
        "risk_level":        risk.value if hasattr(risk, "value") else str(risk),
        "decision":          decision.value if hasattr(decision, "value") else str(decision),
        "model_version":     model_pkg.get("version", settings.MODEL_VERSION),
        "threshold":         round(float(threshold), 4),
        "inference_ms":      round(inference_ms, 3),
        "X_scaled":          X_scaled,
        "X_aug":             X_aug,
    }


def score_batch(txns: List[dict], model_pkg: Optional[Dict] = None) -> List[Dict[str, Any]]:
    if model_pkg is None:
        model_pkg = load_primary_model()
    return [score_transaction(t, model_pkg) for t in txns]


def invalidate_cache():
    global _cache
    _cache.clear()
