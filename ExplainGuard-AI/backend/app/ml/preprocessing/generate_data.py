"""
Synthetic dataset generator.
Produces realistic-looking transaction data with configurable fraud patterns.
All data is SYNTHETIC — never presented as real-world results.
"""
import numpy as np
import pandas as pd
from pathlib import Path
from datetime import datetime, timedelta
import random
import uuid

RANDOM_STATE = 42
rng = np.random.default_rng(RANDOM_STATE)


MERCHANT_CATEGORIES = [
    "grocery", "electronics", "restaurant", "travel", "gas_station",
    "online_shopping", "healthcare", "entertainment", "clothing", "atm"
]


def _base_transaction(ts: datetime, idx: int) -> dict:
    merchant_cat = random.choice(MERCHANT_CATEGORIES)
    hour = ts.hour
    is_weekend = ts.weekday() >= 5
    amount = float(np.clip(rng.lognormal(mean=5.0, sigma=1.0), 1, 50000))
    return dict(
        transaction_id=f"TXN-{idx:07d}",
        amount=round(amount, 2),
        merchant_category=merchant_cat,
        transaction_hour=hour,
        day_of_week=ts.weekday(),
        is_weekend=int(is_weekend),
        is_international=int(rng.random() < 0.08),
        is_new_merchant=int(rng.random() < 0.12),
        device_mismatch=int(rng.random() < 0.05),
        is_high_risk_country=int(rng.random() < 0.04),
        velocity_1h=float(rng.poisson(1)),
        velocity_24h=float(rng.poisson(4)),
        amount_ratio=round(float(rng.lognormal(mean=0, sigma=0.5)), 4),
        distance_from_home_km=float(np.clip(rng.exponential(10), 0, 5000)),
        card_age_days=float(rng.uniform(1, 2000)),
        failed_attempts_24h=int(rng.poisson(0.1)),
        timestamp=ts.isoformat(),
        Class=0,
    )


def _inject_fraud(txn: dict) -> dict:
    """Modify a transaction to look fraudulent."""
    txn = txn.copy()
    pattern = random.choice(["high_amount", "velocity", "night_intl", "new_merchant"])
    if pattern == "high_amount":
        txn["amount"] = round(float(rng.uniform(5000, 50000)), 2)
        txn["amount_ratio"] = round(float(rng.uniform(5, 30)), 4)
    elif pattern == "velocity":
        txn["velocity_1h"] = int(rng.uniform(8, 20))
        txn["velocity_24h"] = int(rng.uniform(20, 50))
        txn["failed_attempts_24h"] = int(rng.uniform(2, 8))
    elif pattern == "night_intl":
        txn["transaction_hour"] = int(rng.uniform(0, 5))
        txn["is_international"] = 1
        txn["is_high_risk_country"] = 1
        txn["distance_from_home_km"] = float(rng.uniform(500, 5000))
    else:
        txn["is_new_merchant"] = 1
        txn["device_mismatch"] = 1
        txn["amount"] = round(float(rng.uniform(1000, 20000)), 2)
    txn["Class"] = 1
    return txn


def generate_dataset(n_total: int = 40_000, fraud_rate: float = 0.015) -> pd.DataFrame:
    """
    Generate n_total synthetic transactions with fraud_rate prevalence.
    Returns a pd.DataFrame, chronologically ordered.
    """
    start_dt = datetime(2024, 1, 1, 0, 0, 0)
    timestamps = [start_dt + timedelta(minutes=i * 2) for i in range(n_total)]
    n_fraud = int(n_total * fraud_rate)
    fraud_indices = set(rng.choice(n_total, n_fraud, replace=False).tolist())

    rows = []
    for i, ts in enumerate(timestamps):
        txn = _base_transaction(ts, i)
        if i in fraud_indices:
            txn = _inject_fraud(txn)
        rows.append(txn)

    df = pd.DataFrame(rows)
    df["log_amount"] = np.log1p(df["amount"])
    return df


def save_dataset(path: str, n_total: int = 40_000) -> pd.DataFrame:
    df = generate_dataset(n_total)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)
    print(f"[SyntheticGen] Saved {len(df):,} rows → {path}  (fraud={df['Class'].sum():,})")
    return df


if __name__ == "__main__":
    import sys
    out = sys.argv[1] if len(sys.argv) > 1 else "data/synthetic/transactions.csv"
    save_dataset(out)
