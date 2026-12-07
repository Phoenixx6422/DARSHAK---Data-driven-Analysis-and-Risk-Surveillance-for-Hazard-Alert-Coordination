# DARSHAK / PDEWS — Complete AI & Developer Context Guide (`read.md`)

> **Purpose of this file:** Give this single document to any developer or AI assistant (including Gemini) to transfer **complete architectural, API, ML, database, frontend, deployment, and testing context** for the **DARSHAK — Data-driven Analysis and Risk Surveillance for Hazard Alert Coordination (Pre-Disaster Management & Early Warning System / PDEWS)** repository.

---

## 1. Project Overview & Non-Negotiable Architectural Rules

- **Project Name:** **DARSHAK** (bold **DARSHAK** brand) / **PDEWS** (Pre-Disaster Management & Early Warning System)
- **GitHub Repository:** `https://github.com/Phoenixx6422/DARSHAK---Data-driven-Analysis-and-Risk-Surveillance-for-Hazard-Alert-Coordination` (branch: `main`)
- **Primary Goals:**
  1. Monitor real-time meteorological, hydrological, coastal, terrain, seismic, and official Indian Government alerts across India.
  2. Predict multi-hazard disaster risks (`0–100`) across **5 ML pipelines** (Cyclone, Flood, Heatwave, Landslide, Earthquake) and derive **`SafetyScore = 100 - combined_risk`**.
  3. Serve an interactive glassmorphic web dashboard (`frontend/`) with **no mock/simulated overlays in live mode** — simulation only runs when explicitly triggered by the user via the Disaster Simulator modal, and can be cleared with **"Go Back to Real-Time Data"**.
  4. Provide **100% parity** across both **FastAPI (`backend/app/main.py`)** and **Netlify Serverless Functions (`netlify/functions/live-api.js`)** so static-plus-serverless Netlify hosting stays completely live.

### Critical Fixed Rule (Zero Authority Approval)
> **The Disaster Management Authority has NO involvement in generating, approving, modifying, or influencing predictions, risk assessments, or alerts.**
> - Whenever combined risk is **High** (`50 <= risk < 75`, `SafetyScore <= 50`) or **Critical** (`risk >= 75`, `SafetyScore <= 25`), automated notifications (`SMS`, `Email`, `In-App`, `WebSocket`) are triggered immediately with `authority_approval_required = False`.

### Strict Data Separation Rule (Live vs. Simulation vs. Historical Study)
- **General Live Map & Dashboard (`Risk Zones`, `Precipitation`, `Cyclone`, `Wind`, `Pressure`):** Strictly uses **current live API telemetry** (`Open-Meteo` current observations/forecasts + `GDACS Live RSS`). Never renders synthetic cyclone tracks or rain clouds unless no-simulation live telemetry genuinely detects a storm/rain, or Simulation Mode is active.
- **Flood & Landslide Tabs (`Flood Risk`, `Landslide`):** Uses **live current hydrological & rainfall feeds** (`Open-Meteo GloFAS Flood API` + `Open-Meteo Weather`) plotted strictly on a **Red–Green Risk Scale**:
  - `0 – 24.9` -> **Safe** (`#16a34a`, Green)
  - `25 – 49.9` -> **Moderate** (`#eab308`, Yellow)
  - `50 – 74.9` -> **High / Sensitive** (`#f97316`, Orange)
  - `75 – 100` -> **Highly Sensitive / Critical** (`#dc2626`, Red)
- **Earthquake Tab (`Earthquake`):** Studies **365-day historical USGS India earthquakes (`M >= 3.5`)**, computes **30-day `M >= 4.5` probabilistic hazard forecasts** by BIS Seismic Zone + clustering, and runs an **honest rolling 30-day retrospective hindcast backtest** (`True Positives`, `False Alarms`, `Missed Events`, `Precision %`, `Recall Hit Rate %`, `Overall Accuracy %`).

---

## 2. Repository Structure

```text
.
├── Dockerfile                         # Root multi-layer Python 3.12 container (uvicorn ${PORT:-8000})
├── .dockerignore                      # Excludes .git, node_modules, __pycache__, local DB/JSON artifacts
├── docker-compose.yml                 # Services: db (PostGIS 15), backend (:8000), health_api (:8001), prometheus (:9090), grafana (:3001)
├── netlify.toml                       # Netlify publish="frontend", functions="netlify/functions", 200 API rewrites -> live-api
├── README.md                          # Team allocation & quick-start guide
├── read.md                            # THIS FILE — complete project context for humans & Gemini models
│
├── netlify/functions/
│   └── live-api.js                    # Zero-dependency Node 20 serverless mirror of all live FastAPI JSON routes
│
├── backend/
│   ├── requirements.txt               # FastAPI, Uvicorn, Pydantic, SQLAlchemy, psycopg2-binary, websockets, pytest, httpx, numpy, pandas, scikit-learn, joblib
│   ├── interactive_cli.py             # Interactive CLI prompt for custom disaster risk evaluation & storage verification
│   ├── app/
│   │   ├── main.py                    # FastAPI app, CORS, REST & WebSocket endpoints, mounts frontend/ at /ui
│   │   ├── notifications/
│   │   │   └── notification_service.py # Automated alert dispatcher (logs to memory & SQLite/JSON via storage_manager)
│   │   ├── services/
│   │   │   └── realtime_data_service.py # Live Open-Meteo, GloFAS Flood, Google News RSS, GDACS RSS, NDMA SACHET, PIB India, USGS ComCat
│   │   └── storage/
│   │       └── storage_manager.py     # SQLite persistence (backend/data/pdews_records.db) + JSON history mirrors
│   └── tests/
│       ├── run_custom_test.py         # Interactive / CLI parameterized scenario test runner saving outputs to DB
│       ├── test_main.py               # Core FastAPI & WebSocket tests
│       ├── test_unit.py               # Service, notification, and safety invariants tests
│       ├── test_aggregator.py         # Multi-hazard Risk Aggregator tests
│       ├── test_ml_pipelines.py       # Cyclone, Flood, Heatwave, Landslide model artifact & inference tests
│       ├── test_realtime_service.py   # Live telemetry parser & layer tests
│       ├── test_simulation.py         # Simulation preset & calculation tests
│       ├── test_dynamic_simulation.py # Custom simulation sensitivity & SQLite persistence tests
│       ├── test_frontend_integration.py # /ui static mount + frontend-contract endpoint tests
│       └── test_hazards_and_govt.py   # Earthquake ML, 5-pipeline aggregator, Red-Green bounds, /govt/alerts, /flood|landslide|earthquake/analysis
│
├── ml_engine/
│   ├── risk_engine/aggregator.py      # Central 5-hazard aggregator: combined = min(100, top1*0.75 + top2*0.25); SafetyScore = 100 - combined
│   ├── hazard_cyclone/                # IBTrACS North Indian Ocean Cyclone ML pipeline
│   ├── hazard_flood/                  # CWC River Basin Hydrology Flood ML pipeline
│   ├── hazard_heatwave/               # IMD Heatwave & Rothfusz Apparent Temperature ML pipeline
│   ├── hazard_landslide/              # Indian Terrain Slope Susceptibility & Rainfall Trigger ML pipeline
│   ├── hazard_earthquake/             # BIS Zone + USGS 30d/180d Clustering ML pipeline (ROC-AUC 0.7908)
│   ├── models/                        # Pre-trained .joblib artifacts for all 5 pipelines
│   └── data/                          # IBTrACS CSV, flood CSV, active_storms.json, active_gauges.json
│
├── db/
│   ├── migrations/01_core_schema.sql  # PostgreSQL risk_assessments & user_profiles
│   ├── migrations/02_postgis_and_alerts.sql # PostGIS risk_zones, disaster_alerts, automated_notification_logs
│   └── seed/01_seed_data.sql          # Initial SQL seed rows
│
├── data_pipeline/
│   └── sample_zones.geojson           # Spatial polygon GeoJSON zones
│
├── monitoring/
│   ├── prometheus/prometheus.yml      # Prometheus scrape config
│   └── grafana/datasources/prometheus.yml # Grafana datasource provisioning
│
└── frontend/
    ├── package.json                   # Jest 30.5.2 + jest-environment-jsdom
    ├── login.html                     # Google Sign-In (GIS), Name/Phone registration, Guest session
    ├── index.html                     # Main dashboard (Hero Alert, Location Evaluator, Simulator Modal, SafetyScore, Weather, 5s Intro Mini Map, Recent News, Govt Bulletins)
    ├── map.html                       # Interactive full risk map + layer switcher + Flood/Landslide/Earthquake analysis panels
    ├── news.html                      # Filterable regional disaster news
    ├── profile.html                   # Editable contact/emergency profile, India geocoded location preview, family dialog, alert preferences
    ├── css/styles.css                 # Frosted glassmorphism UI, ambient gradients, vertical sidebar, 5s intro animation, Red-Green cards
    ├── data/
    │   ├── india-adm0.geojson         # Official India outer boundary GeoJSON (used locally on both Mini Map & Full Map)
    │   ├── india-adm1.geojson         # Official India States/UT boundaries GeoJSON (includes J&K / Ladakh lines)
    │   └── mock/*.json                # Offline / file:// fallback fixtures (must stay synced with mockFallback in api.js)
    ├── js/
    │   ├── api.js                     # Unified API client + auto mode detection (USE_MOCK / BASE_URL)
    │   ├── layout.js                  # Sticky frosted topbar, live status pill, notifications, search, vertical left sidebar (8 options)
    │   ├── login.js                   # Google OAuth GIS handler + registration/guest flows
    │   ├── home.js                    # Dashboard hydration, 5s Full-India-to-Minimap intro animation, Location Evaluator, Simulator Studio, Govt Bulletins tabs
    │   ├── map.js                     # Leaflet map engine, India ADM0/ADM1 overlays, live radar layers, Flood/Landslide Red-Green layers, Earthquake catalog & audit UI
    │   ├── cyclone.js & cyclone-layer.js # Canvas cyclone vortex renderer & Leaflet cyclone track/surge helpers
    │   ├── news.js                    # News filter & rendering
    │   ├── profile.js                 # Profile CRUD, family dialog, Leaflet preview map
    │   └── utils.js                   # XSS-safe escapeHtml, validators, riskClass, scoreBarWidth, findKnownPlace
    └── tests/
        ├── utils.test.js              # 49 unit tests
        ├── cyclone-layer.test.js      # 4 unit tests
        ├── api-file-protocol.test.js  # 4 file:// zero-drift fallback tests
        └── api.test.js                # 22 mock-HTTP API tests
```

---

## 3. ML Engine (`ml_engine/`)

Central entry point: [`ml_engine/risk_engine/aggregator.py`](ml_engine/risk_engine/aggregator.py) -> `assess_location_risk(location, observation_time=None, ...)` & `get_system_status()`.

### Active Pipelines (5 Total)
1. **`hazard_cyclone`** (`models/cyclone_risk_model.joblib`): Evaluates North Indian Ocean track proximity & storm intensity (`ibtracs.NI.list.v04r01.csv`, `active_storms.json`).
2. **`hazard_flood`** (`models/flood_risk_model.joblib`): Evaluates rainfall, river gauge above danger mark, drainage & settlement vulnerability (`flood_risk_dataset_india.csv`, `active_gauges.json`).
3. **`hazard_heatwave`** (`models/heatwave_risk_model.joblib`): Evaluates temperature extremes, humidity, and Rothfusz Heat Index across Indian seasons.
4. **`hazard_landslide`** (`models/landslide_risk_model.joblib`): Evaluates 24h precipitation, humidity, Indian regional terrain susceptibility (Himalayas, NE Hills, Western Ghats vs. Plains), slope angle, and elevation.
5. **`hazard_earthquake`** (`models/earthquake_risk_model.joblib`): Trained on **2,444 real USGS India-region earthquakes (`M >= 3.5`, 2023–present)** across rolling 30d -> next-30d windows (`logistic_regression`, ROC-AUC `0.7908`) using BIS IS-1893 Seismic Zones (II–V), 30d/180d event counts, max magnitudes, and Gutenberg-Richter seismic energy proxy.

### Aggregation Formula
```python
ranked = sorted(scores.values(), reverse=True)
combined_risk = min(100.0, ranked[0] * 0.75 + ranked[1] * 0.25)
safety_score = max(0.0, min(100.0, 100.0 - combined_risk))
```
- **Risk Levels:** `< 25` Low, `< 50` Moderate, `< 75` High, `>= 75` Critical.
- **Automated Notification Trigger:** `combined_risk >= 50.0` (High or Critical), `authority_approval_required = False`.

---

## 4. Backend APIs & Live External Data Feeds

Both **`backend/app/main.py`** (FastAPI) and **`netlify/functions/live-api.js`** (Node 20 Serverless) implement identical JSON responses with 5-minute in-memory TTL caches and resilient fallbacks.

### External Public Live Sources Used
1. **Open-Meteo Weather Forecast API** (`https://api.open-meteo.com/v1/forecast`): Live temperature, WMO weather condition, current + 24h precipitation, wind speed/gusts/direction, surface pressure, relative humidity (single & batched multi-zone queries).
2. **Open-Meteo GloFAS River Flood API** (`https://flood-api.open-meteo.com/v1/flood`): Live daily `river_discharge` (`m³/s`) across 14 major Indian river basins & urban hubs.
3. **NDMA SACHET (Government of India)** (`https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails`): Live Common Alerting Protocol (CAP) state SDMA / NDMA warnings across India.
4. **PIB India (Government of India)** (`https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3`): Live official Press Information Bureau RSS releases.
5. **USGS ComCat Earthquake Catalog** (`https://earthquake.usgs.gov/fdsnws/event/1/query`): Real historical (365-day) & recent (30-day) earthquakes (`M >= 3.5`) in the India seismic bounding box (`6°N–38°N, 68°E–98°E`).
6. **GDACS Live RSS** (`https://www.gdacs.org/xml/rss.xml`): Checks for active Tropical Cyclones (`TC`) in the North Indian Ocean (`4°N–30°N, 50°E–100°E`).
7. **Google News India RSS** (`https://news.google.com/rss/search?q=when:24h+IMD+cyclone+OR+flood+OR+weather+warning+India&hl=en-IN&gl=IN&ceid=IN:en`): Live 24h disaster headlines, dynamically deriving `/alerts/active`.
8. **Nominatim OpenStreetMap Geocoder** (`https://nominatim.openstreetmap.org/search?countrycodes=in`): India-restricted city/district search.

### Complete API Route Map
| Route | Method | Description |
| :--- | :--- | :--- |
| `/` | `GET` | Service metadata (`FastAPI` only) |
| `/health` | `GET` | Health probe (`200 OK`) |
| `/ui/*` | Static | Mounts `frontend/` via FastAPI `StaticFiles` |
| `/docs` | `GET` | Interactive Swagger UI |
| `/weather?lat=&lng=` | `GET` | Live meteorological conditions |
| `/risk/score?lat=&lng=` | `GET` | Live SafetyScore + weather breakdown for coordinates |
| `/risk/zones?type=` | `GET` | Batched live telemetry across 8 monitored Indian zones |
| `/alerts/active` | `GET` | Top live weather/disaster banner derived from live news |
| `/news` | `GET` | Live India disaster news items |
| `/cyclone/track` | `GET` | Live GDACS North Indian Ocean cyclone check (`active: false` when clear) |
| `/map/live-data?layer=&lat=&lng=` | `GET` | Telemetry card data per map layer (`Risk Zones`, `Rainfall`, `Flood`, `Landslide`, `Earthquake`, `Cyclone`, `Wind`, `Pressure`) |
| `/govt/alerts` | `GET` | Official Government of India advisories (NDMA SACHET + PIB India) |
| `/flood/analysis` | `GET` | 14 Indian river basins with GloFAS discharge, 24h rain & Red–Green score |
| `/landslide/analysis` | `GET` | 14 Indian terrain zones with slope, rain, humidity & Red–Green score |
| `/earthquake/analysis` | `GET` | USGS 365d seismic study, 30d `M>=4.5` probabilities, & rolling 30d hindcast accuracy audit |
| `/locations/search?q=` | `GET` | India-only city/town search |
| `/auth/session`, `/auth/google`, `/auth/guest` | `POST` | Session & Google OAuth profile sync |
| `/profile` (`GET`, `PUT`), `/profile/message` (`POST`) | `GET/PUT/POST` | Profile persistence (SQLite on FastAPI; session-backed + memory on Netlify) |
| `/api/v1/simulation/presets` | `GET` | Preconfigured disaster scenarios |
| `/api/v1/simulation/simulate` | `POST` | Runs 4-hazard ML simulation & dispatches automated notifications + saves to SQLite |
| `/api/v1/risk/evaluate` | `POST` | Programmatic risk evaluation endpoint + DB logging |
| `/api/v1/ml/status`, `/api/v1/ml/assess` | `GET/POST` | ML Engine status & direct 5-pipeline inference |
| `/api/v1/storage/status`, `/api/v1/storage/records` | `GET` | SQLite/JSON storage audit logs (`FastAPI`) |
| `/api/v1/notifications/logs` | `GET` | Automated notification dispatch history (`FastAPI`) |
| `/ws/alerts` | `WS` | Real-time WebSocket broadcast channel (`FastAPI`) |

---

## 5. Frontend Architecture & UI Design Details (`frontend/`)

### Environment Auto-Detection (`frontend/js/api.js`)
`USE_MOCK` determines whether to call real backend routes or `data/mock/*.json` / `mockFallback`:
1. If `window.DARSHAK_API_BASE_URL` / `AEGIS_API_BASE_URL` is set -> `USE_MOCK = false`.
2. If `window.location.protocol === "file:"` -> `USE_MOCK = true` (zero-fetch offline fallback; required by `api-file-protocol.test.js`).
3. If `window.location.pathname.startsWith("/ui")` -> `USE_MOCK = false` (`BASE_URL = window.location.origin` -> hits FastAPI).
4. If `window.location.hostname` is non-empty and **not** `"localhost"` / `"127.0.0.1"` (e.g. `*.netlify.app`) -> `USE_MOCK = false` (`BASE_URL = window.location.origin` -> hits `netlify/functions/live-api.js` via `netlify.toml` redirects).
5. Otherwise (e.g., Jest `http://localhost/` or VS Code Live Server on `127.0.0.1`) -> `USE_MOCK = true`.

### Navigation & Layout (`frontend/js/layout.js` & `frontend/css/styles.css`)
- **Frosted Glassmorphism Aesthetic:** Soft multi-radial sky/teal ambient background + `backdrop-filter: blur(18px) saturate(165%)` glass cards, topbar, sidebar, popovers, and legends.
- **Vertical Left Sidebar (`#app-sidebar`) — All 8 Options:**
  1. **Home** (`index.html`)
  2. **View Map** (`map.html` — General Live Map)
  3. **Precipitation** (`map.html?layer=Rainfall`)
  4. **Flood Risk** (`map.html?layer=Flood`)
  5. **Landslide** (`map.html?layer=Landslide`)
  6. **Earthquake** (`map.html?layer=Earthquake`)
  7. **News** (`news.html`)
  8. **Profile** (`profile.html`)
- **Note on `map.html`:** Uses `sidebar-map` (`88px` narrow vertical rail on desktop with `overflow-y: auto`) + top horizontal layer switcher (`#map-horizontal-layers`) + `"Layers"` dropdown menu.

### Home Page (`frontend/index.html` & `frontend/js/home.js`)
- **5-Second Full-India-Map -> Mini-Map Intro Animation (`initializeHeroMapIntro`):**
  - On load (`t = 0s`), `#mini-map-stage` temporarily reparents directly onto `document.body` (`position: fixed`, full-viewport below topbar) so card `backdrop-filter` rules do not trap `position: fixed`.
  - Shows full India (`india-adm0.geojson` / `india-adm1.geojson`) with `#intro-hud` and `"Skip Intro ->"` button (`right: 58px` clear of Leaflet zoom buttons).
  - At `t = 2.0s`, smoothly morphs into `#mini-map-slot` bounds (`cubic-bezier(0.22, 1, 0.36, 1)`).
  - At `t = 3.9s`, fades `#intro-hud` out; at `t = 5.0s`, re-attaches `#mini-map-stage` back inside `#mini-map-slot`, sets `hud.hidden = true` + `display: none` (forced via `.intro-map-hud[hidden], body:not(.intro-map-active) .intro-map-hud { display: none !important; }`), removes blur overlay, and calls `mapApi.invalidateAndFit(true)`.
- **Hero Alert Banner (`#alert-section`):** Dynamically points `#hero-view-map-btn` (`View on Map`) to the active alert's hazard layer (`map.html?layer=...`).
- **Live Location Evaluator & Disaster Simulator Modal:** Evaluates any Indian city, GPS location, or lat/lng live, or simulates custom scenarios (`sessionStorage` state + `"Go Back to Real-Time Data"` reset button).
- **Government Bulletins Card (Below Recent News):** `initializeGovtFeed()` toggles between live **NDMA SACHET (`sachet.ndma.gov.in`)** alerts and **PIB India (`pib.gov.in`)** releases.

---

## 6. How to Run & Test Locally

### Install Dependencies
```bash
pip install -r backend/requirements.txt
cd frontend && npm install && cd ..
```

### Run Full Automated Test Suites
```bash
# Backend Pytest (60 tests across 10 test files)
cd backend
python -m pytest -q

# Frontend Jest (79 tests across 4 suites — on Windows PowerShell use npm.cmd)
cd ../frontend
npm test
```

### Run Integrated Server Locally (FastAPI + UI + ML + SQLite)
```bash
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8080
```
- UI Login: `http://127.0.0.1:8080/ui/login.html`
- UI Home: `http://127.0.0.1:8080/ui/index.html`
- API Docs: `http://127.0.0.1:8080/docs`

### Custom Parameterized Test / CLI
```bash
python backend/tests/run_custom_test.py --location "Raichur" --lat 16.216 --lon 77.3566 --rainfall 180 --wind 65
python backend/interactive_cli.py
```

### Docker / Compose Deployment
```bash
docker compose up --build
```
- Uses root [`Dockerfile`](Dockerfile) (`WORKDIR /repo/backend`, runs `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`).

---

## 7. Critical Implementation Caveats for Any AI Editing This Repo

1. **Always preserve Jest `USE_MOCK` invariants:** `frontend/tests/api.test.js` runs under `http://localhost/` and expects `USE_MOCK === true` + exact error string `"We couldn't load the demo data..."`. `frontend/tests/api-file-protocol.test.js` runs under `file:///` and checks zero drift between `mockFallback` in `api.js` and `frontend/data/mock/*.json`. Never break `localhost` or `file://` mock detection in `api.js`, and keep `mockFallback` synchronized with `frontend/data/mock/*.json` if mock shapes change.
2. **Backend & Netlify Parity:** Whenever adding or modifying a `/weather`, `/risk/*`, `/govt/*`, `/flood/*`, `/landslide/*`, `/earthquake/*`, `/map/*`, `/news`, `/alerts/*`, `/cyclone/*`, `/profile`, or `/auth/*` route, update **both** [`backend/app/main.py`](backend/app/main.py) / [`realtime_data_service.py`](backend/app/services/realtime_data_service.py) **and** [`netlify/functions/live-api.js`](netlify/functions/live-api.js) (plus [`netlify.toml`](netlify.toml) redirects if introducing a new path prefix).
3. **Never place `position: fixed` inside a `backdrop-filter` / `transform` ancestor:** CSS creates a fixed containing block on any ancestor with `backdrop-filter` or `transform`. That is why `#mini-map-stage` explicitly reparents to `document.body` during the 5-second intro animation and returns to `#mini-map-slot` at `t = 5s`.
4. **Windows Tooling Notes:** On Windows PowerShell, `npm.ps1` / `pytest.exe` may be blocked by execution/application policy; prefer `npm.cmd test` and `python -m pytest`. Existing files may use CRLF line endings.
5. **SQLite Artifacts:** Local runtime generates `backend/data/pdews_records.db` and `backend/data/*.json` (ignored by `.gitignore` and `.dockerignore` — never commit runtime DB files).
