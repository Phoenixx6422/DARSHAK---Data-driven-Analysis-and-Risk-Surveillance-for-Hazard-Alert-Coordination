# **DARSHAK** — Data-driven Analysis and Risk Surveillance for Hazard Alert Coordination
**Pre-Disaster Management & Early Warning System (PDEWS) · Full-Stack Live Risk Intelligence Platform**

---

## Overview

**DARSHAK** (**Data-driven Analysis and Risk Surveillance for Hazard Alert Coordination**) is an India-focused multi-hazard early warning dashboard, serverless + FastAPI backend, and 5-pipeline machine learning engine built to monitor meteorological, hydrological, coastal, terrain, seismic, and official Government of India disaster feeds in real time.

### Core Capabilities
- **Live Real-Time Telemetry:** Fetches live weather and river discharge from **Open-Meteo Weather & GloFAS Flood APIs**, active North Indian Ocean storms from **GDACS RSS**, India news from **Google News RSS**, reverse-geocoded place names via **OpenStreetMap Nominatim**, and official advisories from **NDMA SACHET (`sachet.ndma.gov.in`)** & **PIB India (`pib.gov.in`)**.
- **5-Hazard Machine Learning Engine (`ml_engine/`):** Dedicated `scikit-learn` / `.joblib` models for **Cyclone**, **Flood**, **Heatwave**, **Landslide**, and **Earthquake** hazard scoring combined into **`SafetyScore = 100 - combined_risk`**.
- **Interactive Multi-Layer Map (`frontend/map.html`):**
  - Floating glassmorphic layer selector (`General Live Map`, `Precipitation`, `Flood Risk`, `Landslide`, `Earthquake & Tectonics`, `Cyclone`, `Wind`, `Pressure`).
  - Red–Green risk scale (`0–24.9 Safe`, `25–49.9 Moderate`, `50–74.9 High/Sensitive`, `75–100 Critical/Highly Sensitive`) for Flood, Landslide, and Earthquake views.
  - **Seismic Plates overlay** (Indian–Eurasian MHT, Indo-Burman Trench, Kutch Rift, Narmada–Son Fault, BIS Zones II–V) exclusively on **Earthquake & Tectonics**.
  - **Satellite Imagery toggle** (Esri World Imagery + reference labels vs. Gray Street Map) on both the Risk Map and Home Mini Map.
  - **Light & Dark Mode** frosted glassmorphism UI + 5-second Google-Earth zoom-out intro transitioning to Mini Map.
- **Interactive Disaster Simulator:** What-if hazard simulator (`index.html` modal) with live sliders and preconfigured scenarios; isolated from real-time views until triggered and reversible via **"Go Back to Real-Time Data"**.
- **Cloud User Profiles & Emergency Vault:** Google Sign-In (`email`/`name`/`avatar`) + per-user cloud persistence of emergency contacts, family contacts, blood group, medical notes, and current location via **`@netlify/blobs` (`darshak-cloud-profiles`)** on Netlify and **`user_profiles_cloud`** SQLite storage on FastAPI, with Notifications-only alert preferences.

### Critical Architectural Rule (Fixed)
> **The Disaster Management Authority has NO involvement in generating, approving, modifying, or influencing predictions, risk assessments, or alerts.**
> Whenever combined risk reaches **High** (`50 <= risk < 75`, `SafetyScore <= 50`) or **Critical** (`risk >= 75`, `SafetyScore <= 25`), automated notifications (`WebSocket`, `In-App`) are triggered immediately with `authority_approval_required = False`.

---

## ML Training Datasets & Disaster Scenarios (`ml_engine/`)

Each hazard model is trained in `ml_engine/` (`LogisticRegression` / `HistGradientBoostingClassifier` selected by cross-validated PR-AUC / ROC-AUC) and saved under `ml_engine/models/*.joblib`:

| Hazard Pipeline | Model Artifact | Verified Training Data & Sources | Key Features & Scenarios Covered |
| :--- | :--- | :--- | :--- |
| **Cyclone** (`hazard_cyclone/`) | `cyclone_risk_model.joblib` | **NOAA/IMD IBTrACS North Indian Ocean** (`ml_engine/data/ibtracs.NI.list.v04r01.csv`, **62,912 track rows**; fallback 100 synthetic Bay of Bengal / Arabian Sea tracks) | Max sustained wind (`kt`/`km/h`), central pressure drop (`hPa`), distance & heading toward coastal/target coordinates |
| **Flood** (`hazard_flood/`) | `flood_risk_model.joblib` | **`ml_engine/data/flood_risk_dataset_india.csv`** (**10,000 India hydrology records** across river basins; fallback 800 synthetic basin samples) | River water level vs. danger mark (`m`), river discharge (`m³/s`), 24h cumulative rainfall (`mm`), basin flood history & drainage |
| **Heatwave** (`hazard_heatwave/`) | `heatwave_risk_model.joblib` | **IMD Heatwave & Rothfusz Apparent Temperature Climatology** (**3,000 physics-informed Indian profiles** across `8°–34°N, 69°–95°E`, `16°–48°C`) | Ambient temp vs. IMD thresholds (`>=40°C` plains / `>=37°C` coastal), NOAA Rothfusz Heat Index (`>=44°C`), humidity, wind, peak summer month |
| **Landslide** (`hazard_landslide/`) | `landslide_risk_model.joblib` | **GSI India Landslide Susceptibility & Rainfall Trigger Profiles** (**3,000 terrain–monsoon profiles** across `8°–34.5°N, 70°–96°E`) | Himalayan / Western Ghats / NE regional slope susceptibility index, 24h rainfall trigger (`mm`), soil-moisture/humidity proxy, monsoon seasonality |
| **Earthquake** (`hazard_earthquake/`) | `earthquake_risk_model.joblib` | **Real USGS India Seismic Catalog (`2023–present`, 2,444 `M >= 3.5` events across `6°–38°N, 68°–98°E`)** + rolling 30-day -> next-30-day `M >= 4.5` windows (offline fallback: 2,400 BIS IS-1893 & Gutenberg-Richter profiles) | BIS IS-1893 Seismic Zones II–V, trailing 30d & 180d quake counts, max historical magnitude, proximity to active plate boundaries; plus live 30-day rolling hindcast backtest (`Precision %`, `Recall %`, `Accuracy %`) |

### Interactive Simulation Presets (`POST /api/v1/simulation/simulate`)
- `cyclone_akvan`: Very Severe Cyclone Akvan Landfall (`210 mm` rain, `130 km/h` wind, `965 hPa`)
- `krishna_flood`: Krishna Basin Monsoon Inflow Surge (`185 mm` rain, `+2.4 m` above danger mark at Raichur)
- `urban_deluge`: Urban Flash Flood & Clogged Drainage (`240 mm` rain, poor urban drainage)
- `severe_heatwave` / `himalayan_landslide` / `baseline_calm`: Heatwave (`46°C`), Himalayan rainfall trigger, and calm baseline checks

---

## Hosting Architecture & Capacity

DARSHAK supports two production deployment modes with route parity:

### 1. Netlify Static + Serverless Deployment (`netlify.toml` + `netlify/functions/live-api.js`)
- **Static CDN (`frontend/`):** Serves HTML/CSS/JS globally over Netlify's edge CDN.
- **Serverless Backend (`netlify/functions/live-api.js`, Node 20):** Handles `/health`, `/weather`, `/risk/*`, `/news`, `/alerts/*`, `/cyclone/*`, `/map/live-data`, `/locations/*` (forward & reverse geocoding), `/govt/alerts`, `/flood/analysis`, `/landslide/analysis`, `/earthquake/analysis`, `/profile`, `/auth/*`, and `/api/v1/simulation/*`.
- **Rate-Limit Shielding & Cloud Storage:** Uses a **5-minute in-memory TTL cache** (`CACHE_TTL_MS = 5 * 60 * 1000`) per function instance for Open-Meteo, RSS, USGS, and reverse-geocoding responses to absorb traffic spikes without hitting upstream API limits, paired with **`@netlify/blobs`** (`darshak-cloud-profiles`) for durable per-user cloud profile & emergency contact storage.
- **Capacity Boundaries:**
  - Concurrency scales automatically across Netlify Function instances; actual monthly request, bandwidth, function execution time, and Blob storage limits depend on the active Netlify hosting plan (Free Starter vs. Pro).
  - Upstream unauthenticated data providers (**Open-Meteo**, **OpenStreetMap Nominatim**, **USGS ComCat**, **NDMA SACHET**) enforce their own fair-use / IP rate limits when cache misses occur.
  - Note: Lightweight serverless JS mode uses deterministic meteorological/hydrological scoring mirrors; full Python `scikit-learn` `.joblib` ML inference and WebSocket `/ws/alerts` streams run on the FastAPI container runtime below.

### 2. Full-Stack FastAPI / Docker Deployment (`Dockerfile`, `docker-compose.yml`)
- **FastAPI + Uvicorn (`backend/app/main.py`):** Runs full Python 3.12 ML pipelines (`ml_engine/risk_engine/aggregator.py`), WebSockets (`/ws/alerts`), and SQLite persistence (`backend/data/pdews_records.db`) + static UI at `/ui`.
- **Docker Compose Stack:** Includes PostGIS 15 (`5432`), FastAPI Backend (`8000`), Health API (`8001`), Prometheus (`9090`), and Grafana (`3001`), scaling according to host/cloud VM CPU & RAM.

---

## Team Allocation & Integrated Sub-Project Architecture

| Member | Primary Responsibility | Integrated Directory | Key Components & Artifacts |
| :--- | :--- | :--- | :--- |
| **Yash Raj** | Project Lead + System Architecture | Root (`/`) | System architecture, Docker Compose coordination, integration |
| **Himanshu Shukla** | Database, Persistence & Monitoring | `db/`, `monitoring/`, `backend/app/notifications/`, `backend/app/storage/` | PostgreSQL + PostGIS, SQLite + Netlify Blobs cloud persistence, Prometheus, Grafana, Automated Notification Gateway |
| **Vaibhav Rawat** | Backend & APIs | `backend/`, `netlify/functions/` | FastAPI REST endpoints, WebSockets, live Open-Meteo / GloFAS / USGS / SACHET / PIB / Nominatim ingestion, Netlify serverless mirror |
| **Magai Akash Jagdish** | Data Engineering & GIS | `data_pipeline/` | ETL pipelines, GeoJSON risk zones, India ADM0/ADM1 boundaries, PostGIS spatial queries |
| **Sanskar Dave** | Frontend & Dashboard | `frontend/` | **DARSHAK** glassmorphic UI (`login.html`, `index.html`, `map.html`, `news.html`, `profile.html`), Satellite & Seismic Plate layers, Dark Mode, Disaster Simulator |
| **Mune Harshvardhan Jagdish** | Hazard / Domain ML & Research | `ml_engine/` | Cyclone, Flood, Heatwave, Landslide & Earthquake ML pipelines + 5-hazard SafetyScore aggregator |
| **Tushar Kanaujiya** | Testing & Deployment | `backend/tests/`, `frontend/tests/` | **60 Python Pytest tests + 79 JavaScript Jest tests (139 automated tests total)** |

---

## Repository Structure

```text
.
├── Dockerfile                         # Python 3.12 container running uvicorn backend.app.main:app
├── docker-compose.yml                 # PostGIS 15, Backend (:8000), Health API (:8001), Prometheus (:9090), Grafana (:3001)
├── netlify.toml                       # Netlify publish="frontend", functions="netlify/functions", API rewrites -> live-api
├── package.json                       # Root dependencies (@netlify/blobs for cloud profile persistence)
├── README.md                          # Project overview, ML datasets, hosting capacity & quick start
├── read.md                            # Deep technical reference for developers & AI models
│
├── netlify/functions/
│   └── live-api.js                    # Node 20 serverless mirror of live FastAPI endpoints + Netlify Blobs cloud store
│
├── backend/
│   ├── requirements.txt               # FastAPI, Uvicorn, Pydantic, SQLAlchemy, psycopg2-binary, websockets, pytest, scikit-learn, joblib
│   └── app/
│       ├── main.py                    # FastAPI REST & WebSocket API, mounts frontend/ at /ui
│       ├── notifications/             # Automated Notification Gateway (zero authority approval)
│       ├── services/                  # Open-Meteo, GloFAS, Google News RSS, GDACS, NDMA SACHET, PIB India, USGS, Nominatim
│       └── storage/                   # SQLite (user_profiles_cloud, assessments, simulations, alerts) + JSON audit mirrors
│
├── ml_engine/
│   ├── hazard_cyclone/                # IBTrACS NIO Cyclone ML pipeline
│   ├── hazard_flood/                  # India River Basin Flood ML pipeline
│   ├── hazard_heatwave/               # IMD Heatwave + Rothfusz Heat Index ML pipeline
│   ├── hazard_landslide/              # Terrain Susceptibility + Rainfall Trigger ML pipeline
│   ├── hazard_earthquake/             # USGS India Catalog + BIS Seismic Zone ML pipeline
│   ├── risk_engine/                   # Multi-hazard SafetyScore Aggregator
│   ├── data/                          # IBTrACS CSV, India flood CSV, active gauge/storm snapshots
│   └── models/                        # Pre-trained .joblib model artifacts
│
└── frontend/                          # DARSHAK Web Dashboard
    ├── login.html, index.html, map.html, news.html, profile.html
    ├── css/styles.css                 # Frosted glassmorphism, light/dark themes, horizontal + floating map controls
    ├── data/                          # India ADM0/ADM1 GeoJSON boundaries + mock fallbacks
    ├── js/                            # api.js, utils.js, layout.js, login.js, home.js, map.js, cyclone.js, news.js, profile.js
    └── tests/                         # 79 Jest unit tests
```

---

## How to Run & Test Locally

### 1. Install Dependencies
```bash
pip install -r backend/requirements.txt
npm install
cd frontend && npm install && cd ..
```

### 2. Run Backend Test Suite (60 Pytest Tests)
```bash
cd backend
python -m pytest -v
```

### 3. Run Frontend Test Suite (79 Jest Tests)
```bash
cd frontend
npm test
```

### 4. Start the Integrated Server
```bash
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8080
```
- **DARSHAK UI:** `http://localhost:8080/ui/login.html` (`http://localhost:8080/ui/index.html`)
- **Swagger API Docs:** `http://localhost:8080/docs`
- **WebSocket Alerts Stream:** `ws://localhost:8080/ws/alerts`
- **ML Pipeline Status:** `http://localhost:8080/api/v1/ml/status`
- **Storage Status:** `http://localhost:8080/api/v1/storage/status`

### 5. Run Full Stack with Docker Compose
```bash
docker compose up --build
```
- Backend & UI on `:8000` (`/ui`), PostGIS on `:5432`, Prometheus on `:9090`, Grafana on `:3001` (`admin` / `admin`).
