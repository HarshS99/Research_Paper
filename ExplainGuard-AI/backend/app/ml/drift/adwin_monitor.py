"""
Concept drift detection using River ADWIN.
Monitors the stream of fraud_probability predictions and stores telemetry history.
"""
import json
from collections import deque
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from pathlib import Path
from app.core.config import settings

DRIFT_LOG_PATH = Path(settings.ML_ARTIFACTS_DIR) / "metrics" / "drift_events.json"


class DriftMonitor:
    """Wraps River ADWIN with logging, telemetry window, and fallback."""

    def __init__(self):
        self._adwin = None
        self._n_obs = 0
        self._drift_events: List[Dict] = []
        self._recent_points: deque = deque(maxlen=150)
        self._running_sum = 0.0
        self._init_adwin()
        self._load_history()

    def _init_adwin(self):
        try:
            from river import drift
            self._adwin = drift.ADWIN(delta=0.002)
            print("[Drift] River ADWIN initialized.")
        except ImportError:
            print("[Drift] River not installed — using simple rolling-mean drift detector.")
            self._adwin = None
            self._window: List[float] = []
            self._window_size = 500
            self._global_mean: Optional[float] = None

    def _load_history(self):
        if DRIFT_LOG_PATH.exists():
            try:
                with open(DRIFT_LOG_PATH) as f:
                    self._drift_events = json.load(f)
            except Exception:
                self._drift_events = []

    def _save_history(self):
        DRIFT_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        with open(DRIFT_LOG_PATH, "w") as f:
            json.dump(self._drift_events, f, indent=2, default=str)

    def hydrate(self, values: List[float]) -> None:
        """Replay historical DB predictions on startup without duplicating drift alerts."""
        if self._n_obs > 0 or not values:
            return
        for val in values:
            self._n_obs += 1
            v = float(val)
            self._running_sum += v
            if self._adwin is not None:
                self._adwin.update(v)
            recent_vals = [p["value"] for p in list(self._recent_points)[-19:]] + [v]
            rolling_mean = sum(recent_vals) / len(recent_vals)
            self._recent_points.append({
                "obs": self._n_obs,
                "value": round(v, 4),
                "rolling_mean": round(float(rolling_mean), 4),
                "drift": False,
            })

    def update(self, value: float) -> bool:
        """Feed a prediction value. Returns True if drift detected."""
        self._n_obs += 1
        self._running_sum += float(value)
        drift_detected = False

        if self._adwin is not None:
            self._adwin.update(value)
            drift_detected = bool(self._adwin.drift_detected)
        else:
            self._window.append(value)
            if len(self._window) > self._window_size:
                self._window.pop(0)
            if self._global_mean is None:
                self._global_mean = value
            else:
                self._global_mean = 0.995 * self._global_mean + 0.005 * value
            if len(self._window) >= 100:
                window_mean = sum(self._window[-100:]) / 100
                if abs(window_mean - self._global_mean) > 0.15:
                    drift_detected = True

        recent_vals = [p["value"] for p in list(self._recent_points)[-19:]] + [float(value)]
        rolling_mean = sum(recent_vals) / len(recent_vals)

        self._recent_points.append({
            "obs": self._n_obs,
            "value": round(float(value), 4),
            "rolling_mean": round(float(rolling_mean), 4),
            "drift": drift_detected,
        })

        if drift_detected:
            event = {
                "detected_at": datetime.now(timezone.utc).isoformat(),
                "feature": "fraud_probability",
                "n_obs": self._n_obs,
                "rolling_mean": round(float(rolling_mean), 4),
                "description": f"ADWIN drift detected at observation #{self._n_obs} (rolling mean={rolling_mean:.4f})",
                "model_version": settings.MODEL_VERSION,
            }
            self._drift_events.append(event)
            self._save_history()
            print(f"[Drift] DRIFT DETECTED at obs {self._n_obs}")

        return drift_detected

    @property
    def n_obs(self) -> int:
        return self._n_obs

    @property
    def drift_events(self) -> List[Dict]:
        return list(self._drift_events)

    @property
    def n_drifts(self) -> int:
        return len(self._drift_events)

    def recent_series(self) -> List[Dict[str, Any]]:
        return list(self._recent_points)

    def status(self) -> Dict[str, Any]:
        return {
            "n_obs": self._n_obs,
            "n_drift_events": self.n_drifts,
            "drift_active": bool(self._recent_points and any(p["drift"] for p in list(self._recent_points)[-10:])),
            "engine": "River ADWIN (delta=0.002)" if self._adwin is not None else "Rolling-Mean Fallback",
            "recent_drift": self._drift_events[-1] if self._drift_events else None,
            "model_version": settings.MODEL_VERSION,
        }


_monitor: Optional[DriftMonitor] = None


def get_drift_monitor() -> DriftMonitor:
    global _monitor
    if _monitor is None:
        _monitor = DriftMonitor()
    return _monitor
