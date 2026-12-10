"""
Model training pipeline.
Trains: LogisticRegression, RandomForest, XGBoost, LightGBM, Isolation Forest, Hybrid Ensemble.
Compares imbalance techniques (Class Weights, RUS, ROS, SMOTE, SMOTE-ENN) strictly inside training.
Never resamples validation or test splits.
"""
import numpy as np
import joblib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any

from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier, IsolationForest
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    roc_auc_score, average_precision_score,
    confusion_matrix, precision_recall_curve, roc_curve
)
from imblearn.combine import SMOTEENN
from imblearn.over_sampling import SMOTE, RandomOverSampler
from imblearn.under_sampling import RandomUnderSampler

import xgboost as xgb
import lightgbm as lgb

from app.core.config import settings
from app.ml.preprocessing.pipeline import FEATURE_COLS
from app.ml.explainability.explain import compute_global_shap

MODELS_DIR = Path(settings.ML_ARTIFACTS_DIR) / "models"
METRICS_DIR = Path(settings.ML_ARTIFACTS_DIR) / "metrics"


def _apply_smote_enn(X_train: np.ndarray, y_train: np.ndarray):
    """Apply SMOTE-ENN ONLY on training data."""
    smote_enn = SMOTEENN(sampling_strategy=0.5, random_state=42)
    X_res, y_res = smote_enn.fit_resample(X_train, y_train)
    print(f"[SMOTE-ENN] Before: {len(y_train):,} | After: {len(y_res):,} (fraud: {int(y_res.sum())})")
    return X_res, y_res


def _get_anomaly_scores(iforest: IsolationForest, X: np.ndarray, if_min: float, if_max: float) -> np.ndarray:
    """Return normalized anomaly scores in [0,1] where 1 = most anomalous."""
    raw = iforest.decision_function(X)
    scores = 1.0 - (raw - if_min) / (if_max - if_min + 1e-9)
    return np.clip(scores, 0.0, 1.0)


def _downsample_curve(x_vals: np.ndarray, y_vals: np.ndarray, max_points: int = 40):
    if len(x_vals) <= max_points:
        return [{"x": round(float(x), 4), "y": round(float(y), 4)} for x, y in zip(x_vals, y_vals)]
    idx = np.linspace(0, len(x_vals) - 1, max_points, dtype=int)
    return [{"x": round(float(x_vals[i]), 4), "y": round(float(y_vals[i]), 4)} for i in idx]


def _eval_metrics(y_true, y_prob, threshold=0.5) -> Dict[str, Any]:
    y_pred = (y_prob >= threshold).astype(int)
    cm = confusion_matrix(y_true, y_pred)
    tn, fp, fn, tp = cm.ravel() if cm.shape == (2, 2) else (0, 0, 0, int(cm[0, 0]))
    fpr = float(fp / (fp + tn)) if (fp + tn) > 0 else 0.0
    fnr = float(fn / (fn + tp)) if (fn + tp) > 0 else 0.0
    return {
        "accuracy":  round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall":    round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1":        round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "roc_auc":   round(float(roc_auc_score(y_true, y_prob)), 4) if len(np.unique(y_true)) > 1 else 0.0,
        "pr_auc":    round(float(average_precision_score(y_true, y_prob)), 4) if len(np.unique(y_true)) > 1 else 0.0,
        "fpr":       round(fpr, 4),
        "fnr":       round(fnr, 4),
        "threshold": round(float(threshold), 4),
        "tp": int(tp), "fp": int(fp), "fn": int(fn), "tn": int(tn),
    }


def _curves(y_true, y_prob) -> Dict[str, Any]:
    if len(np.unique(y_true)) < 2:
        return {"pr_curve": [], "roc_curve": []}
    prec, rec, _ = precision_recall_curve(y_true, y_prob)
    fpr, tpr, _ = roc_curve(y_true, y_prob)
    # Sort PR by recall ascending for clean plotting
    order = np.argsort(rec)
    return {
        "pr_curve": _downsample_curve(rec[order], prec[order]),
        "roc_curve": _downsample_curve(fpr, tpr),
    }


def _best_f1_threshold(y_val, y_prob_val) -> float:
    """Find threshold maximizing F1 on validation set."""
    if len(np.unique(y_val)) < 2:
        return 0.5
    prec, rec, thresholds = precision_recall_curve(y_val, y_prob_val)
    if len(thresholds) == 0:
        return 0.5
    f1s = 2 * prec[:-1] * rec[:-1] / (prec[:-1] + rec[:-1] + 1e-9)
    idx = int(np.argmax(f1s))
    return float(thresholds[idx])


def _imbalance_benchmark(X_train_aug, y_train, X_val_aug, y_val, X_test_aug, y_test) -> list:
    """Compare imbalance handling strategies strictly inside training."""
    strategies = []
    configs = [
        ("No Resampling (Baseline)", None),
        ("Class Weights (scale_pos_weight)", "weights"),
        ("Random Undersampling", RandomUnderSampler(sampling_strategy=0.5, random_state=42)),
        ("Random Oversampling", RandomOverSampler(sampling_strategy=0.5, random_state=42)),
        ("SMOTE", SMOTE(sampling_strategy=0.5, random_state=42)),
        ("SMOTE-ENN", SMOTEENN(sampling_strategy=0.5, random_state=42)),
    ]
    n_pos = max(int((y_train == 1).sum()), 1)
    n_neg = max(int((y_train == 0).sum()), 1)

    for label, sampler in configs:
        try:
            spw = 1.0
            if sampler == "weights":
                X_tr, y_tr = X_train_aug, y_train
                spw = n_neg / n_pos
            elif sampler is not None:
                X_tr, y_tr = sampler.fit_resample(X_train_aug, y_train)
            else:
                X_tr, y_tr = X_train_aug, y_train

            clf = xgb.XGBClassifier(
                n_estimators=150, max_depth=5, learning_rate=0.07,
                subsample=0.8, colsample_bytree=0.8, scale_pos_weight=spw,
                eval_metric="aucpr", random_state=42, n_jobs=-1,
            )
            clf.fit(X_tr, y_tr, eval_set=[(X_val_aug, y_val)], verbose=False)
            p_val = clf.predict_proba(X_val_aug)[:, 1]
            p_test = clf.predict_proba(X_test_aug)[:, 1]
            tau = _best_f1_threshold(y_val, p_val)
            m = _eval_metrics(y_test, p_test, tau)
            m["strategy"] = label
            m["train_samples"] = int(len(y_tr))
            m["train_fraud"] = int(y_tr.sum())
            strategies.append(m)
        except Exception as e:
            print(f"[ImbalanceBenchmark] Skipped {label}: {e}")
    return strategies


def train_all(data: Dict[str, Any], version: str = "v1") -> Dict[str, Any]:
    """
    Train all models and persist comparison metrics, curves, global SHAP, and versioned artifacts.
    """
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    METRICS_DIR.mkdir(parents=True, exist_ok=True)

    X_train, y_train = data["X_train"], data["y_train"]
    X_val,   y_val   = data["X_val"],   data["y_val"]
    X_test,  y_test  = data["X_test"],  data["y_test"]

    results = {}

    # ── 1. Isolation Forest (unsupervised, fit only on legitimate training rows) ─
    print("[Training] Isolation Forest...")
    iforest = IsolationForest(n_estimators=100, contamination=0.015, random_state=42, n_jobs=-1)
    legit_mask = (y_train == 0)
    iforest.fit(X_train[legit_mask] if legit_mask.sum() > 10 else X_train)
    raw_train = iforest.decision_function(X_train)
    if_min = float(raw_train.min())
    if_max = float(raw_train.max())

    if_scores_train = _get_anomaly_scores(iforest, X_train, if_min, if_max)
    if_scores_val   = _get_anomaly_scores(iforest, X_val, if_min, if_max)
    if_scores_test  = _get_anomaly_scores(iforest, X_test, if_min, if_max)
    joblib.dump(iforest, MODELS_DIR / "isolation_forest.pkl")

    if_tau = _best_f1_threshold(y_val, if_scores_val)
    results["Isolation Forest"] = {
        "model": iforest, "threshold": if_tau,
        "val_metrics": _eval_metrics(y_val, if_scores_val, if_tau),
        "test_metrics": _eval_metrics(y_test, if_scores_test, if_tau),
        "curves": _curves(y_test, if_scores_test),
    }

    # Augmented feature matrices (append IF anomaly score)
    X_train_aug = np.hstack([X_train, if_scores_train.reshape(-1, 1)])
    X_val_aug   = np.hstack([X_val,   if_scores_val.reshape(-1, 1)])
    X_test_aug  = np.hstack([X_test,  if_scores_test.reshape(-1, 1)])

    # ── 2. SMOTE-ENN strictly on training fold ────────────────────────────────
    X_train_res, y_train_res = _apply_smote_enn(X_train_aug, y_train)

    # ── 3. Logistic Regression ────────────────────────────────────────────────
    print("[Training] Logistic Regression...")
    lr = LogisticRegression(class_weight="balanced", max_iter=500, random_state=42)
    lr.fit(X_train_aug, y_train)
    lr_prob_val  = lr.predict_proba(X_val_aug)[:, 1]
    lr_prob_test = lr.predict_proba(X_test_aug)[:, 1]
    tau_lr = _best_f1_threshold(y_val, lr_prob_val)
    results["Logistic Regression"] = {
        "model": lr, "threshold": tau_lr,
        "val_metrics":  _eval_metrics(y_val,  lr_prob_val,  tau_lr),
        "test_metrics": _eval_metrics(y_test, lr_prob_test, tau_lr),
        "curves": _curves(y_test, lr_prob_test),
    }
    joblib.dump(lr, MODELS_DIR / "logistic_regression.pkl")

    # ── 4. Random Forest ──────────────────────────────────────────────────────
    print("[Training] Random Forest...")
    rf = RandomForestClassifier(
        n_estimators=200, max_depth=12, class_weight="balanced_subsample",
        random_state=42, n_jobs=-1
    )
    rf.fit(X_train_aug, y_train)
    rf_prob_val  = rf.predict_proba(X_val_aug)[:, 1]
    rf_prob_test = rf.predict_proba(X_test_aug)[:, 1]
    tau_rf = _best_f1_threshold(y_val, rf_prob_val)
    results["Random Forest"] = {
        "model": rf, "threshold": tau_rf,
        "val_metrics":  _eval_metrics(y_val,  rf_prob_val,  tau_rf),
        "test_metrics": _eval_metrics(y_test, rf_prob_test, tau_rf),
        "curves": _curves(y_test, rf_prob_test),
    }
    joblib.dump(rf, MODELS_DIR / "random_forest.pkl")

    # ── 5. XGBoost ────────────────────────────────────────────────────────────
    print("[Training] XGBoost...")
    xgb_model = xgb.XGBClassifier(
        n_estimators=300, max_depth=6, learning_rate=0.05,
        subsample=0.8, colsample_bytree=0.8,
        eval_metric="aucpr", random_state=42, n_jobs=-1,
    )
    xgb_model.fit(X_train_aug, y_train, eval_set=[(X_val_aug, y_val)], verbose=False)
    xgb_prob_val  = xgb_model.predict_proba(X_val_aug)[:, 1]
    xgb_prob_test = xgb_model.predict_proba(X_test_aug)[:, 1]
    tau_xgb = _best_f1_threshold(y_val, xgb_prob_val)
    results["XGBoost"] = {
        "model": xgb_model, "threshold": tau_xgb,
        "val_metrics":  _eval_metrics(y_val,  xgb_prob_val,  tau_xgb),
        "test_metrics": _eval_metrics(y_test, xgb_prob_test, tau_xgb),
        "curves": _curves(y_test, xgb_prob_test),
    }
    joblib.dump(xgb_model, MODELS_DIR / "xgboost.pkl")

    # ── 6. XGBoost + SMOTE-ENN ────────────────────────────────────────────────
    print("[Training] XGBoost + SMOTE-ENN...")
    xgb_sme = xgb.XGBClassifier(
        n_estimators=300, max_depth=6, learning_rate=0.05,
        subsample=0.8, colsample_bytree=0.8,
        eval_metric="aucpr", random_state=42, n_jobs=-1,
    )
    xgb_sme.fit(X_train_res, y_train_res, eval_set=[(X_val_aug, y_val)], verbose=False)
    xgb_sme_val  = xgb_sme.predict_proba(X_val_aug)[:, 1]
    xgb_sme_test = xgb_sme.predict_proba(X_test_aug)[:, 1]
    tau_xsme = _best_f1_threshold(y_val, xgb_sme_val)
    results["XGBoost+SMOTEENN"] = {
        "model": xgb_sme, "threshold": tau_xsme,
        "val_metrics":  _eval_metrics(y_val,  xgb_sme_val,  tau_xsme),
        "test_metrics": _eval_metrics(y_test, xgb_sme_test, tau_xsme),
        "curves": _curves(y_test, xgb_sme_test),
    }
    joblib.dump(xgb_sme, MODELS_DIR / "xgboost_smoteenn.pkl")

    # ── 7. LightGBM ───────────────────────────────────────────────────────────
    print("[Training] LightGBM...")
    lgb_model = lgb.LGBMClassifier(
        n_estimators=300, num_leaves=31, learning_rate=0.05,
        feature_fraction=0.8, min_child_samples=20,
        random_state=42, n_jobs=-1, verbose=-1,
    )
    lgb_model.fit(X_train_aug, y_train, eval_set=[(X_val_aug, y_val)],
                  callbacks=[lgb.early_stopping(50, verbose=False), lgb.log_evaluation(-1)])
    lgb_prob_val  = lgb_model.predict_proba(X_val_aug)[:, 1]
    lgb_prob_test = lgb_model.predict_proba(X_test_aug)[:, 1]
    tau_lgb = _best_f1_threshold(y_val, lgb_prob_val)
    results["LightGBM"] = {
        "model": lgb_model, "threshold": tau_lgb,
        "val_metrics":  _eval_metrics(y_val,  lgb_prob_val,  tau_lgb),
        "test_metrics": _eval_metrics(y_test, lgb_prob_test, tau_lgb),
        "curves": _curves(y_test, lgb_prob_test),
    }
    joblib.dump(lgb_model, MODELS_DIR / "lightgbm.pkl")

    # ── 8. Hybrid Ensemble (select best alpha on validation PR-AUC) ───────────
    print("[Training] Hybrid Ensemble...")
    best_alpha = 0.85
    best_val_prauc = -1.0
    for candidate_alpha in (0.7, 0.8, 0.85, 0.9, 0.95):
        hv = candidate_alpha * xgb_sme_val + (1.0 - candidate_alpha) * if_scores_val
        score = average_precision_score(y_val, hv) if len(np.unique(y_val)) > 1 else 0.0
        if score > best_val_prauc:
            best_val_prauc = score
            best_alpha = candidate_alpha

    hybrid_val  = best_alpha * xgb_sme_val  + (1.0 - best_alpha) * if_scores_val
    hybrid_test = best_alpha * xgb_sme_test + (1.0 - best_alpha) * if_scores_test
    tau_hybrid = _best_f1_threshold(y_val, hybrid_val)
    results["Hybrid"] = {
        "model": xgb_sme,
        "threshold": tau_hybrid,
        "alpha": best_alpha,
        "val_metrics":  _eval_metrics(y_val,  hybrid_val,  tau_hybrid),
        "test_metrics": _eval_metrics(y_test, hybrid_test, tau_hybrid),
        "curves": _curves(y_test, hybrid_test),
    }

    # ── Global TreeSHAP + Imbalance Benchmark ─────────────────────────────────
    aug_feature_names = list(FEATURE_COLS) + ["if_anomaly_score"]
    sample_test = X_test_aug[:min(500, len(X_test_aug))]
    global_shap = compute_global_shap(xgb_sme, sample_test, aug_feature_names)
    with open(METRICS_DIR / "global_shap.json", "w") as f:
        json.dump(global_shap, f, indent=2)

    imbalance_comparison = _imbalance_benchmark(
        X_train_aug, y_train, X_val_aug, y_val, X_test_aug, y_test
    )

    # ── Persist Comparison & Training Report ──────────────────────────────────
    all_metrics = {
        "meta": {
            **data["meta"],
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "model_version": version,
            "hybrid_alpha": best_alpha,
        },
        "models": {
            name: {
                "val": r["val_metrics"],
                "test": r["test_metrics"],
                "threshold": round(float(r["threshold"]), 4),
                "curves": r["curves"],
            }
            for name, r in results.items()
        },
        "imbalance_comparison": imbalance_comparison,
        "global_shap": global_shap,
    }
    with open(METRICS_DIR / "model_comparison.json", "w") as f:
        json.dump(all_metrics, f, indent=2)

    # Sample background for LIME
    rng = np.random.default_rng(42)
    sample_idx = rng.choice(len(X_train_aug), min(250, len(X_train_aug)), replace=False)
    X_train_sample = X_train_aug[sample_idx]

    primary = {
        "model": xgb_sme,
        "iforest": iforest,
        "if_min": if_min,
        "if_max": if_max,
        "scaler": data["scaler"],
        "feature_cols": FEATURE_COLS,
        "threshold": tau_hybrid,
        "alpha": best_alpha,
        "meta": data["meta"],
        "version": version,
        "X_train_sample": X_train_sample,
    }
    joblib.dump(primary, MODELS_DIR / "primary_model.pkl")
    joblib.dump(primary, MODELS_DIR / f"primary_model_{version}.pkl")
    print(f"[Training] Complete. Primary model ({version}) saved.")
    return results
