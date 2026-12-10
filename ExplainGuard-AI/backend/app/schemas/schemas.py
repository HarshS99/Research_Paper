"""Pydantic schemas for requests and responses."""
from pydantic import BaseModel, Field, field_validator
from typing import Optional, List, Dict, Any
from datetime import datetime
import re


# ── Auth ──────────────────────────────────────────────────────────────────────
class UserCreate(BaseModel):
    email: str
    password: str = Field(min_length=8)
    full_name: str = ""
    role: str = "viewer"

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", v):
            raise ValueError("Invalid email address")
        return v.lower().strip()


class UserLogin(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", v):
            raise ValueError("Invalid email address")
        return v.lower().strip()


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    email: str
    role: str


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


# ── Transaction ───────────────────────────────────────────────────────────────
class TransactionIn(BaseModel):
    transaction_id: Optional[str] = None
    amount: float = Field(gt=0)
    transaction_type: str = "PURCHASE"
    merchant: Optional[str] = None
    merchant_category: Optional[str] = None
    transaction_hour: int = Field(ge=0, le=23, default=12)
    day_of_week: int = Field(ge=0, le=6, default=0)
    is_weekend: bool = False
    is_international: bool = False
    is_new_merchant: bool = False
    device_mismatch: bool = False
    is_high_risk_country: bool = False
    velocity_1h: float = Field(ge=0, default=1.0)
    velocity_24h: float = Field(ge=0, default=4.0)
    amount_ratio: float = Field(ge=0, default=1.0)
    distance_from_home_km: float = Field(ge=0, default=0.0)
    card_age_days: float = Field(ge=0, default=365.0)
    failed_attempts_24h: int = Field(ge=0, default=0)
    is_synthetic: bool = False
    true_label: Optional[int] = None

    @field_validator("transaction_id", mode="before")
    @classmethod
    def gen_id(cls, v):
        if not v:
            import uuid
            return f"TXN-{uuid.uuid4().hex[:10].upper()}"
        return v


class PredictionOut(BaseModel):
    transaction_id: str
    fraud_probability: float
    anomaly_score: float
    hybrid_score: float
    risk_level: str
    decision: str
    model_version: str
    threshold: float
    inference_ms: float
    explanation: List[str]
    shap_top: List[Dict[str, Any]]
    db_id: Optional[int] = None


class TransactionOut(BaseModel):
    id: int
    transaction_id: str
    amount: float
    transaction_type: str
    merchant: Optional[str] = None
    merchant_category: Optional[str] = None
    transaction_hour: int = 12
    day_of_week: int = 0
    is_weekend: bool = False
    is_international: bool = False
    is_new_merchant: bool = False
    device_mismatch: bool = False
    is_high_risk_country: bool = False
    velocity_1h: float = 0.0
    velocity_24h: float = 0.0
    amount_ratio: float = 1.0
    distance_from_home_km: float = 0.0
    card_age_days: float = 365.0
    failed_attempts_24h: int = 0
    fraud_probability: Optional[float]
    anomaly_score: Optional[float]
    risk_level: Optional[str]
    decision: Optional[str]
    model_version: Optional[str]
    explanation: Optional[Any] = None
    shap_values: Optional[Any] = None
    inference_ms: Optional[float]
    is_synthetic: bool
    true_label: Optional[int]
    reviewed_by: Optional[str] = None
    review_decision: Optional[str]
    review_notes: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class TransactionReview(BaseModel):
    review_decision: str  # "legitimate" | "confirmed_fraud" | "escalated"
    review_notes: Optional[str] = None


# ── Dashboard ─────────────────────────────────────────────────────────────────
class DashboardStats(BaseModel):
    total_transactions: int
    total_fraud: int
    total_legitimate: int
    total_review: int
    fraud_rate: float
    avg_inference_ms: float
    model_version: str
    drift_status: Dict[str, Any]
    volume_series: List[Dict[str, Any]] = []
    risk_distribution: List[Dict[str, Any]] = []


# ── Training ──────────────────────────────────────────────────────────────────
class TrainRequest(BaseModel):
    dataset_path: Optional[str] = None
    n_synthetic: int = Field(default=40000, ge=500, le=200000)


class TrainResponse(BaseModel):
    status: str
    model_version: str
    promoted: bool = True
    metrics: Dict[str, Any]


# ── Settings ──────────────────────────────────────────────────────────────────
class ThresholdUpdate(BaseModel):
    risk_threshold_high: Optional[float] = Field(None, ge=0.05, le=0.99)
    risk_threshold_review: Optional[float] = Field(None, ge=0.01, le=0.95)
    rate_limit_per_minute: Optional[int] = Field(None, ge=10, le=5000)
