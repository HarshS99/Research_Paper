"""
Data preprocessing pipeline for ExplainGuard AI.
Handles dataset schema adaptation (ULB, PaySim, custom CSV), validation,
feature engineering, missing value imputation, duplicate detection, and
chronological splitting. Fits scalers strictly on training data.
"""
import numpy as np
import pandas as pd
from pathlib import Path
from sklearn.preprocessing import StandardScaler
from typing import Tuple, Dict, Any, Optional
import joblib

from app.core.config import settings

FEATURE_COLS = [
    "amount", "log_amount", "transaction_hour", "day_of_week", "is_weekend",
    "is_international", "is_new_merchant", "device_mismatch", "is_high_risk_country",
    "velocity_1h", "velocity_24h", "amount_ratio", "distance_from_home_km",
    "card_age_days", "failed_attempts_24h",
]

TARGET_COL = "Class"


def adapt_dataset_schema(df: pd.DataFrame) -> Tuple[pd.DataFrame, str]:
    """
    Adapt varying dataset schemas (ULB, PaySim, ExplainGuard native) into a unified internal schema.
    Never fabricates user history/location/device data when unavailable; uses explicit neutral 0.0 placeholders.
    """
    df = df.copy()
    schema_type = "Custom"

    # Target column detection
    if "Class" not in df.columns:
        for cand in ("isFraud", "is_fraud", "fraud", "label", "target"):
            if cand in df.columns:
                df["Class"] = df[cand].astype(int)
                break

    if "V1" in df.columns and "Amount" in df.columns:
        schema_type = "ULB_CreditCard"
        df["amount"] = df["Amount"].astype(float)
        if "Time" in df.columns:
            df["transaction_hour"] = ((df["Time"] / 3600.0) % 24).astype(int)
            df["day_of_week"] = ((df["Time"] / 86400.0) % 7).astype(int)
            df["is_weekend"] = (df["day_of_week"] >= 5).astype(int)
    elif "isFraud" in df.columns and "step" in df.columns:
        schema_type = "PaySim"
        df["transaction_hour"] = (df["step"] % 24).astype(int)
        df["day_of_week"] = ((df["step"] // 24) % 7).astype(int)
        df["is_weekend"] = (df["day_of_week"] >= 5).astype(int)
    elif "velocity_1h" in df.columns and "amount_ratio" in df.columns:
        schema_type = "ExplainGuard_Synthetic" if df.get("transaction_id", pd.Series(dtype=str)).astype(str).str.startswith("TXN-").any() else "ExplainGuard_Native"

    if "amount" not in df.columns:
        for cand in ("Amount", "amt", "transaction_amount", "value"):
            if cand in df.columns:
                df["amount"] = pd.to_numeric(df[cand], errors="coerce").fillna(0.0)
                break
        if "amount" not in df.columns:
            df["amount"] = 0.0

    # Chronological ordering if timestamp or step or Time exists
    if "timestamp" in df.columns:
        df = df.sort_values("timestamp").reset_index(drop=True)
    elif "Time" in df.columns:
        df = df.sort_values("Time").reset_index(drop=True)
    elif "step" in df.columns:
        df = df.sort_values("step").reset_index(drop=True)

    return df, schema_type


def inspect_dataset(path: str) -> Dict[str, Any]:
    """Validate CSV, detect missing values, duplicates, types, and class distribution."""
    raw_df = pd.read_csv(path)
    missing_counts = {str(k): int(v) for k, v in raw_df.isna().sum().items() if v > 0}
    n_duplicates = int(raw_df.duplicated().sum())
    df, schema_type = adapt_dataset_schema(raw_df)

    has_target = TARGET_COL in df.columns
    n_fraud = int(df[TARGET_COL].sum()) if has_target else 0
    n_total = len(df)
    fraud_rate = round(float(n_fraud / n_total), 5) if (has_target and n_total > 0) else 0.0

    # Summary statistics for amount
    amount_stats = {}
    if "amount" in df.columns and n_total > 0:
        amount_stats = {
            "min": round(float(df["amount"].min()), 2),
            "median": round(float(df["amount"].median()), 2),
            "mean": round(float(df["amount"].mean()), 2),
            "max": round(float(df["amount"].max()), 2),
        }

    preview_rows = raw_df.head(10).fillna("").to_dict(orient="records")

    return {
        "file_path": path,
        "schema_detected": schema_type,
        "n_rows": n_total,
        "n_columns": len(raw_df.columns),
        "columns": list(raw_df.columns),
        "dtypes": {str(k): str(v) for k, v in raw_df.dtypes.items()},
        "missing_values": missing_counts,
        "total_missing": int(sum(missing_counts.values())),
        "duplicate_rows": n_duplicates,
        "has_target_label": has_target,
        "n_fraud": n_fraud,
        "n_legitimate": n_total - n_fraud if has_target else n_total,
        "fraud_rate": fraud_rate,
        "amount_stats": amount_stats,
        "preview": preview_rows,
        "is_valid": has_target and n_total >= 50 and "amount" in df.columns,
    }


def load_dataset(path: Optional[str] = None) -> Tuple[pd.DataFrame, str]:
    """Load dataset from path or active default dataset."""
    artifacts_dir = Path(settings.DATA_DIR)

    if path is None:
        uploaded_dir = artifacts_dir / "raw"
        uploaded_active = uploaded_dir / "active_dataset.csv"
        syn_path = artifacts_dir / "synthetic" / "transactions.csv"
        csv_path = artifacts_dir / "raw" / "creditcard.csv"
        if uploaded_active.exists():
            path = str(uploaded_active)
            source = "Uploaded_CSV"
        elif csv_path.exists():
            path = str(csv_path)
            source = "ULB_CreditCard"
        elif syn_path.exists():
            path = str(syn_path)
            source = "Synthetic"
        else:
            from app.ml.preprocessing.generate_data import save_dataset
            path = str(syn_path)
            save_dataset(path)
            source = "Synthetic"
    else:
        source = "Synthetic" if "synthetic" in str(path) else "Uploaded_CSV"

    df = pd.read_csv(path)
    df, detected = adapt_dataset_schema(df)
    if source == "Uploaded_CSV":
        source = f"Uploaded ({detected})"
    # Drop exact duplicate rows safely
    df = df.drop_duplicates().reset_index(drop=True)
    if TARGET_COL not in df.columns:
        raise ValueError("Dataset must contain a target label column ('Class', 'isFraud', or 'label').")
    print(f"[Preprocessing] Loaded {len(df):,} rows from {source} | Fraud: {int(df[TARGET_COL].sum()):,}")
    return df, source


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    """Ensure all required feature columns exist and handle missing numeric values safely."""
    df = df.copy()
    if "amount" not in df.columns and "Amount" in df.columns:
        df["amount"] = pd.to_numeric(df["Amount"], errors="coerce").fillna(0.0)
    else:
        df["amount"] = pd.to_numeric(df.get("amount", 0.0), errors="coerce").fillna(0.0)

    if "log_amount" not in df.columns:
        df["log_amount"] = np.log1p(df["amount"].abs())

    defaults = {
        "transaction_hour": 12, "day_of_week": 0, "is_weekend": 0,
        "is_international": 0, "is_new_merchant": 0, "device_mismatch": 0,
        "is_high_risk_country": 0, "velocity_1h": 0.0, "velocity_24h": 0.0,
        "amount_ratio": 1.0, "distance_from_home_km": 0.0,
        "card_age_days": 365.0, "failed_attempts_24h": 0,
    }
    for col, default in defaults.items():
        if col not in df.columns:
            df[col] = default
        else:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(default)
    return df


def split_chronological(df: pd.DataFrame, train=0.70, val=0.10, test=0.20):
    n = len(df)
    t1 = int(round(n * train))
    t2 = int(round(n * (train + val)))
    return df.iloc[:t1].copy(), df.iloc[t1:t2].copy(), df.iloc[t2:].copy()


def prepare_pipeline(csv_path: Optional[str] = None) -> Dict[str, Any]:
    """
    Full preprocessing pipeline.
    Returns dict with X/y splits, scaler, feature list, and metadata.
    """
    df, source = load_dataset(csv_path)
    df = engineer_features(df)

    for c in FEATURE_COLS:
        if c not in df.columns:
            df[c] = 0.0

    train_df, val_df, test_df = split_chronological(df)

    X_train_raw = train_df[FEATURE_COLS].values.astype(float)
    X_val_raw   = val_df[FEATURE_COLS].values.astype(float)
    X_test_raw  = test_df[FEATURE_COLS].values.astype(float)
    y_train = train_df[TARGET_COL].values.astype(int)
    y_val   = val_df[TARGET_COL].values.astype(int)
    y_test  = test_df[TARGET_COL].values.astype(int)

    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train_raw)
    X_val   = scaler.transform(X_val_raw)
    X_test  = scaler.transform(X_test_raw)

    artifacts_dir = Path(settings.ML_ARTIFACTS_DIR)
    (artifacts_dir / "models").mkdir(parents=True, exist_ok=True)
    joblib.dump(scaler, artifacts_dir / "models" / "scaler.pkl")

    meta = {
        "source": source,
        "n_total": len(df),
        "n_train": len(train_df),
        "n_val": len(val_df),
        "n_test": len(test_df),
        "n_fraud_train": int(y_train.sum()),
        "n_fraud_val": int(y_val.sum()),
        "n_fraud_test": int(y_test.sum()),
        "fraud_rate": float(df[TARGET_COL].mean()),
        "feature_cols": FEATURE_COLS,
    }

    return dict(
        X_train=X_train, X_val=X_val, X_test=X_test,
        y_train=y_train, y_val=y_val, y_test=y_test,
        scaler=scaler, feature_cols=FEATURE_COLS,
        train_df=train_df, val_df=val_df, test_df=test_df,
        meta=meta,
    )


def preprocess_single(txn_dict: dict, scaler: StandardScaler) -> np.ndarray:
    """Preprocess a single transaction dict for inference."""
    df = pd.DataFrame([txn_dict])
    df = engineer_features(df)
    for c in FEATURE_COLS:
        if c not in df.columns:
            df[c] = 0.0
    X = df[FEATURE_COLS].values.astype(float)
    return scaler.transform(X)
