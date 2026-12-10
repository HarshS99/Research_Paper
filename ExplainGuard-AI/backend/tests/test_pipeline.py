import pytest
import numpy as np
from pathlib import Path
import os
import sys

# Add backend to path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.ml.preprocessing.generate_data import generate_dataset
from app.ml.preprocessing.pipeline import prepare_pipeline, split_chronological, preprocess_single
from app.ml.inference.scorer import score_transaction, load_primary_model
from app.ml.explainability.explain import compute_shap, build_explanation_text, _get_feature_names
from app.ml.drift.adwin_monitor import get_drift_monitor
from app.core.security import hash_password, verify_password, create_access_token, decode_token


def test_password_hashing():
    pwd = "superSecretPassword123"
    hashed = hash_password(pwd)
    assert hashed != pwd
    assert verify_password(pwd, hashed)
    assert not verify_password("wrongPassword", hashed)


def test_jwt_token_generation():
    token = create_access_token({"sub": "42", "role": "admin"})
    decoded = decode_token(token)
    assert decoded["sub"] == "42"
    assert decoded["role"] == "admin"


def test_dataset_generation():
    df = generate_dataset(n_total=1000, fraud_rate=0.02)
    assert len(df) == 1000
    assert "Class" in df.columns
    assert "amount" in df.columns
    assert df["Class"].sum() > 0


def test_chronological_split():
    df = generate_dataset(n_total=1000)
    train, val, test = split_chronological(df, train=0.7, val=0.1, test=0.2)
    assert len(train) == 700
    assert len(val) == 100
    assert len(test) == 200
    # verify strictly ordered (no random shuffle leakage)
    assert train.index[-1] < val.index[0]
    assert val.index[-1] < test.index[0]


def test_inference_scoring():
    model_pkg = load_primary_model()
    txn = {
        "amount": 25000.0,
        "transaction_hour": 3,
        "velocity_1h": 12,
        "velocity_24h": 25,
        "amount_ratio": 15.0,
        "distance_from_home_km": 1500.0,
        "is_international": 1,
        "failed_attempts_24h": 3,
    }
    res = score_transaction(txn, model_pkg)
    assert "fraud_probability" in res
    assert "anomaly_score" in res
    assert "decision" in res
    assert res["decision"] in ["APPROVE", "REVIEW", "BLOCK"]
    assert res["inference_ms"] > 0
    assert res["inference_ms"] < 100  # fast latency


def test_shap_explainability():
    model_pkg = load_primary_model()
    txn = {
        "amount": 15000.0,
        "transaction_hour": 2,
        "velocity_1h": 10,
        "distance_from_home_km": 800.0,
    }
    res = score_transaction(txn, model_pkg)
    feature_names = _get_feature_names(res["X_aug"])
    shap_res = compute_shap(model_pkg["model"], res["X_aug"], feature_names)
    assert "top_features" in shap_res
    assert len(shap_res["top_features"]) > 0

    reasons = build_explanation_text(shap_res)
    assert isinstance(reasons, list)
    assert len(reasons) > 0


def test_drift_monitor():
    monitor = get_drift_monitor()
    initial_obs = monitor.n_obs
    monitor.update(0.1)
    monitor.update(0.12)
    assert monitor.n_obs == initial_obs + 2
