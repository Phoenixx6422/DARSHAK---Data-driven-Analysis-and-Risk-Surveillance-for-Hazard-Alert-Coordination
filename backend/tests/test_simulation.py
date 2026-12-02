from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_simulation_presets():
    response = client.get("/api/v1/simulation/presets")
    assert response.status_code == 200
    data = response.json()
    assert "presets" in data
    assert len(data["presets"]) >= 4
    preset_ids = [p["id"] for p in data["presets"]]
    assert "cyclone_akvan" in preset_ids
    assert "krishna_flood" in preset_ids

def test_simulation_run_critical_flood():
    payload = {
        "scenario_name": "Extreme Krishna Monsoon Surge",
        "location_name": "Raichur Basin",
        "latitude": 16.2160,
        "longitude": 77.3566,
        "hazard_focus": "flood",
        "rainfall_24h_mm": 280.0,
        "wind_speed_kmh": 40.0,
        "pressure_hpa": 995.0,
        "river_gauge_above_danger_m": 3.2,
        "distance_to_coast_km": 350.0,
        "settlement_type": "river_basin",
        "drainage_condition": "poor"
    }
    response = client.post("/api/v1/simulation/simulate", json=payload)
    assert response.status_code == 200
    res = response.json()
    assert "safety_score" in res
    assert "risk_level" in res
    assert res["risk_level"] in ["High", "Critical"]
    assert res["safety_score"] < 50.0
    assert res["automated_notification_triggered"] is True
    assert res["authority_approval_required"] is False
    assert len(res["action_items"]) > 0

def test_simulation_run_calm_baseline():
    payload = {
        "scenario_name": "Calm Baseline",
        "location_name": "Safe Zone",
        "latitude": 16.2160,
        "longitude": 77.3566,
        "hazard_focus": "compound",
        "rainfall_24h_mm": 2.0,
        "wind_speed_kmh": 10.0,
        "pressure_hpa": 1014.0,
        "river_gauge_above_danger_m": -2.0,
        "distance_to_coast_km": 300.0,
        "settlement_type": "urban",
        "drainage_condition": "good"
    }
    response = client.post("/api/v1/simulation/simulate", json=payload)
    assert response.status_code == 200
    res = response.json()
    assert res["risk_level"] in ["Low", "Moderate"]
    assert res["safety_score"] >= 50.0
    assert res["automated_notification_triggered"] is False
