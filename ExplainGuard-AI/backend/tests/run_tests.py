"""
Standalone test runner for ExplainGuard AI.
Tests:
1. Security & Authentication (PBKDF2 Password Hashing, JWT encode/decode)
2. Dataset Generation, Schema Adapter & Chronological Split (No Leakage)
3. Inference Scorer (Single transaction scoring, decisions, latency)
4. Explainable AI (TreeSHAP + LIME + Reason codes)
5. Concept Drift (River ADWIN)
6. FastAPI End-to-End Integration (Auth, RBAC, Analyze, Explain, Dashboard, Metrics)
"""
import sys
import os
import time
import asyncio

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from app.core.security import hash_password, verify_password, create_access_token, decode_token
from app.ml.preprocessing.generate_data import generate_dataset
from app.ml.preprocessing.pipeline import split_chronological, adapt_dataset_schema
from app.ml.inference.scorer import score_transaction, load_primary_model
from app.ml.explainability.explain import compute_shap, compute_lime, build_explanation_text, _get_feature_names
from app.ml.drift.adwin_monitor import get_drift_monitor
from app.main import app


def run_all_tests():
    print("=" * 65)
    print("  ExplainGuard AI — Automated Test Suite Execution")
    print("=" * 65)

    passed = 0
    failed = 0

    def test(name, fn):
        nonlocal passed, failed
        try:
            t0 = time.perf_counter()
            fn()
            dt = (time.perf_counter() - t0) * 1000
            print(f"  ✓ PASS: {name} ({dt:.1f}ms)")
            passed += 1
        except Exception as e:
            print(f"  ✗ FAIL: {name} — {e}")
            failed += 1

    def test_hashing():
        pwd = "testPassword_2026!"
        h = hash_password(pwd)
        assert h != pwd
        assert verify_password(pwd, h)
        assert not verify_password("wrong", h)
    test("Security: PBKDF2 Password Hashing & Verification", test_hashing)

    def test_jwt():
        token = create_access_token({"sub": "101", "role": "admin"})
        payload = decode_token(token)
        assert payload["sub"] == "101"
        assert payload["role"] == "admin"
    test("Security: JWT Token Generation & Verification", test_jwt)

    def test_dataset():
        df = generate_dataset(n_total=2000, fraud_rate=0.015)
        assert len(df) == 2000
        assert "Class" in df.columns
        assert df["Class"].sum() == 30
    test("ML Pipeline: Synthetic Dataset Generator", test_dataset)

    def test_schema_adapter():
        import pandas as pd
        ulb_df = pd.DataFrame({"Time": [0, 3600], "V1": [0.1, -1.2], "Amount": [10.0, 500.0], "Class": [0, 1]})
        adapted, schema = adapt_dataset_schema(ulb_df)
        assert schema == "ULB_CreditCard"
        assert "amount" in adapted.columns
        assert "transaction_hour" in adapted.columns
    test("ML Pipeline: Dataset Schema Adapter (ULB)", test_schema_adapter)

    def test_split():
        df = generate_dataset(n_total=1000)
        train, val, test_df = split_chronological(df, train=0.7, val=0.1, test=0.2)
        assert len(train) == 700
        assert len(val) == 100
        assert len(test_df) == 200
        assert train.index[-1] < val.index[0]
        assert val.index[-1] < test_df.index[0]
    test("ML Pipeline: Chronological Partitioning (Leakage-Free)", test_split)

    def test_inference():
        pkg = load_primary_model()
        txn = {
            "amount": 28500.0,
            "transaction_hour": 2,
            "velocity_1h": 14,
            "velocity_24h": 28,
            "amount_ratio": 22.0,
            "distance_from_home_km": 1850.0,
            "is_international": 1,
            "is_high_risk_country": 1,
            "failed_attempts_24h": 4,
            "device_mismatch": 1,
        }
        res = score_transaction(txn, pkg)
        assert res["decision"] in ["BLOCK", "REVIEW", "APPROVE"]
        assert 0.0 <= res["fraud_probability"] <= 1.0
        assert 0.0 <= res["anomaly_score"] <= 1.0
        assert res["inference_ms"] < 100.0, f"Latency high: {res['inference_ms']}ms"
    test("Inference: Real-Time Scoring & SLA", test_inference)

    def test_xai():
        pkg = load_primary_model()
        txn = {
            "amount": 15000.0,
            "transaction_hour": 3,
            "velocity_1h": 10,
            "distance_from_home_km": 800.0,
        }
        res = score_transaction(txn, pkg)
        names = _get_feature_names(res["X_aug"])
        shap_res = compute_shap(pkg["model"], res["X_aug"], names)
        assert len(shap_res["top_features"]) > 0
        reasons = build_explanation_text(shap_res, res["decision"])
        assert len(reasons) > 0
        assert "{dir}" not in " ".join(reasons)
        lime_res = compute_lime(pkg["model"], pkg["X_train_sample"], res["X_aug"], names)
        assert len(lime_res["lime_features"]) > 0
    test("Explainability: TreeSHAP + LIME & Reason Codes", test_xai)

    def test_drift():
        monitor = get_drift_monitor()
        start = monitor.n_obs
        for _ in range(50):
            monitor.update(0.02)
        assert monitor.n_obs == start + 50
    test("Drift Monitoring: River ADWIN Sliding Window Engine", test_drift)

    def test_api_end_to_end():
        with TestClient(app) as client:
            h = client.get("/health")
            assert h.status_code == 200

            # Unauthenticated blocked
            unauth = client.get("/api/v1/dashboard/stats")
            assert unauth.status_code == 401

            # Login as admin
            login_res = client.post("/api/v1/auth/login", json={
                "email": "admin@explainGuard.ai",
                "password": "admin1234",
            })
            assert login_res.status_code == 200
            token = login_res.json()["access_token"]
            headers = {"Authorization": f"Bearer {token}"}

            # Analyze transaction
            analyze_res = client.post("/api/v1/transactions/analyze", headers=headers, json={
                "amount": 25000,
                "transaction_type": "TRANSFER",
                "transaction_hour": 2,
                "velocity_1h": 8,
                "is_synthetic": True,
            })
            assert analyze_res.status_code == 200
            pred = analyze_res.json()
            assert pred["decision"] in ("APPROVE", "REVIEW", "BLOCK")
            assert len(pred["explanation"]) > 0

            # Explain endpoint (SHAP + LIME)
            exp_res = client.get(f"/api/v1/transactions/{pred['transaction_id']}/explain", headers=headers)
            assert exp_res.status_code == 200
            assert len(exp_res.json()["lime"]["lime_features"]) > 0

            # Stats + Model metrics
            st_res = client.get("/api/v1/dashboard/stats", headers=headers)
            assert st_res.status_code == 200
            assert st_res.json()["total_transactions"] >= 1

            mm_res = client.get("/api/v1/dashboard/model-metrics", headers=headers)
            assert mm_res.status_code == 200
            assert "Hybrid" in mm_res.json()["models"]

            # Viewer RBAC blocked from settings
            v_login = client.post("/api/v1/auth/login", json={
                "email": "viewer@explainGuard.ai",
                "password": "viewer1234",
            })
            assert v_login.status_code == 200
            v_headers = {"Authorization": f"Bearer {v_login.json()['access_token']}"}
            rbac_res = client.patch("/api/v1/dashboard/settings", headers=v_headers, json={"risk_threshold_high": 0.8})
            assert rbac_res.status_code == 403
    test("FastAPI E2E: Auth, RBAC, Analyze, Explain, Metrics", test_api_end_to_end)

    print("\n" + "=" * 65)
    print(f"  Summary: {passed} Passed, {failed} Failed")
    print("=" * 65)

    if failed > 0:
        sys.exit(1)


if __name__ == "__main__":
    run_all_tests()
