# ExplainGuard AI — System Design & End-to-End Workflow

> **Project:** ExplainGuard AI (Real-Time Explainable & Drift-Adaptive Fraud Detection Platform)  
> **Frontend:** React 18 + TypeScript + Tailwind CSS (Orange & White SOC UI, Port `5173`)  
> **Backend:** FastAPI + Async SQLAlchemy + SQLite/PostgreSQL (Port `8000`)  
> **ML / XAI / Drift:** Scikit-Learn, XGBoost, LightGBM, Imbalanced-Learn (SMOTE-ENN), Isolation Forest, TreeSHAP, LIME, River ADWIN

---

## 1. High-Level Architecture Diagram

```mermaid
flowchart TD
    subgraph ClientLayer["Client & Presentation Layer (Port 5173)"]
        UI["React 18 + TypeScript SOC Console"]
        WSClient["WebSocket Live Feed Listener"]
    end

    subgraph GatewayLayer["API & Security Layer (FastAPI Port 8000)"]
        Auth["JWT Auth + PBKDF2 + RBAC Guards (Admin / Analyst / Viewer)"]
        TxAPI["Transaction Endpoints (/api/v1/transactions/*)"]
        DashAPI["Dashboard, Datasets, Drift & Settings (/api/v1/dashboard/*)"]
        WSServer["ConnectionManager (/ws/live-feed)"]
    end

    subgraph MLLayer["Hybrid ML, XAI & Drift Engine"]
        Pre["Schema Adapter & StandardScaler (preprocess_single)"]
        IF["Isolation Forest (if_min / if_max Normalization)"]
        XGB["XGBoost + SMOTE-ENN Classifier"]
        Scorer["Hybrid Risk Combiner & Decision Gate (APPROVE / REVIEW / BLOCK)"]
        SHAP["Exact TreeSHAP + Reason Code Generator"]
        LIME["LIME Local Surrogate Explainer"]
        ADWIN["River ADWIN Drift Monitor (delta=0.002)"]
    end

    subgraph DataLayer["Persistence & Artifacts"]
        DB["SQLite / PostgreSQL (Users, Transactions, ModelVersions, DriftEvents, AuditLogs)"]
        Disk["ML Artifacts (primary_model.pkl, primary_model_vN.pkl, model_comparison.json, global_shap.json)"]
    end

    UI -->|REST JSON + Bearer JWT| Auth
    Auth --> TxAPI
    Auth --> DashAPI
    WSServer -->|transaction_scored event| WSClient

    TxAPI --> Pre
    Pre --> IF
    IF -->|anomaly_score| XGB
    IF --> Scorer
    XGB -->|fraud_probability| Scorer
    Scorer --> SHAP
    TxAPI -->|On Inspect| LIME
    Scorer -->|fraud_probability| ADWIN

    TxAPI --> DB
    TxAPI --> WSServer
    DashAPI --> DB
    DashAPI --> Disk
    DashAPI --> ADWIN
```

---

## 2. Real-Time Transaction Scoring Workflow

```mermaid
sequenceDiagram
    autonumber
    actor Client as Payment Client / SOC User
    participant API as FastAPI (/transactions/analyze)
    participant Auth as JWT & RBAC Guard
    participant Scorer as Hybrid Scorer (scorer.py)
    participant XAI as TreeSHAP Engine (explain.py)
    participant Drift as River ADWIN (adwin_monitor.py)
    participant DB as SQLite / PostgreSQL
    participant WS as WebSocket (/ws/live-feed)

    Client->>API: POST /api/v1/transactions/analyze (TransactionIn + JWT)
    API->>Auth: Verify HS256 JWT & Active User
    Auth-->>API: Authorized User
    API->>Scorer: score_transaction(txn_dict, primary_model.pkl)
    Scorer->>Scorer: engineer_features() + StandardScaler.transform()
    Scorer->>Scorer: IsolationForest.decision_function() -> anomaly_score [0,1]
    Scorer->>Scorer: XGBoost.predict_proba(X_aug) -> fraud_probability [0,1]
    Scorer->>Scorer: hybrid = alpha * fraud_prob + (1 - alpha) * anomaly_score
    Scorer->>Scorer: Classify via RISK_THRESHOLD_HIGH (0.70) & REVIEW (0.40)
    Scorer-->>API: fraud_probability, anomaly_score, risk_level, decision, inference_ms
    API->>XAI: compute_shap(model, X_aug) + build_explanation_text()
    XAI-->>API: top_features + deterministic audit reasons
    API->>Drift: monitor.update(fraud_probability)
    alt Drift Detected by ADWIN
        Drift-->>API: drift_triggered = True
        API->>DB: Insert DriftEvent row
    end
    API->>DB: Insert Transaction record
    API->>WS: manager.broadcast(transaction_scored)
    WS-->>Client: Push real-time update to Command Center & Live Monitor
    API-->>Client: HTTP 200 PredictionOut JSON
```

---

## 3. Leakage-Free ML Training, Promotion & Rollback Flow

```mermaid
flowchart LR
    A["CSV Upload or Synthetic Data (40,000 rows)"] --> B["adapt_dataset_schema() (ULB / PaySim / Native)"]
    B --> C["Chronological Split (70% Train / 10% Val / 20% Test)"]
    C --> D["Fit StandardScaler on Train ONLY"]
    D --> E["Fit Isolation Forest on Legitimate Train ONLY"]
    E --> F["Append anomaly_score -> X_train_aug, X_val_aug, X_test_aug"]
    F --> G["Apply SMOTE-ENN strictly on X_train_aug (Val & Test untouched)"]
    G --> H["Train LR, RF, XGBoost, XGBoost+SMOTEENN, LightGBM & Hybrid"]
    H --> I["Tune Validation F1 Cutoff & Alpha on X_val_aug"]
    I --> J["Evaluate Untouched Test Split -> model_comparison.json + global_shap.json"]
    J --> K{"Validation Gate: new_f1 >= prev_f1 - 0.02?"}
    K -- Yes --> L["Promote New Version (primary_model.pkl) & Invalidate Scorer Cache"]
    K -- No --> M["Retain Previous Active Model Version & Archive Candidate"]
```

---

## 4. Forensic Investigation & Analyst Review State Machine

```mermaid
stateDiagram-v2
    [*] --> ScoredByModel: POST /transactions/analyze
    ScoredByModel --> APPROVE: hybrid < 0.40
    ScoredByModel --> REVIEW: 0.40 <= hybrid < 0.70
    ScoredByModel --> BLOCK: hybrid >= 0.70

    REVIEW --> ForensicInspect: GET /transactions/{id}/explain
    BLOCK --> ForensicInspect: GET /transactions/{id}/explain
    APPROVE --> ForensicInspect: GET /transactions/{id}/explain

    state ForensicInspect {
        [*] --> ComputeTreeSHAP
        ComputeTreeSHAP --> ComputeLIME: labels=(1,) against X_train_sample
        ComputeLIME --> RenderCharts: Dual attribution + reason codes
    }

    ForensicInspect --> MarkedLegitimate: PATCH /review (Analyst/Admin)
    ForensicInspect --> EscalatedTier2: PATCH /review (Analyst/Admin)
    ForensicInspect --> ConfirmedFraud: PATCH /review (Analyst/Admin)

    MarkedLegitimate --> [*]: AuditLog written
    EscalatedTier2 --> [*]: AuditLog written
    ConfirmedFraud --> [*]: AuditLog written
```

---

## 5. Relational Database ER Diagram

```mermaid
erDiagram
    USERS {
        int id PK
        string email UK
        string hashed_password
        string full_name
        enum role "admin | analyst | viewer"
        boolean is_active
        datetime created_at
    }

    TRANSACTIONS {
        int id PK
        string transaction_id UK
        float amount
        string transaction_type
        int transaction_hour
        float velocity_1h
        float velocity_24h
        float amount_ratio
        float distance_from_home_km
        float fraud_probability
        float anomaly_score
        enum risk_level "LOW | MEDIUM | HIGH"
        enum decision "APPROVE | REVIEW | BLOCK"
        string model_version
        json explanation
        json shap_values
        float inference_ms
        boolean is_synthetic
        string reviewed_by
        string review_decision
        datetime created_at
    }

    MODEL_VERSIONS {
        int id PK
        string version UK
        string algorithm
        boolean is_active
        string artifact_path
        json metrics
        int training_rows
        datetime created_at
    }

    DRIFT_EVENTS {
        int id PK
        datetime detected_at
        string feature
        int n_obs
        string description
        string model_version
        boolean retrain_triggered
    }

    AUDIT_LOGS {
        int id PK
        int user_id FK
        string action
        string resource
        string resource_id
        json detail
        datetime created_at
    }

    USERS ||--o{ AUDIT_LOGS : "records actions"
```
