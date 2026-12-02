"""
PDEWS Dynamic Custom Input Unit Test Runner
Enables users/examiners to supply custom meteorological, hydrological, and geographic
parameters, executes automated unit testing assertions, displays the dynamic outputs,
and pinpoints the exact physical database and file paths where the data is stored.
"""

import sys
import argparse
from pathlib import Path
from fastapi.testclient import TestClient

# Ensure backend root is on sys.path
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from app.main import app
from app.storage.storage_manager import storage_manager

client = TestClient(app)

def run_test_with_inputs(
    location: str,
    lat: float,
    lon: float,
    rainfall_mm: float,
    wind_kmh: float,
    pressure_hpa: float,
    gauge_m: float,
    settlement: str = "urban",
    drainage: str = "average"
):
    print("\n" + "="*65)
    print("      PDEWS DYNAMIC UNIT TEST: CUSTOM INPUT EVALUATION      ")
    print("="*65)
    print("INPUTS SUPPLIED TO TEST RUNNER:")
    print(f" - Target Location:        {location} ({lat:.4f}, {lon:.4f})")
    print(f" - 24-hr Rainfall:         {rainfall_mm} mm")
    print(f" - Peak Wind Speed:        {wind_kmh} km/h")
    print(f" - Atmospheric Pressure:   {pressure_hpa} hPa")
    print(f" - River Gauge vs Danger:  {gauge_m:+.2f} meters")
    print(f" - Settlement & Drainage:  {settlement} / {drainage}")
    print("-"*65)

    payload = {
        "scenario_name": f"Custom Test ({location})",
        "location_name": location,
        "latitude": lat,
        "longitude": lon,
        "rainfall_24h_mm": rainfall_mm,
        "wind_speed_kmh": wind_kmh,
        "pressure_hpa": pressure_hpa,
        "river_gauge_above_danger_m": gauge_m,
        "distance_to_coast_km": 150.0,
        "settlement_type": settlement,
        "drainage_condition": drainage
    }

    # 1. Execute against simulation endpoint
    response = client.post("/api/v1/simulation/simulate", json=payload)
    if response.status_code != 200:
        print(f"[TEST FAILED] HTTP Status: {response.status_code}")
        print(response.text)
        return False

    res = response.json()

    # 2. Extract dynamic outputs
    safety = res["safety_score"]
    risk_level = res["risk_level"]
    risk_score = res["combined_risk_score"]
    dominant = res["dominant_hazard"]
    alert_triggered = res["automated_notification_triggered"]
    advisory = res["advisory"]
    urgency = res["evacuation_urgency"]

    print("DYNAMIC OUTPUTS CALCULATED BY SYSTEM:")
    print(f" + Calculated SafetyScore:    {safety} / 100")
    print(f" + Combined Risk Index:       {risk_score} (Level: {risk_level.upper()})")
    print(f" + Dominant Threat:           {dominant.upper()} (Cyclone: {res['hazard_scores']['cyclone_risk']}%, Flood: {res['hazard_scores']['flood_risk']}%)")
    print(f" + Evacuation Urgency:        {urgency}")
    print(f" + Automated Warning Alert:   {'TRIGGERED / DISPATCHED' if alert_triggered else 'STANDBY / NOT TRIGGERED'}")
    print(f" + Zero Authority Approval:   {not res['authority_approval_required']} (Autonomous Rule Enforced)")
    print(f" + Generated Advisory:        {advisory}")
    print("-"*65)

    # 3. Unit Test Assertions
    assertions_passed = True
    print("UNIT TEST ASSERTION CHECKS:")

    # Check 1: Invariant SafetyScore + CombinedRisk = 100
    invariant_check = abs((safety + risk_score) - 100.0) < 0.5
    print(f" [Assertion 1] SafetyScore + CombinedRisk == 100: {'PASSED' if invariant_check else 'FAILED'}")
    if not invariant_check: assertions_passed = False

    # Check 2: Threshold logic (risk >= 50 must trigger automated alert)
    expected_alert = risk_level in ["High", "Critical"]
    alert_check = (alert_triggered == expected_alert)
    print(f" [Assertion 2] Automated Alert Triggered on High/Critical: {'PASSED' if alert_check else 'FAILED'}")
    if not alert_check: assertions_passed = False

    # Check 3: Zero Authority Approval
    authority_check = (res["authority_approval_required"] is False)
    print(f" [Assertion 3] Zero Authority Intervention Invariant: {'PASSED' if authority_check else 'FAILED'}")
    if not authority_check: assertions_passed = False

    print("-"*65)
    overall_status = "ALL UNIT TEST ASSERTIONS PASSED" if assertions_passed else "SOME ASSERTIONS FAILED"
    print(f"TEST RESULT: [{overall_status}]")
    print("="*65)

    # 4. Show physical storage locations
    storage_info = storage_manager.get_storage_status()
    recent = storage_manager.get_recent_simulations(limit=1)
    stored_row = recent[0] if recent else {}

    print("WHERE THIS TEST DATA IS STORED ON DISK:")
    print(f" 1. SQLite Database:      {storage_info['database_file']}")
    print(f"    - Table:              simulation_records")
    print(f"    - Record ID:          #{stored_row.get('id', 'N/A')}")
    print(f"    - Timestamp:          {stored_row.get('timestamp', 'N/A')}")
    print(f"    - Total Records:      {storage_info['tables']['simulation_records']['count']} stored")
    print()
    print(f" 2. JSON Audit Log:       {storage_info['json_audit_file']}")
    print(f"    - Human readable:     Plain JSON array file")
    print(f"    - Dispatches Log:     {str(Path(storage_info['database_file']).parent / 'notification_history.json')}")
    print("="*65 + "\n")

    return assertions_passed

def main():
    parser = argparse.ArgumentParser(description="PDEWS Dynamic Custom Input Test Runner")
    parser.add_argument("--location", type=str, default=None, help="Target location name")
    parser.add_argument("--lat", type=float, default=None, help="Latitude")
    parser.add_argument("--lon", type=float, default=None, help="Longitude")
    parser.add_argument("--rain", type=float, default=None, help="24h rainfall in mm (0-400)")
    parser.add_argument("--wind", type=float, default=None, help="Wind speed in km/h (0-180)")
    parser.add_argument("--pressure", type=float, default=None, help="Pressure in hPa (920-1025)")
    parser.add_argument("--gauge", type=float, default=None, help="River gauge vs danger level in meters (-2.0 to +4.0)")

    args = parser.parse_args()

    # If parameters not supplied via flags, prompt interactively
    if args.rain is None and args.wind is None and args.location is None:
        print("\n--- Enter Custom Test Parameters (Press Enter for defaults) ---")
        loc = input("Location Name [default 'Raichur Campus']: ").strip() or "Raichur Campus"
        lat_str = input("Latitude [default 16.2160]: ").strip() or "16.2160"
        lon_str = input("Longitude [default 77.3566]: ").strip() or "77.3566"
        rain_str = input("24-hr Rainfall in mm (e.g. 10 for safe, 220 for severe) [default 185]: ").strip() or "185"
        wind_str = input("Peak Wind Speed in km/h (e.g. 15 for safe, 120 for cyclone) [default 65]: ").strip() or "65"
        pres_str = input("Pressure in hPa [default 995]: ").strip() or "995"
        gauge_str = input("River Gauge vs Danger Level in meters [default +1.5]: ").strip() or "1.5"

        run_test_with_inputs(
            location=loc,
            lat=float(lat_str),
            lon=float(lon_str),
            rainfall_mm=float(rain_str),
            wind_kmh=float(wind_str),
            pressure_hpa=float(pres_str),
            gauge_m=float(gauge_str)
        )
    else:
        run_test_with_inputs(
            location=args.location or "Custom Test Zone",
            lat=args.lat if args.lat is not None else 16.2160,
            lon=args.lon if args.lon is not None else 77.3566,
            rainfall_mm=args.rain if args.rain is not None else 120.0,
            wind_kmh=args.wind if args.wind is not None else 60.0,
            pressure_hpa=args.pressure if args.pressure is not None else 995.0,
            gauge_m=args.gauge if args.gauge is not None else 0.5
        )

if __name__ == "__main__":
    main()
