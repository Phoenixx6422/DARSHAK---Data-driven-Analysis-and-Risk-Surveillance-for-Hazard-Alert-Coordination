# **DARSHAK** — Data-driven Analysis and Risk Surveillance for Hazard Alert Coordination
**Pre-Disaster Management & Early Warning System (PDEWS) · Web Dashboard, Serverless Cloud API & Native Android App**

---

## Overview

**DARSHAK** (**Data-driven Analysis and Risk Surveillance for Hazard Alert Coordination**) is an India-focused multi-hazard early warning platform consisting of:
1. A frosted-glass **Web Dashboard** (`frontend/`) deployed over Netlify CDN
2. A **Serverless Cloud API** (`netlify/functions/live-api.js`) + **FastAPI ML Backend** (`backend/`)
3. A **5-Pipeline Machine Learning Engine** (`ml_engine/`)
4. A **Native Android App (Kotlin + Jetpack Compose)** built and packaged from `C:\Users\Himanshu\AndroidStudioProjects\Darshak`

### Core Capabilities
- **Live Real-Time Telemetry:** Fetches live weather & river discharge from **Open-Meteo Weather & GloFAS Flood APIs**, air quality (`PM2.5`, `PM10`, US AQI) from **Open-Meteo CAMS**, active North Indian Ocean storms from **GDACS RSS**, India hazard news from **Google News RSS**, forward/reverse place resolution via **OpenStreetMap Nominatim**, seismic catalogs from **USGS ComCat**, and official Government of India advisories from **NDMA SACHET (`sachet.ndma.gov.in`)** & **PIB India (`pib.gov.in`)**.
- **5-Hazard Machine Learning Engine (`ml_engine/`):** Dedicated `scikit-learn` / `.joblib` models for **Cyclone**, **Flood**, **Heatwave**, **Landslide**, and **Earthquake** hazard scoring combined into **`SafetyScore = 100 - combined_risk`**.
- **Transparent `[i]` Formula & Step-by-Step Breakdown:** Clicking `[i]` on the Home SafetyScore card, Disaster Simulator modal, or any Risk Map popup opens the exact general formula (`RainRisk`, `WindRisk`, `PressureRisk`, hazard weighting, and spatial attenuation) together with plugged-in numbers for that specific location.
- **Full-Screen Frosted-Glass Risk Map (`frontend/map.html`):**
  - Edge-to-edge full-screen satellite map (**Esri World Imagery** default with Street Map toggle) surrounded by translucent frosted-glass floating windows and a scroll-responsive, centered-toggle **Live Telemetry Dock**.
  - Merged **Flood & Precipitation** layer, **Hazard Map**, **Landslide**, **Earthquake & Tectonics**, **Cyclone**, **AQI**, and **Pressure** layer pills.
  - **Seismic Plates overlay** (Indian–Eurasian MHT, Indo-Burman Trench, Kutch Rift, Narmada–Son Fault, BIS Zones II–V) unlocked exclusively on **Earthquake & Tectonics**.
  - Clicking **View Full Map** or anywhere on the Home Mini Map opens the full interactive map directly; **Light & Dark Mode** frosted glassmorphism applies across Home, Map, News, Profile, and Login.
- **Interactive Disaster Simulator & Spatial Decay:**
  - Simulates what-if cyclone, flood, heatwave, and landslide scenarios with predicted `expected_path` trajectory waypoints, isolated from real-time views and reversible via **"Go Back to Real-Time Data"**.
  - Clicking or searching any coordinate on the Risk Map during active Simulation Mode computes a distance-attenuated **Simulated SafetyScore** (`ImpactFactor = max(0.05, exp(-(d / ScaleKm)^1.65))`).
- **Cloud User Profiles, Emergency Vault & Cloud Feedback (`@netlify/blobs` + SQLite):**
  - Google Sign-In (`email`/`name`/`avatar`) and Phone Sign-In restore previously saved cloud profiles across sign-out and re-sign-in via **`@netlify/blobs`** store **`darshak-cloud-profiles`** (`GET/PUT /profile?userKey=...`).
  - Inline **`Edit` / `Done`** profile fields validate and sync directly to the cloud without losing edits (`name`, `phone`, `email`, `location` + GPS, `emergencyContact`, `familyContacts`, `bloodGroup`, `otherInfo`, `preferences`).
  - Home **Send Feedback** section & Profile **Send a message** (`POST /profile/message`) persist user feedback directly in Netlify Blobs store **`darshak-cloud-feedback`** (readable via `GET /profile/messages`) and in SQLite **`support_messages`** on FastAPI.

### Critical Architectural Rule (Fixed)
> **The Disaster Management Authority has NO involvement in generating, approving, modifying, or influencing predictions, risk assessments, or alerts.**
> Whenever combined risk reaches **High** (`50 <= risk < 75`, `SafetyScore <= 50`) or **Critical** (`risk >= 75`, `SafetyScore <= 25`), automated notifications (`WebSocket`, `In-App`) are triggered immediately with `authority_approval_required = False`.

---

## Native Android App (`Kotlin + Jetpack Compose + Material 3`)

- **Project Location:** `C:\Users\Himanshu\AndroidStudioProjects\Darshak`
- **APK Output:** `app/build/outputs/apk/debug/app-debug.apk` (also exported to `DARSHAK.apk`)
- **Cloud Integration:** Connects directly over HTTPS via **Retrofit + OkHttp (10 MB disk cache, keep-alive connection pool, parallel coroutines)** to `https://darshakapp.netlify.app/.netlify/functions/live-api/`.
- **Mobile Features & Parity:**
  - Full-screen **osmdroid** Satellite (`EsriWorldImagery`) & Street map with tap-anywhere SafetyScore evaluation, spatial simulation decay, `[i]` formula breakdown dialogs, and Earthquake-only tectonic plates.
  - Cloud Email / Phone / Guest login synced to the same `darshak-cloud-profiles` keys as Web.
  - Fused Location GPS (`lastLocation` + high-accuracy `getCurrentLocation` fallback), Disaster Simulator dialog, NDMA/PIB bulletins, Send Feedback (`POST /profile/message`), and Cloud Emergency Vault editor.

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

## Hosting Architecture & Cloud Endpoints

### 1. Netlify Static + Serverless Deployment (`netlify.toml` + `netlify/functions/live-api.js`)
- **Static CDN (`frontend/`):** Serves HTML/CSS/JS over Netlify's edge CDN with clean-URL rewrites (`/map`, `/news`, `/profile`).
- **Serverless Backend (`netlify/functions/live-api.js`, Node 20):** Exposes `/health`, `/weather`, `/risk/*`, `/news`, `/alerts/*`, `/cyclone/*`, `/map/live-data`, `/locations/*`, `/govt/alerts`, `/flood/analysis`, `/landslide/analysis`, `/aqi/analysis`, `/earthquake/analysis`, `/profile`, `/profile/message`, `/profile/messages`, `/auth/*`, and `/api/v1/simulation/*`.
- **Cloud Storage (`@netlify/blobs`):**
  - **`darshak-cloud-profiles`:** Per-user profile & emergency vault persisted under `profile_<userKey>` (`Cache-Control: no-store` on read/write).
  - **`darshak-cloud-feedback`:** Submitted Home & Profile feedbacks persisted under `feedback_<timestamp>_<id>` (`POST /profile/message` -> `GET /profile/messages`).
- **Rate-Limit Shielding:** 5-minute in-memory TTL cache (`CACHE_TTL_MS = 5 * 60 * 1000`) per function instance for Open-Meteo, RSS, USGS, and reverse-geocoding responses.

### 2. Full-Stack FastAPI / Docker Deployment (`Dockerfile`, `docker-compose.yml`)
- **FastAPI + Uvicorn (`backend/app/main.py`):** Runs full Python 3.12 ML pipelines (`ml_engine/risk_engine/aggregator.py`), WebSockets (`/ws/alerts`), and SQLite persistence (`backend/data/pdews_records.db`) + static UI at `/ui`.
- **Docker Compose Stack:** PostGIS 15 (`5432`), FastAPI Backend (`8000`), Health API (`8001`), Prometheus (`9090`), and Grafana (`3001`).

---

## Team Allocation & Integrated Sub-Project Architecture

| Member | Primary Responsibility | Integrated Directory | Key Components & Artifacts |
| :--- | :--- | :--- | :--- |
| **Yash Raj** | Project Lead + System Architecture | Root (`/`) | System architecture, Docker Compose coordination, integration |
| **Himanshu Shukla** | Database, Persistence & Monitoring | `db/`, `monitoring/`, `backend/app/notifications/`, `backend/app/storage/` | PostgreSQL + PostGIS, SQLite + Netlify Blobs cloud persistence (`darshak-cloud-profiles`, `darshak-cloud-feedback`), Prometheus, Grafana, Automated Notification Gateway |
| **Vaibhav Rawat** | Backend & APIs | `backend/`, `netlify/functions/` | FastAPI REST endpoints, WebSockets, live Open-Meteo / GloFAS / USGS / SACHET / PIB / Nominatim ingestion, Netlify serverless mirror |
| **Magai Akash Jagdish** | Data Engineering & GIS | `data_pipeline/` | ETL pipelines, GeoJSON risk zones, India ADM0/ADM1 boundaries, PostGIS spatial queries |
| **Sanskar Dave** | Frontend & Dashboard | `frontend/` | **DARSHAK** frosted-glass UI (`login.html`, `index.html`, `map.html`, `news.html`, `profile.html`), full-screen Satellite map, Seismic Plate layers, Dark Mode, Disaster Simulator, Send Feedback |
| **Mune Harshvardhan Jagdish** | Hazard / Domain ML & Research | `ml_engine/` | Cyclone, Flood, Heatwave, Landslide & Earthquake ML pipelines + 5-hazard SafetyScore aggregator |
| **Tushar Kanaujiya** | Testing & Deployment | `backend/tests/`, `frontend/tests/` | **60 Python Pytest tests + 79 JavaScript Jest tests (139 automated tests total)** + Android APK build |

---

## Repository Structure

```text
.
├── Dockerfile                         # Python 3.12 container running uvicorn backend.app.main:app
├── docker-compose.yml                 # PostGIS 15, Backend (:8000), Health API (:8001), Prometheus (:9090), Grafana (:3001)
├── netlify.toml                       # Netlify publish="frontend", functions="netlify/functions", clean URLs & API rewrites
├── package.json                       # Root dependencies (@netlify/blobs for cloud profile & feedback persistence)
├── README.md                          # Project overview, Web/Android stack, cloud endpoints & quick start
├── read.md                            # Deep technical reference for developers & AI models
│
├── netlify/functions/
│   └── live-api.js                    # Node 20 serverless mirror + Netlify Blobs (profiles & feedback stores)
│
├── backend/
│   ├── requirements.txt               # FastAPI, Uvicorn, Pydantic, SQLAlchemy, psycopg2-binary, websockets, pytest, scikit-learn, joblib
│   └── app/
│       ├── main.py                    # FastAPI REST & WebSocket API, mounts frontend/ at /ui
│       ├── notifications/             # Automated Notification Gateway (zero authority approval)
│       ├── services/                  # Open-Meteo, GloFAS, Google News RSS, GDACS, NDMA SACHET, PIB India, USGS, Nominatim
│       └── storage/                   # SQLite (user_profiles_cloud, support_messages, assessments, simulations, alerts)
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
    ├── css/styles.css                 # Frosted glassmorphism, light/dark themes, full-screen floating map windows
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
- **Feedback Viewer API:** `http://localhost:8080/profile/messages` (or `/.netlify/functions/live-api/profile/messages` on Netlify)

### 5. Build the Native Android APK
```powershell
cd C:\Users\Himanshu\AndroidStudioProjects\Darshak
.\gradlew.bat testDebugUnitTest assembleDebug
```
- Install APK to USB-connected Android device: `adb install -r app\build\outputs\apk\debug\app-debug.apk`
