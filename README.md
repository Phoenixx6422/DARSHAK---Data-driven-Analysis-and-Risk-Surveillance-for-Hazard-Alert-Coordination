# DARSHAC · Pre-Disaster Management & Early Warning System (PDEWS)
**Integrated Academic Software Engineering Project — Complete Team Collaboration Hub**

---

### Team Allocation & Integrated Sub-Project Architecture

| Member | Primary Responsibility | Integrated Directory | Key Components & Artifacts |
| :--- | :--- | :--- | :--- |
| **Yash Raj** | Project Lead + System Architecture | Root (`/`) | System architecture, Docker compose coordination, integration |
| **Himanshu Shukla** | Database & Monitoring | `db/`, `monitoring/`, `backend/app/notifications/`, `backend/app/storage/` | PostgreSQL + PostGIS, SQLite persistence, Prometheus, Grafana, Automated Notification Gateway |
| **Vaibhav Rawat** | Backend & APIs | `backend/` | FastAPI REST endpoints, WebSockets, live Open-Meteo / Google News / GDACS ingestion, `/ui` static mount |
| **Magai Akash Jagdish** | Data Engineering & GIS | `data_pipeline/` | ETL pipelines, GeoJSON risk zones, India ADM0/ADM1 boundaries, PostGIS spatial queries |
| **Sanskar Dave** | Frontend & Dashboard | `frontend/` | Darshac dashboard (`login.html`, `index.html`, `map.html`, `news.html`, `profile.html`), Disaster Simulator & live map layers |
| **Mune Harshvardhan Jagdish** | Hazard/Domain & Research | `ml_engine/` | Cyclone, Flood, Heatwave & Landslide ML pipelines + multi-hazard SafetyScore aggregator |
| **Tushar Kanaujiya** | Testing & Deployment | `backend/tests/`, `frontend/tests/` | 56 Python Pytest tests + 79 JavaScript Jest tests (135 automated tests total) |

---

### Critical Architectural Rule (Fixed)
> **The Disaster Management Authority has NO involvement in generating, approving, modifying, or influencing predictions, risk assessments, or alerts.**
> If risk is **High** or **Critical**, emergency warnings are dispatched **automatically** without any manual or authority approval.

---

### Folder Hierarchy

```text
.
├── docker-compose.yml              # PostGIS, Prometheus, Grafana, Integrated Backend + UI
├── README.md                       # Master Architecture & Integration Guide
│
├── db/                             # Database & Persistence
│   ├── migrations/                 # Core tables + PostGIS spatial tables
│   └── seed/                       # Sample data & SQL seeds
│
├── monitoring/                     # Observability Stack
│   ├── prometheus/                 # Scrape targets
│   └── grafana/datasources/        # Auto-provisioned Prometheus datasource
│
├── backend/                        # Core API, Live Services, Persistence & WebSockets
│   ├── app/
│   │   ├── notifications/          # Automated Notification Gateway
│   │   ├── services/               # Live Open-Meteo, Google News RSS & GDACS ingestion
│   │   ├── storage/                # SQLite + JSON audit persistence manager
│   │   └── main.py                 # REST endpoints, Auth, Simulation, WebSockets & /ui mount
│   └── tests/                      # 56 Pytest Unit & Integration Tests
│
├── data_pipeline/                  # GIS & ETL
│   ├── sample_zones.geojson        # Regional boundary layers & shapefiles
│   └── README.md
│
├── ml_engine/                      # AI/ML Hazard Pipelines
│   ├── hazard_cyclone/             # IBTrACS North Indian Ocean Cyclone Model
│   ├── hazard_flood/               # CWC River Basin Hydrology Model
│   ├── hazard_heatwave/            # IMD Heatwave & Rothfusz Apparent Temperature Model
│   ├── hazard_landslide/           # Indian Terrain Slope Instability & Landslide Model
│   ├── risk_engine/                # 4-Hazard SafetyScore Aggregator
│   ├── data/                       # Active storm & river gauge datasets
│   └── models/                     # Trained .joblib model artifacts
│
└── frontend/                       # Darshac Web Dashboard
    ├── css/styles.css              # Responsive dashboard & login styles
    ├── data/                       # Official India ADM0/ADM1 GeoJSON + mock fallbacks
    ├── js/                         # api.js, utils.js, layout.js, login.js, home.js, map.js, cyclone.js, news.js, profile.js
    ├── login.html, index.html, map.html, news.html, profile.html
    └── tests/                      # 79 Jest Unit Tests
```

---

### How to Run and Test After Cloning

#### 1. Install Dependencies
```bash
pip install -r backend/requirements.txt
cd frontend && npm install && cd ..
```

#### 2. Run All Backend Unit Tests (56 Pytest Tests)
```bash
cd backend
python -m pytest tests -v
```

#### 3. Run All Frontend Unit Tests (79 Jest Tests)
```bash
cd frontend
npm test
```

#### 4. Run the Full Integrated Server
```bash
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8080
```
* **Interactive Darshac UI:** `http://localhost:8080/ui/login.html` (or `http://localhost:8080/ui/index.html`)
* **Interactive Swagger API Docs:** `http://localhost:8080/docs`
* **Real-time WebSockets:** `ws://localhost:8080/ws/alerts`
* **ML Pipeline Status:** `http://localhost:8080/api/v1/ml/status`
* **Storage Audit Status:** `http://localhost:8080/api/v1/storage/status`

#### 5. Run via Docker Compose (With PostGIS & Grafana)
```bash
docker compose up --build
```
* Integrated Backend & UI on port `8000` (`/ui`)
* PostGIS Database on port `5432`
* Prometheus on port `9090`
* Grafana on port `3001` (`admin` / `admin`)
