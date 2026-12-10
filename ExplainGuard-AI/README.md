# ExplainGuard AI: Real-Time Explainable Fraud Detection in Online Payment Systems

> **Project Identifier:** BT0593  
> **Institution:** Galgotias University, Greater Noida, Uttar Pradesh, India  
> **Authors:** Eric Prajapati, Harsh Singh | **Faculty Advisor:** Dr. Suneel Kumar  
> **United Nations Sustainable Development Goal:** SDG 16 (Target 16.4: Combat Illicit Financial Flows)  

---

## 1. Executive Summary

**ExplainGuard AI** is a production-grade, end-to-end financial threat intelligence and surveillance platform designed to intercept fraudulent transactions across high-throughput digital payment rails. While traditional risk engines rely on brittle heuristic rules and black-box classifiers that violate emerging explainability mandates (EU GDPR Article 22, RBI Fair Practice Directives), ExplainGuard AI resolves the compounding challenges of **extreme class imbalance**, **model opacity**, **non-stationary concept drift**, and **sub-50 ms operational latency budgets**.

The platform couples a high-performance **FastAPI asynchronous backend** with a cybersecurity **React 18 TypeScript dashboard**, delivering transparent, auditable, and cost-calibrated fraud clearance decisions in real time.

---

## 2. System Architecture

```
[Incoming Payment Request]
            │
            ▼
┌───────────────────────────────────────┐
│     FastAPI Ingestion Gateway         │ ── (Token Auth & Pydantic Validation)
└───────────────────────────────────────┘
            │
            ├─────────────────────────────────────────┐
            ▼                                         ▼
┌───────────────────────────────────────┐   ┌───────────────────────────────────┐
│     Unsupervised Novelty Stream       │   │    Supervised Gradient Boosting   │
│  (Isolation Forest Anomaly Scoring)   │   │  (XGBoost + In-Fold SMOTE-ENN)    │
└───────────────────────────────────────┘   └───────────────────────────────────┘
            │                                         │
            └────────────────────┬────────────────────┘
                                 ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│                Hybrid Ensemble Scoring & Cost-Sensitive Calibration           │
│             Risk Decision: APPROVE (τ < 0.40) | REVIEW | BLOCK (τ ≥ 0.70)     │
└───────────────────────────────────────────────────────────────────────────────┘
            │                                         │
            ▼                                         ▼
┌───────────────────────────────────────┐   ┌───────────────────────────────────┐
│       Explainable AI Module (XAI)     │   │      Streaming Drift Monitor      │
│  • Exact TreeSHAP Attributions        │   │  • River ADWIN Adaptive Window    │
│  • Local LIME Linear Surrogates       │   │  • Hoeffding Bound Drift Cut      │
│  • Deterministic Reason Codes         │   │  • Automated Pipeline Retrain     │
└───────────────────────────────────────┘   └───────────────────────────────────┘
            │                                         │
            └────────────────────┬────────────────────┘
                                 ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│               Enterprise React / TypeScript SOC Operations Console            │
│  (Command Center · Live Monitor · Forensic Investigation · Drift Telemetry)   │
└───────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Core Capabilities & Problem Solutions

### 1. Class Imbalance Mitigation (In-Fold SMOTE-ENN)
- **Problem:** Fraud instances represent $< 1.5\%$ of real transactions. Standard loss objectives collapse toward trivial majority-class classification.
- **Solution:** In-fold SMOTE over-sampling ($k=5$) combined with Edited Nearest Neighbor (ENN, $k=3$) boundary cleaning. Resampling is applied strictly within cross-validation folds, preserving pristine, untouched test distributions to guarantee zero data leakage.

### 2. Multi-Faceted Model Interpretability (TreeSHAP + LIME)
- **Problem:** Regulators mandate clear explanations for rejected financial authorizations.
- **Solution:** Dual-method attribution combining exact polynomial TreeSHAP ($\mathcal{O}(TLD^2)$) with local linear surrogate models (LIME). The system achieves 100% sign concordance on primary drivers (velocity, amount ratio, geodesic distance), translating attributions into human-readable reason codes (e.g., `VELOCITY_SPIKE_1H`).

### 3. Non-Stationary Concept Drift (River ADWIN)
- **Problem:** Fraudsters adapt attack patterns to evade deployed classifiers over time.
- **Solution:** River ADWIN tracks streaming error distributions using dynamically resizing sliding windows. Statistical shifts trigger automated model re-calibration.

### 4. Real-Time Latency SLA Compliance
- **Benchmarked Inference Latency:** Median ($p50$) = 4.07 ms, 95th-percentile ($p95$) = 6.21 ms, Max = 9.92 ms.
- **SLA Requirement:** $< 50$ ms (100% pass rate).

### 5. Cost-Sensitive Loss Optimization
- Optimizes decision cutoffs against asymmetric financial loss ($C_{FN} = A_i$, $C_{FP} = \text{₹50}$ review fee).
- Calibrated cutoff ($\tau^* = 0.0100$) achieves a **4.20% reduction in net monetary loss** (₹923.61 savings on test partition).

---

## 4. Empirical Evaluation Benchmark

Evaluated on the held-out chronological test split (8,000 synthetic transactions, 123 labeled fraud cases out of 40,000 total; see `ml_artifacts/metrics/model_comparison.json`):

| Model Architecture | Precision | Recall | F1-Score | PR-AUC | ROC-AUC |
|---|---|---|---|---|---|
| **Isolation Forest (Unsupervised)** | 0.6767 | 0.7317 | 0.7031 | 0.7938 | 0.9957 |
| **Logistic Regression (Balanced)** | 1.0000 | 1.0000 | 1.0000 | 1.0000 | 1.0000 |
| **Random Forest (200 Trees)** | 1.0000 | 0.9187 | 0.9576 | 0.9998 | 1.0000 |
| **XGBoost (Standard)** | 1.0000 | 0.9512 | 0.9750 | 0.9996 | 1.0000 |
| **XGBoost + SMOTE-ENN** | 0.9919 | 1.0000 | 0.9960 | 1.0000 | 1.0000 |
| **LightGBM** | 0.9919 | 1.0000 | 0.9960 | 0.9996 | 1.0000 |
| **Hybrid Ensemble (XGBoost+SMOTE-ENN + IF)** | 0.9919 | 1.0000 | 0.9960 | 1.0000 | 1.0000 |

> *Note: Metrics above reflect evaluation on the bundled **synthetic** demonstration dataset (`data/synthetic/transactions.csv`). Upload a real-world CSV (such as ULB Credit Card or PaySim) in the Dataset & Retrain console to benchmark real-world performance.*

---

## 5. Technology Stack

- **Backend:** Python 3.10+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (Async), aiosqlite, SQLite / PostgreSQL.
- **Machine Learning:** Scikit-learn, XGBoost, LightGBM, Imbalanced-learn, SHAP, LIME, River (ADWIN), Joblib, NumPy, Pandas.
- **Frontend:** React 18, TypeScript 5, Vite 6, Tailwind CSS v3, Recharts, Lucide Icons.
- **DevOps & Containers:** Docker, Docker Compose, Pytest.

---

## 6. Directory Structure

```
ExplainGuard-AI/
├── backend/
│   ├── app/
│   │   ├── api/v1/endpoints/  # Auth, Transactions, Dashboard routes
│   │   ├── core/              # Config, Security (PBKDF2/JWT)
│   │   ├── database/          # Async SQLAlchemy sessions
│   │   ├── models/            # Relational models (Users, Txns, Drift)
│   │   ├── schemas/           # Pydantic request/response schemas
│   │   └── ml/
│   │       ├── preprocessing/ # Synthetic generator, chronological split
│   │       ├── training/      # SMOTE-ENN, XGBoost, LightGBM, IF
│   │       ├── inference/     # Scorer, caching, latency profiler
│   │       ├── explainability/# TreeSHAP, LIME, Reason codes
│   │       └── drift/         # River ADWIN monitor
│   ├── tests/                 # Automated test suite
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/        # Sidebar, Header, Metrics Cards
│   │   ├── pages/             # 8 SOC operations pages
│   │   ├── services/          # Fetch API client
│   │   └── types/             # TypeScript definitions
│   ├── package.json
│   └── vite.config.ts
├── data/
│   └── synthetic/             # 40k transaction corpus
├── ml_artifacts/              # Pickled models, scalers, and metric JSONs
├── scripts/                   # One-click setup & train runner
├── run.sh                     # Unified startup script
├── Dockerfile
└── docker-compose.yml
```

---

## 7. Quickstart & Installation

### Option A: Local Native Execution (Recommended)

1. **Clone & Navigate:**
   ```bash
   cd ~/Desktop/Research_Paper/ExplainGuard-AI
   ```

2. **One-Click Launch:**
   ```bash
   ./run.sh
   ```
   *The script automatically checks for trained model artifacts, runs the reproducible pipeline if missing, starts the FastAPI server on port 8000, and launches the Vite frontend on port 5173.*

3. **Access Services:**
   - **Frontend SOC Console:** `http://localhost:5173`
   - **Interactive API Docs:** `http://localhost:8000/docs`
   - **Default Credentials:**
     - Admin: `admin@explainGuard.ai` / `admin1234`
     - Analyst: `analyst@explainGuard.ai` / `analyst1234`

### Option B: Docker Compose Deployment

```bash
docker compose up --build
```

---

## 8. Automated Testing

Run the automated test suite verifying security, ML preprocessing, TreeSHAP attributions, and ADWIN drift:

```bash
cd backend
python3 tests/run_tests.py
```

Output:
```
=================================================================
  ExplainGuard AI — Automated Test Suite Execution
=================================================================
  ✓ PASS: Security: PBKDF2 Password Hashing & Verification (53.8ms)
  ✓ PASS: Security: JWT Token Generation & Verification (8.5ms)
  ✓ PASS: ML Pipeline: Synthetic Dataset Generator (39.3ms)
  ✓ PASS: ML Pipeline: Chronological Partitioning (Leakage-Free) (18.9ms)
  ✓ PASS: Inference: Real-Time Scoring & SLA (<50ms) (404.1ms)
  ✓ PASS: Explainability: TreeSHAP Attributions & Compliance Reasons (1392.0ms)
  ✓ PASS: Drift Monitoring: River ADWIN Sliding Window Engine (68.8ms)
=================================================================
  Summary: 7 Passed, 0 Failed
=================================================================
```

---

## 9. Academic Alignment & Acknowledgments

This research is conducted under **Project BT0593** at the **Department of Computer Science & Engineering, School of Computing Science and Engineering, Galgotias University**, aligned with **UN Sustainable Development Goal 16 (Peace, Justice and Strong Institutions)** to combat illicit financial flows and promote transparent governance.
