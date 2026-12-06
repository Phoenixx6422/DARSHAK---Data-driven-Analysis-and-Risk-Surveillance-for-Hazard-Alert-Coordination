import sys
import httpx

def get_base_url():
    # Attempt port 8000 then fallback to 8080
    for port in [8000, 8080]:
        try:
            r = httpx.get(f"http://127.0.0.1:{port}/health", timeout=1.5)
            if r.status_code == 200:
                return f"http://127.0.0.1:{port}"
        except Exception:
            continue
    return "http://127.0.0.1:8000"

BASE_URL = get_base_url()

def print_menu():
    print("\n" + "="*58)
    print("      PDEWS EARLY WARNING SYSTEM - INTERACTIVE CONSOLE     ")
    print("="*58)
    print("1. Service Status (GET /)")
    print("2. System Health Check (GET /health)")
    print("3. View Active Alerts (GET /api/v1/alerts)")
    print("4. Quick Location Risk Evaluation (POST /api/v1/risk/evaluate)")
    print("5. [NEW] Interactive Disaster Simulation & What-If Studio")
    print("6. User Profile (GET /api/v1/profile)")
    print("7. Exit")
    print("="*58)

def test_root():
    try:
        response = httpx.get(f"{BASE_URL}/")
        print(f"\n[Response Status]: {response.status_code}")
        print(response.json())
    except Exception as e:
        print(f"\n[Error]: Could not connect to backend ({BASE_URL}). ({e})")

def test_health():
    try:
        response = httpx.get(f"{BASE_URL}/health")
        print(f"\n[Response Status]: {response.status_code}")
        print(response.json())
    except Exception as e:
        print(f"\n[Error]: {e}")

def test_alerts():
    severity = input("\nEnter severity filter (Leave blank for all, or 'Critical'/'High'): ").strip()
    url = f"{BASE_URL}/api/v1/alerts"
    if severity:
        url += f"?severity={severity}"
    try:
        response = httpx.get(url)
        print(f"\n[Response Status]: {response.status_code}")
        alerts = response.json()
        for a in alerts:
            print(f" - [{a['severity']}] {a['disaster_type']} at {a['location']}: {a['description']}")
    except Exception as e:
        print(f"\n[Error]: {e}")

def test_risk():
    print("\n--- Enter Location Parameters for Quick Risk Evaluation ---")
    region = input("Enter Region Name (default 'Raichur Campus'): ").strip() or "Raichur Campus"
    lat = input("Enter Latitude (default 16.2160): ").strip() or "16.2160"
    lon = input("Enter Longitude (default 77.3566): ").strip() or "77.3566"

    payload = {
        "region_name": region,
        "latitude": float(lat),
        "longitude": float(lon)
    }
    try:
        response = httpx.post(f"{BASE_URL}/api/v1/risk/evaluate", json=payload)
        print(f"\n[Response Status]: {response.status_code}")
        data = response.json()
        print(f"Region: {data['region_name']}")
        print(f"SafetyScore: {data['safety_score']}")
        print(f"Classification: {data['risk_classification']}")
        print(f"Advisory: {data['advisory']}")
        print(f"Notification Triggered: {data['automated_notification_triggered']}")
    except Exception as e:
        print(f"\n[Error]: {e}")

def test_interactive_simulation():
    print("\n" + "="*58)
    print("   DISASTER EARLY WARNING SIMULATOR (WHAT-IF ANALYSIS)   ")
    print("="*58)
    print("Please provide the required simulation parameters below:")
    
    # Check presets
    try:
        preset_res = httpx.get(f"{BASE_URL}/api/v1/simulation/presets", timeout=3.0)
        if preset_res.status_code == 200:
            presets = preset_res.json().get("presets", [])
            print("\nPre-configured Scenarios Available:")
            for idx, p in enumerate(presets, 1):
                print(f"  [{idx}] {p['name']} ({p['location_name']})")
            print("  [0] Custom Parameters (Enter your own values)")
            p_choice = input("\nSelect a preset number or '0' for custom [default 0]: ").strip()
            if p_choice in [str(i) for i in range(1, len(presets) + 1)]:
                sel = presets[int(p_choice) - 1]
                print(f"\nLoading preset: {sel['name']}...")
                payload = {
                    "scenario_name": sel["name"],
                    "location_name": sel["location_name"],
                    "latitude": sel["latitude"],
                    "longitude": sel["longitude"],
                    "hazard_focus": sel["hazard_focus"],
                    "rainfall_24h_mm": sel["rainfall_24h_mm"],
                    "wind_speed_kmh": sel["wind_speed_kmh"],
                    "pressure_hpa": sel["pressure_hpa"],
                    "river_gauge_above_danger_m": sel["river_gauge_above_danger_m"],
                    "distance_to_coast_km": sel["distance_to_coast_km"],
                    "settlement_type": sel["settlement_type"],
                    "drainage_condition": sel["drainage_condition"]
                }
                _execute_simulation(payload)
                return
    except Exception:
        pass

    # Custom inputs
    scenario_name = input("\n[1/8] Scenario Name (default 'Severe Monsoon Surge'): ").strip() or "Severe Monsoon Surge"
    loc_name = input("[2/8] Target Location / City (default 'Raichur Basin'): ").strip() or "Raichur Basin"
    lat_str = input("      Latitude (default 16.2160): ").strip() or "16.2160"
    lon_str = input("      Longitude (default 77.3566): ").strip() or "77.3566"
    rain_str = input("[3/8] 24-Hour Cumulative Rainfall in mm [0-400] (default 180): ").strip() or "180"
    wind_str = input("[4/8] Peak Surface Wind Speed in km/h [0-180] (default 85): ").strip() or "85"
    pres_str = input("[5/8] Atmospheric Pressure in hPa [920-1020] (default 988): ").strip() or "988"
    gauge_str = input("[6/8] River Gauge vs Danger Level in meters [-2.0 to +4.0] (default +1.8): ").strip() or "1.8"
    coast_str = input("[7/8] Approximate Distance to Coast in km [5-500] (default 280): ").strip() or "280"
    settle = input("[8/8] Settlement Type [urban / coastal_village / river_basin / rural] (default 'urban'): ").strip() or "urban"
    drain = input("      Drainage Infrastructure [poor / average / good] (default 'poor'): ").strip() or "poor"

    payload = {
        "scenario_name": scenario_name,
        "location_name": loc_name,
        "latitude": float(lat_str),
        "longitude": float(lon_str),
        "hazard_focus": "compound",
        "rainfall_24h_mm": float(rain_str),
        "wind_speed_kmh": float(wind_str),
        "pressure_hpa": float(pres_str),
        "river_gauge_above_danger_m": float(gauge_str),
        "distance_to_coast_km": float(coast_str),
        "settlement_type": settle,
        "drainage_condition": drain
    }

    _execute_simulation(payload)

def _execute_simulation(payload: dict):
    print("\n--> Sending parameters to Layer 3 ML Aggregator & Trained Pipelines...")
    try:
        resp = httpx.post(f"{BASE_URL}/api/v1/simulation/simulate", json=payload, timeout=8.0)
        if resp.status_code != 200:
            print(f"[Simulation Error]: Server returned status {resp.status_code}")
            return
        res = resp.json()

        print("\n" + "="*58)
        print("          DISASTER SIMULATION ASSESSMENT REPORT           ")
        print("="*58)
        print(f"Scenario:             {res['scenario_name']}")
        print(f"Target Area:          {res['location']['name']} ({res['location']['latitude']:.2f}, {res['location']['longitude']:.2f})")
        print(f"Simulated Rainfall:   {res['inputs']['rainfall_24h_mm']} mm / 24h")
        print(f"Simulated Wind Speed: {res['inputs']['wind_speed_kmh']} km/h (Pressure: {res['inputs']['pressure_hpa']} hPa)")
        print(f"River Gauge Status:   {res['inputs']['river_gauge_above_danger_m']:+.1f} m vs Danger Level")
        print("-" * 58)
        print(f"SIMULATED SAFETY SCORE: {res['safety_score']} / 100")
        print(f"RISK CLASSIFICATION:    {res['risk_level'].upper()} (Risk Index: {res['combined_risk_score']})")
        print(f"DOMINANT THREAT:        {res['dominant_hazard'].upper()}")
        print(f"HAZARD BREAKDOWN:       Cyclone: {res['hazard_scores']['cyclone_risk']}% | Flood: {res['hazard_scores']['flood_risk']}%")
        print(f"EVACUATION URGENCY:     {res['evacuation_urgency']}")
        print(f"AUTOMATED NOTIFICATION: {'DISPATCHED (Zero Authority Approval)' if res['automated_notification_triggered'] else 'STANDBY / NOT TRIGGERED'}")
        print("-" * 58)
        print(f"ADVISORY: {res['advisory']}")
        print("\nRECOMMENDED ACTIONS:")
        for action in res.get("action_items", []):
            print(f" [!] {action}")
        print("="*58)
    except Exception as e:
        print(f"[Error running simulation]: {e}")

def test_profile():
    try:
        response = httpx.get(f"{BASE_URL}/api/v1/profile")
        print(f"\n[Response Status]: {response.status_code}")
        print(response.json())
    except Exception as e:
        print(f"\n[Error]: {e}")

if __name__ == "__main__":
    while True:
        print_menu()
        choice = input("Select an option (1-7): ").strip()

        if choice == "1":
            test_root()
        elif choice == "2":
            test_health()
        elif choice == "3":
            test_alerts()
        elif choice == "4":
            test_risk()
        elif choice == "5":
            test_interactive_simulation()
        elif choice == "6":
            test_profile()
        elif choice == "7":
            print("\nExiting interactive CLI. Stay safe!")
            sys.exit(0)
        else:
            print("\nInvalid choice. Please select between 1 and 7.")
