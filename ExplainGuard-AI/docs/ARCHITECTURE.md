# ExplainGuard AI — Technical Documentation

## 1. Database Entity-Relationship (ER) Diagram

```
+-----------------------+       +-------------------------------+
|        users          |       |         audit_logs            |
+-----------------------+       +-------------------------------+
| PK id (INT)           |       | PK id (INT)                   |
|    email (UNIQUE)     |<--+   | FK user_id (INT)              |
|    hashed_password    |   |   |    action (VARCHAR)           |
|    full_name          |   +---|    resource / resource_id     |
|    role (admin|       |       |    detail (JSON)              |
|     analyst|viewer)   |       |    created_at (DATETIME)      |
+-----------------------+       +-------------------------------+

+---------------------------------------------------------------+
|                        transactions                           |
+---------------------------------------------------------------+
| PK id (INT)                                                   |
|    transaction_id (UNIQUE VARCHAR)                            |
|    amount, transaction_type, merchant_category                |
|    transaction_hour, day_of_week, is_weekend                  |
|    is_international, is_new_merchant, device_mismatch         |
|    velocity_1h, velocity_24h, amount_ratio                    |
|    distance_from_home_km, card_age_days, failed_attempts_24h  |
|    fraud_probability, anomaly_score, risk_level, decision     |
|    model_version, explanation (JSON), shap_values (JSON)      |
|    inference_ms, is_synthetic, true_label                     |
|    reviewed_by, review_decision, review_notes                 |
|    created_at, updated_at                                     |
+---------------------------------------------------------------+

+-------------------------------+       +-----------------------+
|       model_versions          |       |     drift_events      |
+-------------------------------+       +-----------------------+
| PK id (INT)                   |       | PK id (INT)           |
|    version (UNIQUE)           |       |    detected_at        |
|    algorithm                  |       |    feature            |
|    is_active (BOOL)           |       |    n_obs              |
|    artifact_path              |       |    description        |
|    metrics (JSON)             |       |    model_version      |
|    training_rows              |       |    retrain_triggered  |
+-------------------------------+       +-----------------------+
```

## 2. ML Pipeline Workflow

```
CSV Upload / Synthetic Generator
        |
        v
Schema Adapter (ULB / PaySim / Native) + Duplicate & Missing Checks
        |
        v
Chronological Split: 70% Train | 10% Validation | 20% Held-Out Test
        |
        v
StandardScaler (fit ONLY on Train, transform Val & Test)
        |
        v
Isolation Forest (fit on Legitimate Train) -> Append Anomaly Score Feature
        |
        v
In-Fold SMOTE-ENN (applied ONLY on Train) -> XGBoost / LightGBM / RF / LR
        |
        v
Hybrid Ensemble Blend (Val-Tuned Alpha) -> PR-AUC, ROC-AUC, F1, Confusion Matrix
        |
        v
TreeSHAP Global & Local + LIME Surrogate + River ADWIN Drift Stream
```

## 3. REST & WebSocket API Summary

- `POST /api/v1/auth/login` — JWT authentication (`admin@explainGuard.ai`, `analyst@explainGuard.ai`, `viewer@explainGuard.ai`)
- `POST /api/v1/auth/register` — User registration
- `GET /api/v1/auth/me` — Current authenticated user profile
- `POST /api/v1/transactions/analyze` — Score a single transaction, persist, explain with TreeSHAP, feed ADWIN, broadcast via WebSocket
- `POST /api/v1/transactions/analyze/batch` — Batch score up to 500 transactions
- `GET /api/v1/transactions/` — Paginated, searchable, sortable, risk/decision filterable transaction list
- `GET /api/v1/transactions/{id}/explain` — Live TreeSHAP + LIME surrogate explanation for a transaction
- `PATCH /api/v1/transactions/{id}/review` — Analyst/Admin human review decision (`legitimate`, `confirmed_fraud`, `escalated`)
- `GET /api/v1/dashboard/stats` — Real DB metrics, chronological volume series, risk distribution, ADWIN status
- `GET /api/v1/dashboard/model-metrics` — Evaluated model comparison, PR/ROC curves, imbalance benchmarks, versions
- `GET /api/v1/dashboard/explainability/global` — Global mean |SHAP| feature importance
- `GET /api/v1/dashboard/drift` & `POST /api/v1/dashboard/drift/simulate` — River ADWIN drift history and shift test
- `POST /api/v1/dashboard/datasets/upload` & `GET /api/v1/dashboard/datasets/preview` — CSV upload, validation, and preview
- `POST /api/v1/dashboard/train` & `POST /api/v1/dashboard/models/{version}/activate` — Controlled retraining & rollback (Admin only)
- `GET /api/v1/dashboard/settings` & `PATCH /api/v1/dashboard/settings` — Threshold & rate limit settings (Admin only)
- `WS /ws/live-feed` — Live transaction broadcast channel
