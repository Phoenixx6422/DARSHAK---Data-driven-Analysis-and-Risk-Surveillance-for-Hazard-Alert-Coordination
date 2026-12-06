from pathlib import Path
import sys
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
ML_DIR = REPO_ROOT / "ml_engine"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from app.main import app
from app.services.realtime_data_service import realtime_service
from hazard_earthquake import assess_risk as assess_earthquake_risk
from risk_engine.aggregator import assess_location_risk, get_system_status

client = TestClient(app)


def test_earthquake_ml_pipeline_zones():
    high_zone = assess_earthquake_risk({
        "lat": 30.4,
        "lon": 79.3,
        "events_30d": 4,
        "max_mag_30d": 4.8,
        "events_180d": 18,
        "max_mag_180d": 5.2,
    })
    safe_zone = assess_earthquake_risk({
        "lat": 16.216,
        "lon": 77.3566,
        "events_30d": 0,
        "max_mag_30d": 0.0,
        "events_180d": 0,
        "max_mag_180d": 0.0,
    })
    assert high_zone["hazard_type"] == "earthquake"
    assert high_zone["risk_score"] > safe_zone["risk_score"]
    assert safe_zone["risk_score"] < 20.0


def test_aggregator_includes_five_pipelines():
    status = get_system_status()
    assert "hazard_earthquake" in status["active_pipelines"]
    assert len(status["active_pipelines"]) == 5

    res = assess_location_risk({"lat": 26.8, "lon": 93.2, "name": "Assam"}, weather_obs={"temperature_c": 29, "rainfall_24h_mm": 12}, seismic_obs={"bis_seismic_zone": 5, "events_30d": 3, "max_mag_30d": 4.6, "events_180d": 15, "max_mag_180d": 5.0})
    assert "earthquake" in res["hazard_assessments"]
    assert 0.0 <= res["safety_score"] <= 100.0


def test_red_green_color_scale():
    assert realtime_service._risk_color_red_green(10.0) == ("Safe", "#16a34a")
    assert realtime_service._risk_color_red_green(35.0) == ("Moderate", "#eab308")
    assert realtime_service._risk_color_red_green(62.0) == ("High", "#f97316")
    assert realtime_service._risk_color_red_green(85.0) == ("Highly Sensitive", "#dc2626")


def test_new_fastapi_endpoints():
    r_govt = client.get("/govt/alerts")
    assert r_govt.status_code == 200
    g_body = r_govt.json()
    assert "sachet_alerts" in g_body and "pib_releases" in g_body

    r_flood = client.get("/flood/analysis")
    assert r_flood.status_code == 200
    f_body = r_flood.json()
    assert len(f_body["zones"]) >= 10
    assert all(z["color"] in ("#16a34a", "#eab308", "#f97316", "#dc2626") for z in f_body["zones"])

    r_slide = client.get("/landslide/analysis")
    assert r_slide.status_code == 200
    s_body = r_slide.json()
    assert len(s_body["zones"]) >= 10

    r_eq = client.get("/earthquake/analysis")
    assert r_eq.status_code == 200
    e_body = r_eq.json()
    assert "backtest" in e_body and "regions" in e_body
    assert e_body["backtest"]["windows_evaluated"] > 0
