# ExplainGuard AI

<div align="center">

**A real-time, explainable, drift-adaptive fraud detection platform**

[Project Overview](#project-overview) •
[Features](#key-features) •
[Architecture](#system-architecture) •
[Getting Started](#getting-started) •
[API](#api-overview) •
[Documentation](#documentation)

</div>

---

## Project Overview

**ExplainGuard AI** is an end-to-end financial fraud detection system built for real-time transaction monitoring, transparent model decisions, and continuous drift awareness.

The project combines a high-performance Python backend, machine-learning models, explainability mechanisms, a drift monitor, and an operations-focused React dashboard.

> **Project Identifier:** BT0593  
> **Institution:** Galgotias University, Greater Noida, Uttar Pradesh, India  
> **Authors:** Eric Prajapati and Harsh Singh  
> **Faculty Advisor:** Dr. Suneel Kumar

The repository contains the complete application under [`ExplainGuard-AI/`](./ExplainGuard-AI).

---

## Key Features

- Real-time transaction fraud scoring
- Supervised and unsupervised machine-learning models
- Cost-sensitive fraud decisioning
- Exact TreeSHAP-style model explanations
- Human-readable fraud reason codes
- ADWIN-based streaming concept drift monitoring
- Chronological data splitting to reduce leakage
- Interactive monitoring dashboard
- Transaction investigation and audit views
- Synthetic transaction dataset and bundled trained artifacts
- Docker Compose deployment support
- FastAPI interactive API documentation
- Automated backend test scripts

---

## System Architecture

```text
┌──────────────────────┐
│  React + TypeScript  │
│  SOC Dashboard       │
└──────────┬───────────┘
           │ HTTP / WebSocket
           ▼
┌──────────────────────┐
│  FastAPI Backend     │
│  Auth + REST API     │
└──────────┬───────────┘
           │
     ┌─────┴────────────────┐
     │                      │
     ▼                      ▼
┌──────────────┐      ┌──────────────┐
│ ML Scoring   │      │ SQLAlchemy   │
│ Ensemble     │      │ Database     │
└──────┬───────┘      └──────────────┘
       │
       ├── Isolation Forest novelty detection
       ├── XGBoost / LightGBM / Random Forest
       ├── Explainability and reason codes
       └── ADWIN drift monitoring
```

### Runtime Flow

1. A transaction is submitted to the FastAPI ingestion layer.
2. Pydantic validates the request and authentication middleware authorizes the user.
3. The preprocessing pipeline prepares model input features.
4. The ensemble produces an anomaly/fraud score.
5. The score is mapped to an approval, review, or block decision.
6. Explainability logic identifies the main fraud-driving features.
7. The transaction and explanation are exposed through the dashboard and API.
8. Incoming outcome streams are monitored for concept drift.

---

## Technology Stack

### Backend

- Python 3.10+
- FastAPI
- Pydantic
- SQLAlchemy with async SQLite support
- PBKDF2 password hashing
- JWT authentication
- WebSocket support

### Machine Learning

- Scikit-learn
- XGBoost
- LightGBM
- Imbalanced-learn
- SHAP
- LIME
- River ADWIN
- Pandas and NumPy
- Joblib

### Frontend

- React 18
- TypeScript
- Vite
- Tailwind CSS
- Recharts
- Lucide React

### Deployment

- Docker
- Docker Compose
- npm
- Python virtual environments

---

## Repository Structure

```text
Research_Paper/
├── README.md
└── ExplainGuard-AI/
    ├── backend/
    │   ├── app/
    │   │   ├── api/v1/endpoints/     # REST endpoints
    │   │   ├── core/                 # Security and configuration
    │   │   ├── database/             # Database session setup
    │   │   ├── ml/                   # Training, scoring, XAI, drift
    │   │   ├── models/               # SQLAlchemy entities
    │   │   └── schemas/              # Pydantic schemas
    │   ├── tests/
    │   └── requirements.txt
    ├── frontend/
    │   └── src/
    │       ├── components/
    │       ├── pages/
    │       ├── services/
    │       └── types/
    ├── data/synthetic/
    ├── ml_artifacts/
    │   ├── metrics/
    │   └── models/
    ├── scripts/
    ├── docs/
    ├── docker-compose.yml
    ├── Dockerfile
    ├── package.json
    └── run.sh
```

---

## Getting Started

### Prerequisites

- macOS, Linux, or Windows
- Python 3.10 or newer
- Node.js 18 or newer
- npm
- Git
- Docker and Docker Compose, if using containers

### Clone the Repository

```bash
git clone git@github.com:HarshS99/Research_Paper.git
cd Research_Paper
```

You can also use HTTPS:

```bash
git clone https://github.com/HarshS99/Research_Paper.git
```

---

## Run Locally

### Recommended: One-Click Script

```bash
cd ExplainGuard-AI
./run.sh
```

The script can train the models when artifacts are missing, start the FastAPI backend, and launch the Vite frontend.

### Application URLs

| Service | URL |
|---|---|
| Frontend dashboard | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| Interactive API docs | http://localhost:8000/docs |
| OpenAPI schema | http://localhost:8000/openapi.json |

### Default Demo Credentials

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@explainGuard.ai` | `admin1234` |
| Analyst | `analyst@explainGuard.ai` | `analyst1234` |

> Demo credentials are intended for local evaluation only. Change or remove them before production deployment.

---

## Manual Setup

### 1. Create a Python Environment

```bash
cd ExplainGuard-AI
python3 -m venv venv
source venv/bin/activate
pip install -r backend/requirements.txt
```

### 2. Train or Generate Models

```bash
python scripts/setup_and_train.py
```

Bundled trained artifacts are already included in `ml_artifacts/`.

### 3. Start the Backend

```bash
cd backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 4. Start the Frontend

Open another terminal:

```bash
cd ExplainGuard-AI/frontend
npm install
npm run dev
```

---

## Docker Deployment

```bash
cd ExplainGuard-AI
docker compose up --build
```

Stop the services:

```bash
docker compose down
```

---

## API Overview

The complete interactive API is available at [http://localhost:8000/docs](http://localhost:8000/docs).

Typical endpoint groups include:

- Authentication and JWT token management
- Transaction ingestion and scoring
- Fraud investigation
- Dashboard metrics
- Model and drift status
- System and audit information

Example health check:

```bash
curl http://localhost:8000/health
```

---

## Dashboard Modules

- **Dashboard:** Fraud and system performance overview
- **Live Monitor:** Incoming transaction monitoring
- **Investigation:** Transaction analysis and review
- **Explainable AI:** Feature contributions and fraud reasons
- **Drift Monitoring:** Statistical drift signals
- **Model Performance:** Model metrics and comparisons
- **Dataset Management:** Dataset upload and retraining workflows
- **Simulator:** Test transaction generation
- **Settings:** Application configuration

---

## Testing

Run the backend test runner:

```bash
cd ExplainGuard-AI/backend
python3 tests/run_tests.py
```

The runner covers project areas such as password security, JWT handling, synthetic data generation, chronological partitioning, real-time inference, explainability, and ADWIN drift monitoring.

---

## Data and Evaluation

The included synthetic dataset supports the bundled demonstration and development workflow.

Model metrics are stored in:

- `ExplainGuard-AI/ml_artifacts/metrics/model_comparison.json`
- `ExplainGuard-AI/ml_artifacts/metrics/global_shap.json`

Trained model artifacts are stored in:

```text
ExplainGuard-AI/ml_artifacts/models/
```

> Synthetic metrics demonstrate system behavior and should not be presented as real-world production performance.

---

## Security and Production Notes

Before deploying publicly:

- Replace demo credentials and secret keys
- Configure environment variables securely
- Use PostgreSQL or another managed database
- Enable HTTPS and restrictive CORS settings
- Add rate limiting and request size controls
- Configure centralized logging and monitoring
- Protect model and audit-log endpoints
- Add a secrets manager
- Establish model review and retraining governance

The repository includes `.env.example` files for environment configuration. Never commit real API keys, passwords, database credentials, or private keys.

---

## Documentation

- [Project README](./ExplainGuard-AI/README.md)
- [System Architecture](./ExplainGuard-AI/docs/ARCHITECTURE.md)
- [System Design](./ExplainGuard-AI/docs/SYSTEM_DESIGN.md)

---

## Academic Context

ExplainGuard AI is aligned with the United Nations Sustainable Development Goal 16, particularly efforts to combat illicit financial flows and improve transparency and institutional accountability.

---

## Contributing

Contributions are welcome.

1. Create a branch for your change.
2. Add focused tests for new behavior.
3. Keep credentials and generated runtime files out of Git.
4. Open a pull request with a clear description.

---

## License

No license is currently specified. Add an appropriate license before external reuse or distribution.
