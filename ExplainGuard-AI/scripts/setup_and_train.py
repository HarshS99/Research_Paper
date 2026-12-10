"""
One-click setup & model training script for ExplainGuard AI.
Generates dataset, trains all models, saves enriched evaluation & SHAP artifacts,
and seeds initial scored transactions into SQLite.
"""
import sys
import asyncio
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings
from app.database.session import init_db, AsyncSessionLocal, engine
from app.ml.preprocessing.generate_data import save_dataset, generate_dataset
from app.ml.preprocessing.pipeline import prepare_pipeline
from app.ml.training.train import train_all
from app.ml.inference.scorer import score_transaction, load_primary_model, invalidate_cache
from app.ml.explainability.explain import compute_shap, build_explanation_text, _get_feature_names
from app.models.transaction import Transaction
from app.models.model_version import ModelVersion
from app.models.user import User
from app.core.security import hash_password
from sqlalchemy import select, func, delete


async def main():
    print("=" * 60)
    print("  ExplainGuard AI — System Initialization & Training")
    print("=" * 60)

    print("\n[1/4] Initializing Database Schema...")
    await init_db()

    async with AsyncSessionLocal() as session:
        defaults = [
            ("admin@explainGuard.ai", "admin1234", "Chief Risk Officer", "admin"),
            ("analyst@explainGuard.ai", "analyst1234", "Senior Fraud Analyst", "analyst"),
            ("viewer@explainGuard.ai", "viewer1234", "Compliance Auditor", "viewer"),
        ]
        for email, pwd, name, role in defaults:
            res = await session.execute(select(User).where(User.email == email))
            if not res.scalar_one_or_none():
                session.add(User(
                    email=email,
                    hashed_password=hash_password(pwd),
                    full_name=name,
                    role=role,
                ))
        await session.commit()
        print("  ✓ Verified default role users (admin / analyst / viewer).")

    syn_csv = Path(settings.DATA_DIR) / "synthetic" / "transactions.csv"
    if not syn_csv.exists():
        print("\n[2/4] Generating Synthetic Dataset (40,000 transactions)...")
        save_dataset(str(syn_csv), n_total=40000)
    else:
        print(f"\n[2/4] Using existing dataset at: {syn_csv}")

    print("\n[3/4] Running ML Training Pipeline (SMOTE-ENN + XGBoost + LightGBM + IF + SHAP)...")
    data = prepare_pipeline(str(syn_csv))
    results = train_all(data, version="v1")
    invalidate_cache()
    print("  ✓ Trained models, curves, imbalance comparison, and global TreeSHAP.")

    async with AsyncSessionLocal() as session:
        await session.execute(delete(ModelVersion))
        session.add(ModelVersion(
            version="v1",
            algorithm="XGBoost+SMOTEENN+IsolationForest",
            is_active=True,
            artifact_path=str(Path(settings.ML_ARTIFACTS_DIR) / "models" / "primary_model_v1.pkl"),
            metrics={name: r["test_metrics"] for name, r in results.items()},
            training_rows=data["meta"]["n_train"],
            notes="Initial trained baseline on synthetic dataset",
        ))

        cnt_q = await session.execute(select(func.count()).select_from(Transaction))
        if (cnt_q.scalar() or 0) == 0:
            print("\n[4/4] Seeding 50 Scored Transactions (with SHAP reasons) into Database...")
            primary_pkg = load_primary_model()
            seed_df = generate_dataset(n_total=100, fraud_rate=0.15).head(50)
            for row in seed_df.to_dict(orient="records"):
                res = score_transaction(row, primary_pkg)
                fnames = _get_feature_names(res["X_aug"])
                shap_res = compute_shap(primary_pkg["model"], res["X_aug"], fnames)
                reasons = build_explanation_text(shap_res, res["decision"])
                session.add(Transaction(
                    transaction_id=row["transaction_id"],
                    amount=row["amount"],
                    transaction_type=str(row.get("merchant_category", "PURCHASE")).upper(),
                    merchant=row.get("merchant_category", "ONLINE_RETAIL"),
                    merchant_category=row.get("merchant_category", "RETAIL"),
                    transaction_hour=row.get("transaction_hour", 12),
                    day_of_week=row.get("day_of_week", 0),
                    is_weekend=bool(row.get("is_weekend", 0)),
                    is_international=bool(row.get("is_international", 0)),
                    is_new_merchant=bool(row.get("is_new_merchant", 0)),
                    device_mismatch=bool(row.get("device_mismatch", 0)),
                    is_high_risk_country=bool(row.get("is_high_risk_country", 0)),
                    velocity_1h=row.get("velocity_1h", 1.0),
                    velocity_24h=row.get("velocity_24h", 4.0),
                    amount_ratio=row.get("amount_ratio", 1.0),
                    distance_from_home_km=row.get("distance_from_home_km", 0.0),
                    card_age_days=row.get("card_age_days", 365.0),
                    failed_attempts_24h=row.get("failed_attempts_24h", 0),
                    fraud_probability=res["fraud_probability"],
                    anomaly_score=res["anomaly_score"],
                    risk_level=res["risk_level"],
                    decision=res["decision"],
                    model_version=res["model_version"],
                    explanation=reasons,
                    shap_values={f["feature"]: f["shap"] for f in shap_res.get("top_features", [])},
                    inference_ms=res["inference_ms"],
                    is_synthetic=True,
                    true_label=row.get("Class", 0),
                ))
            print("  ✓ Seeded 50 transactions.")
        else:
            print("\n[4/4] Database already contains transactions — keeping existing rows.")
        await session.commit()

    print("\n" + "=" * 60)
    print("  Setup Complete! System is fully operational.")
    print("=" * 60)
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
