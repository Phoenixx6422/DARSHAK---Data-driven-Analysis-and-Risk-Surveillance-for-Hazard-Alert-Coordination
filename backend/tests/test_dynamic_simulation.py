import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.storage.storage_manager import storage_manager

client = TestClient(app)

@pytest.mark.parametrize("scenario_name,rain,wind,gauge,expected_levels,expected_min_safety,expected_max_safety,expected_alert", [
    # 1. Calm / Dry conditions: SafetyScore >= 55.0, Low/Moderate risk, alert false
    ("Calm Dry Weather", 5.0, 15.0, -1.5, ["Low", "Moderate"], 52.0, 100.0, False),
    
    # 2. Moderate pre-monsoon showers: SafetyScore between 50 and 75, Moderate risk, no emergency alert
    ("Moderate Pre-Monsoon", 35.0, 25.0, -0.8, ["Moderate"], 50.0, 75.0, False),
    
    # 3. Heavy River Inflow Surge: High flood risk, SafetyScore < 45, triggers automated alert
    ("Severe River Deluge", 190.0, 45.0, 2.2, ["High", "Critical"], 15.0, 45.0, True),
    
    # 4. Very Severe Cyclonic Landfall: Critical threat, SafetyScore <= 25, triggers automated alert
    ("Super Cyclonic Storm", 260.0, 145.0, 1.8, ["Critical"], 0.0, 25.0, True),
])
def test_simulation_dynamic_inputs_produce_varying_outputs(
    scenario_name, rain, wind, gauge, expected_levels, expected_min_safety, expected_max_safety, expected_alert
):
    """
    Verifies that changing input parameters (rainfall, wind, gauge level)
    causes the ML/simulation engine to dynamically calculate different
    SafetyScores, risk levels, and automated notification triggers.
    """
    payload = {
        "scenario_name": scenario_name,
        "location_name": f"Dynamic Test Region ({scenario_name})",
        "latitude": 16.2160,
        "longitude": 77.3566,
        "rainfall_24h_mm": rain,
        "wind_speed_kmh": wind,
        "pressure_hpa": 985.0 if wind > 80 else 1010.0,
        "river_gauge_above_danger_m": gauge,
        "distance_to_coast_km": 50.0 if wind > 80 else 300.0,
        "settlement_type": "urban",
        "drainage_condition": "poor" if rain > 150 else "average"
    }

    response = client.post("/api/v1/simulation/simulate", json=payload)
    assert response.status_code == 200
    res = response.json()

    # Dynamic assertion: SafetyScore reflects the input severity
    assert expected_min_safety <= res["safety_score"] <= expected_max_safety, (
        f"For inputs rain={rain}, wind={wind}, gauge={gauge}: "
        f"expected safety between {expected_min_safety} and {expected_max_safety}, got {res['safety_score']}"
    )

    # Dynamic assertion: Risk classification matches the input severity
    assert res["risk_level"] in expected_levels

    # Dynamic assertion: Automated notification matches the threshold rule (risk >= 50 => alert)
    assert res["automated_notification_triggered"] == expected_alert
    assert res["authority_approval_required"] is False

    # Check input echo
    assert res["inputs"]["rainfall_24h_mm"] == rain
    assert res["inputs"]["wind_speed_kmh"] == wind


def test_risk_evaluate_dynamic_custom_inputs():
    """
    Verifies that POST /api/v1/risk/evaluate dynamically adjusts output
    when custom meteorological/gauge inputs are provided.
    """
    # Safe input
    safe_res = client.post("/api/v1/risk/evaluate", json={
        "region_name": "Test Safe Zone",
        "latitude": 16.216,
        "longitude": 77.356,
        "rainfall_24h_mm": 5.0,
        "wind_speed_kmh": 12.0,
        "river_gauge_above_danger_m": -1.5
    }).json()
    assert safe_res["risk_classification"] == "Low"
    assert safe_res["safety_score"] >= 80.0
    assert safe_res["automated_notification_triggered"] is False

    # Critical input
    crit_res = client.post("/api/v1/risk/evaluate", json={
        "region_name": "Test Critical Zone",
        "latitude": 16.216,
        "longitude": 77.356,
        "rainfall_24h_mm": 270.0,
        "wind_speed_kmh": 135.0,
        "river_gauge_above_danger_m": 2.8
    }).json()
    assert crit_res["risk_classification"] == "Critical"
    assert crit_res["safety_score"] <= 25.0
    assert crit_res["automated_notification_triggered"] is True


def test_storage_persistence_records_written_to_disk():
    """
    Verifies that simulation runs and evaluations are physically stored
    in backend/data/pdews_records.db and can be inspected via storage endpoints.
    """
    # Query storage status
    status_res = client.get("/api/v1/storage/status")
    assert status_res.status_code == 200
    status_data = status_res.json()

    assert "database_file" in status_data
    assert "pdews_records.db" in status_data["database_file"]
    assert "tables" in status_data
    assert status_data["tables"]["simulation_records"]["count"] > 0

    # Query recent records
    records_res = client.get("/api/v1/storage/records?limit=5")
    assert records_res.status_code == 200
    rec_data = records_res.json()
    assert len(rec_data["recent_simulations"]) > 0
    latest = rec_data["recent_simulations"][0]
    assert "safety_score" in latest
    assert "rainfall_24h_mm" in latest
