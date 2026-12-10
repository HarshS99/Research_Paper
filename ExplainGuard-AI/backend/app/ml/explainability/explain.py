"""
Explainability: TreeSHAP global/local + LIME local surrogate.
"""
import numpy as np
from typing import Dict, Any, List, Optional

from app.ml.preprocessing.pipeline import FEATURE_COLS

FEATURE_LABELS = {
    "amount": "Transaction Amount",
    "log_amount": "Log(Amount)",
    "transaction_hour": "Transaction Hour",
    "day_of_week": "Day of Week",
    "is_weekend": "Weekend Transaction",
    "is_international": "International Card",
    "is_new_merchant": "New Merchant",
    "device_mismatch": "Device Mismatch",
    "is_high_risk_country": "High-Risk Country",
    "velocity_1h": "Transactions (1h)",
    "velocity_24h": "Transactions (24h)",
    "amount_ratio": "Amount/Historical Ratio",
    "distance_from_home_km": "Distance from Home (km)",
    "card_age_days": "Card Age (days)",
    "failed_attempts_24h": "Failed Attempts (24h)",
    "if_anomaly_score": "Isolation Forest Anomaly",
}


def _get_feature_names(X_aug: np.ndarray) -> List[str]:
    base = list(FEATURE_COLS)
    if X_aug.shape[1] > len(base):
        base.append("if_anomaly_score")
    return base


def compute_global_shap(model, X_aug_sample: np.ndarray, feature_names: List[str]) -> List[Dict[str, Any]]:
    """Compute global mean |SHAP| values across a background sample."""
    try:
        import shap
        explainer = shap.TreeExplainer(model)
        shap_vals = explainer.shap_values(X_aug_sample)
        if isinstance(shap_vals, list):
            shap_vals = shap_vals[1]
        mean_abs = np.abs(shap_vals).mean(axis=0)
        mean_signed = shap_vals.mean(axis=0)
        items = [
            {
                "feature": fname,
                "label": FEATURE_LABELS.get(fname, fname),
                "mean_abs_shap": round(float(m_abs), 5),
                "mean_shap": round(float(m_sig), 5),
            }
            for fname, m_abs, m_sig in zip(feature_names, mean_abs, mean_signed)
        ]
        items.sort(key=lambda x: x["mean_abs_shap"], reverse=True)
        return items
    except Exception as e:
        return [{"feature": "error", "label": str(e), "mean_abs_shap": 0.0, "mean_shap": 0.0}]


def compute_shap(model, X_aug: np.ndarray, feature_names: List[str]) -> Dict[str, Any]:
    """Compute TreeSHAP values for a single sample X_aug (1, n_features)."""
    try:
        import shap
        explainer = shap.TreeExplainer(model)
        shap_vals = explainer.shap_values(X_aug)
        if isinstance(shap_vals, list):
            shap_vals = shap_vals[1]
        values = shap_vals[0].tolist() if hasattr(shap_vals[0], "tolist") else list(shap_vals[0])
        expected = float(
            explainer.expected_value[1]
            if isinstance(explainer.expected_value, (list, np.ndarray))
            else explainer.expected_value
        )
        pairs = sorted(
            zip(feature_names, values), key=lambda x: abs(x[1]), reverse=True
        )
        return {
            "shap_values": dict(pairs),
            "top_features": [
                {
                    "feature": k,
                    "label": FEATURE_LABELS.get(k, k),
                    "shap": round(float(v), 5),
                    "direction": "risk_increase" if v > 0 else "risk_decrease",
                }
                for k, v in pairs[:10]
            ],
            "expected_value": expected,
        }
    except Exception as e:
        return {"error": str(e), "shap_values": {}, "top_features": [], "expected_value": 0.0}


def compute_lime(model, X_train_sample: np.ndarray, X_instance: np.ndarray,
                 feature_names: List[str]) -> Dict[str, Any]:
    """Compute LIME local surrogate explanation."""
    try:
        import lime.lime_tabular as lt
        explainer = lt.LimeTabularExplainer(
            X_train_sample,
            feature_names=feature_names,
            class_names=["Legitimate", "Fraud"],
            mode="classification",
            random_state=42,
        )
        exp = explainer.explain_instance(
            X_instance[0], model.predict_proba, num_features=10, labels=(1,)
        )
        target_label = 1 if 1 in exp.available_labels() else exp.available_labels()[0]
        raw = exp.as_list(label=target_label)
        return {
            "lime_features": [
                {
                    "condition": cond,
                    "weight": round(float(w), 5),
                    "direction": "risk_increase" if w > 0 else "risk_decrease",
                }
                for cond, w in raw
            ]
        }
    except Exception as e:
        return {"error": str(e), "lime_features": []}


def build_explanation_text(shap_result: Dict[str, Any], decision: Optional[str] = None) -> List[str]:
    """Generate plain-language reason codes directly from TreeSHAP attributions."""
    risk_up_templates = {
        "amount": "Transaction amount deviates substantially from typical spending levels",
        "log_amount": "Log-scaled transaction amount increases estimated risk",
        "velocity_1h": "Multiple transactions occurred within a short 1-hour window",
        "velocity_24h": "Elevated cumulative transaction velocity in the past 24 hours",
        "distance_from_home_km": "Transaction location differs significantly from usual activity",
        "is_international": "Cross-border / international card activity detected",
        "device_mismatch": "Device fingerprint does not match previously registered device",
        "is_high_risk_country": "Transaction originated from a high-risk jurisdiction",
        "failed_attempts_24h": "Multiple failed authorization attempts recorded in past 24 hours",
        "amount_ratio": "Transaction amount is significantly higher than user's historical median",
        "is_new_merchant": "First-time interaction with an unrecognized merchant category",
        "transaction_hour": "Transaction occurred during an unusual off-peak hour",
        "if_anomaly_score": "Unsupervised Isolation Forest flagged unusual feature combination",
        "card_age_days": "Recent card issuance age contributes to elevated risk profile",
    }
    risk_down_templates = {
        "amount": "Transaction amount aligns with typical cardholder activity",
        "velocity_1h": "Normal short-term transaction velocity",
        "velocity_24h": "Consistent 24-hour transaction frequency",
        "distance_from_home_km": "Transaction location matches usual geographic footprint",
        "amount_ratio": "Amount aligns closely with historical spending median",
        "card_age_days": "Established card tenure lowers fraud likelihood",
        "failed_attempts_24h": "No prior failed authorization attempts observed",
        "device_mismatch": "Recognized cardholder device profile",
        "if_anomaly_score": "Behavior lies well within normal Isolation Forest region",
    }

    reasons: List[str] = []
    for feat in shap_result.get("top_features", []):
        if feat["direction"] == "risk_increase" and abs(feat["shap"]) > 0.01:
            key = feat["feature"]
            msg = risk_up_templates.get(key)
            if msg and msg not in reasons:
                reasons.append(msg)

    if not reasons:
        for feat in shap_result.get("top_features", []):
            if feat["direction"] == "risk_decrease" and abs(feat["shap"]) > 0.01:
                key = feat["feature"]
                msg = risk_down_templates.get(key)
                if msg and msg not in reasons:
                    reasons.append(msg)

    if not reasons:
        if decision == "APPROVE":
            reasons.append("Feature attributions fall within expected legitimate behavior bounds")
        else:
            reasons.append("Combined feature interactions elevated predicted fraud probability")

    return reasons[:5]
