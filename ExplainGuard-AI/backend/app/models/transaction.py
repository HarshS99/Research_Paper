from sqlalchemy import String, Float, Integer, Boolean, DateTime, Text, JSON, Enum as SAEnum
from sqlalchemy.orm import Mapped, mapped_column
from app.database.session import Base
from app.models import utcnow, RiskLevel, Decision
from datetime import datetime
from typing import Optional


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    transaction_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    transaction_type: Mapped[str] = mapped_column(String(64), default="PURCHASE")
    merchant: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    merchant_category: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    transaction_hour: Mapped[int] = mapped_column(Integer, default=12)
    day_of_week: Mapped[int] = mapped_column(Integer, default=0)
    is_weekend: Mapped[bool] = mapped_column(Boolean, default=False)
    is_international: Mapped[bool] = mapped_column(Boolean, default=False)
    is_new_merchant: Mapped[bool] = mapped_column(Boolean, default=False)
    device_mismatch: Mapped[bool] = mapped_column(Boolean, default=False)
    is_high_risk_country: Mapped[bool] = mapped_column(Boolean, default=False)
    velocity_1h: Mapped[float] = mapped_column(Float, default=0.0)
    velocity_24h: Mapped[float] = mapped_column(Float, default=0.0)
    amount_ratio: Mapped[float] = mapped_column(Float, default=1.0)
    distance_from_home_km: Mapped[float] = mapped_column(Float, default=0.0)
    card_age_days: Mapped[float] = mapped_column(Float, default=365.0)
    failed_attempts_24h: Mapped[int] = mapped_column(Integer, default=0)

    # Prediction results
    fraud_probability: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    anomaly_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    risk_level: Mapped[Optional[str]] = mapped_column(SAEnum(RiskLevel), nullable=True)
    decision: Mapped[Optional[str]] = mapped_column(SAEnum(Decision), nullable=True)
    model_version: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    explanation: Mapped[Optional[str]] = mapped_column(JSON, nullable=True)
    shap_values: Mapped[Optional[str]] = mapped_column(JSON, nullable=True)
    inference_ms: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    # Ground truth / review
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=False)
    true_label: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    reviewed_by: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    review_decision: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    review_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
