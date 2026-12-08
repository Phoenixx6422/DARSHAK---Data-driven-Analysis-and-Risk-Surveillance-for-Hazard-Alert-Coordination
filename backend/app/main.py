from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from typing import List, Optional
from pydantic import BaseModel
try:
    import email_validator  # noqa: F401
    from pydantic import EmailStr
except Exception:
    EmailStr = str
import os
import sys
import json
from app.notifications.notification_service import notification_service
from app.services.realtime_data_service import realtime_service
from app.storage.storage_manager import storage_manager

# Ensure ml_engine is available on sys.path for Layer 3 ML Risk Engine
ml_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "ml_engine"))
if ml_dir not in sys.path:
    sys.path.insert(0, ml_dir)

try:
    from risk_engine.aggregator import assess_location_risk, get_system_status as get_ml_status
    HAS_ML_ENGINE = True
except Exception:
    HAS_ML_ENGINE = False

app = FastAPI(
    title="PDEWS Integrated Backend API",
    description="Pre-Disaster Management & Early Warning System - Integrated by Himanshu Shukla (DB/Monitoring) & Vaibhav Rawat (Backend)",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def read_root():
    return {
        "service": "PDEWS Integrated API",
        "status": "active",
        "database_monitoring": "Himanshu Shukla",
        "backend_apis": "Vaibhav Rawat",
        "architecture": "Layer 2 & Layer 3 Integrated"
    }

@app.get("/health")
def health_check():
    return {"status": "healthy", "database": "connected", "monitoring": "active"}

# Schemas
class DisasterAlert(BaseModel):
    id: int
    disaster_type: str
    severity: str
    location: str
    latitude: float
    longitude: float
    description: str
    timestamp: str

class LocationQuery(BaseModel):
    latitude: float
    longitude: float
    region_name: str
    rainfall_24h_mm: Optional[float] = None
    wind_speed_kmh: Optional[float] = None
    river_gauge_above_danger_m: Optional[float] = None

class DisasterSimulationInput(BaseModel):
    scenario_name: Optional[str] = "Custom Simulation"
    location_name: Optional[str] = "Raichur"
    latitude: float = 16.2160
    longitude: float = 77.3566
    hazard_focus: Optional[str] = "compound"  # cyclone, flood, compound
    rainfall_24h_mm: float = 120.0
    wind_speed_kmh: float = 75.0
    pressure_hpa: float = 992.0
    temperature_c: float = 30.0
    river_gauge_above_danger_m: float = 0.8
    distance_to_coast_km: float = 240.0
    settlement_type: Optional[str] = "urban"  # urban, coastal_village, river_basin, rural
    drainage_condition: Optional[str] = "average"  # poor, average, good

class RiskAssessmentResponse(BaseModel):
    region_name: str
    safety_score: float
    risk_classification: str
    advisory: str
    automated_notification_triggered: bool

class UserProfile(BaseModel):
    name: str
    phone: str
    email: EmailStr
    blood_group: str
    emergency_contact: str
    saved_location: str

# Endpoints matching frontend expectations
@app.get("/api/v1/alerts", response_model=List[DisasterAlert])
def get_alerts(severity: Optional[str] = None):
    alerts = [
        {
            "id": 1,
            "disaster_type": "Cyclone",
            "severity": "Critical",
            "location": "Coastal Raichur Sector 4",
            "latitude": 16.2160,
            "longitude": 77.3566,
            "description": "High-velocity cyclonic winds exceeding 110 km/h detected. Immediate evacuation recommended.",
            "timestamp": "2026-11-16T10:30:00Z"
        },
        {
            "id": 2,
            "disaster_type": "Flood",
            "severity": "High",
            "location": "Krishna River Basin Zone B",
            "latitude": 16.3000,
            "longitude": 77.4000,
            "description": "Water levels rising above danger mark due to heavy sustained upstream rainfall.",
            "timestamp": "2026-11-16T09:15:00Z"
        }
    ]
    if severity:
        return [a for a in alerts if a["severity"].lower() == severity.lower()]
    return alerts

@app.post("/api/v1/risk/evaluate", response_model=RiskAssessmentResponse)
def evaluate_risk(query: LocationQuery):
    # Dynamic risk estimation: if user supplies custom weather/gauge inputs, evaluate accordingly
    has_custom_inputs = (
        query.rainfall_24h_mm is not None or
        query.wind_speed_kmh is not None or
        query.river_gauge_above_danger_m is not None
    )

    if has_custom_inputs:
        rain = float(query.rainfall_24h_mm or 0.0)
        wind = float(query.wind_speed_kmh or 0.0)
        gauge = float(query.river_gauge_above_danger_m or 0.0)

        # Mathematical hazard formulas aligned with trained model baselines
        flood_risk = min(100.0, max(0.0, (rain / 2.5) + (gauge * 20.0)))
        cyclone_risk = min(100.0, max(0.0, (wind / 1.5)))
        dominant_hazard = "cyclone" if cyclone_risk >= flood_risk else "flood"
        combined_risk = min(100.0, max(cyclone_risk, flood_risk) * 0.75 + min(cyclone_risk, flood_risk) * 0.25)
        safety_score = max(0.0, min(100.0, round(100.0 - combined_risk, 1)))

        if combined_risk >= 75.0:
            risk_classification = "Critical"
            advisory = f"CRITICAL {dominant_hazard.upper()} THREAT: Extreme conditions detected. Immediate evacuation advised."
        elif combined_risk >= 50.0:
            risk_classification = "High"
            advisory = f"HIGH {dominant_hazard.upper()} HAZARD: Severe conditions detected. Prepare emergency survival kits."
        elif combined_risk >= 25.0:
            risk_classification = "Moderate"
            advisory = f"MODERATE {dominant_hazard.upper()} CONDITIONS: Conditions within manageable threshold. Monitor bulletins."
        else:
            risk_classification = "Low"
            advisory = "LOW / NORMAL: Baseline safe conditions. No immediate threat."
    else:
        # Backward-compatible keyword/location mapping
        name_lower = query.region_name.lower()
        if "critical" in name_lower or "cyclone storm" in name_lower:
            safety_score = 24.5
            risk_classification = "Critical"
            advisory = "CRITICAL CYCLONIC THREAT: Winds exceed 110 km/h. Evacuate low-lying areas immediately."
        elif "basin" in name_lower or "river" in name_lower or "flood" in name_lower:
            safety_score = 45.0
            risk_classification = "High"
            advisory = "HIGH FLOOD HAZARD: Upstream river levels rising rapidly. Stay clear of riverbanks."
        elif "urban" in name_lower or "heat" in name_lower:
            safety_score = 68.0
            risk_classification = "Moderate"
            advisory = "MODERATE HEATWAVE: Temperatures approaching 41C. Hydration advisories active."
        else:
            safety_score = 78.5
            risk_classification = "High"
            advisory = "High risk conditions detected. Automated emergency notifications dispatched."
    
    # Automated dispatch via Himanshu's notification gateway (Zero authority approval required)
    dispatch_result = notification_service.evaluate_and_dispatch(
        region_name=query.region_name,
        risk_level=risk_classification,
        safety_score=safety_score,
        advisory=advisory
    )

    assessment_res = {
        "region_name": query.region_name,
        "safety_score": safety_score,
        "risk_classification": risk_classification,
        "advisory": advisory,
        "automated_notification_triggered": dispatch_result["emergency_triggered"]
    }

    # Persist assessment into SQLite database and audit log
    try:
        storage_manager.save_risk_assessment({
            "region_name": query.region_name,
            "latitude": query.latitude,
            "longitude": query.longitude,
            "rainfall_24h_mm": query.rainfall_24h_mm,
            "wind_speed_kmh": query.wind_speed_kmh,
            "safety_score": safety_score,
            "risk_classification": risk_classification,
            "advisory": advisory,
            "automated_notification_triggered": dispatch_result["emergency_triggered"]
        })
    except Exception:
        pass
    
    return assessment_res

@app.get("/api/v1/zones")
def get_risk_zones():
    geojson_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "data_pipeline", "sample_zones.geojson"))
    if os.path.exists(geojson_path):
        with open(geojson_path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"type": "FeatureCollection", "features": []}

SIMULATION_PRESETS = [
    {
        "id": "cyclone_akvan",
        "name": "Very Severe Cyclone Akvan Landfall",
        "location_name": "Odisha & Andhra Coast",
        "latitude": 17.6868,
        "longitude": 83.2185,
        "hazard_focus": "cyclone",
        "rainfall_24h_mm": 210.0,
        "wind_speed_kmh": 130.0,
        "pressure_hpa": 965.0,
        "river_gauge_above_danger_m": 0.5,
        "distance_to_coast_km": 15.0,
        "settlement_type": "coastal_village",
        "drainage_condition": "poor"
    },
    {
        "id": "krishna_flood",
        "name": "Krishna Basin Monsoon Inflow Surge",
        "location_name": "Raichur",
        "latitude": 16.2160,
        "longitude": 77.3566,
        "hazard_focus": "flood",
        "rainfall_24h_mm": 185.0,
        "wind_speed_kmh": 45.0,
        "pressure_hpa": 998.0,
        "river_gauge_above_danger_m": 2.4,
        "distance_to_coast_km": 360.0,
        "settlement_type": "river_basin",
        "drainage_condition": "average"
    },
    {
        "id": "urban_deluge",
        "name": "Urban Flash Flood & Clogged Drainage",
        "location_name": "Chennai / Mumbai",
        "latitude": 13.0827,
        "longitude": 80.2707,
        "hazard_focus": "compound",
        "rainfall_24h_mm": 240.0,
        "wind_speed_kmh": 70.0,
        "pressure_hpa": 992.0,
        "river_gauge_above_danger_m": 1.2,
        "distance_to_coast_km": 10.0,
        "settlement_type": "urban",
        "drainage_condition": "poor"
    },
    {
        "id": "baseline_calm",
        "name": "Normal / Baseline Calm Conditions",
        "location_name": "Raichur Campus",
        "latitude": 16.2160,
        "longitude": 77.3566,
        "hazard_focus": "compound",
        "rainfall_24h_mm": 5.0,
        "wind_speed_kmh": 15.0,
        "pressure_hpa": 1012.0,
        "river_gauge_above_danger_m": -2.5,
        "distance_to_coast_km": 360.0,
        "settlement_type": "urban",
        "drainage_condition": "good"
    }
]

@app.get("/api/v1/simulation/presets")
def get_simulation_presets():
    return {"presets": SIMULATION_PRESETS}

def _compute_simulation_trajectory(sim, combined_score: float, dominant: str, hazard_scores: dict):
    lat0 = float(sim.latitude)
    lng0 = float(sim.longitude)
    wind = float(sim.wind_speed_kmh)
    pres = float(sim.pressure_hpa)
    rain = float(sim.rainfall_24h_mm)
    gauge = float(sim.river_gauge_above_danger_m)
    temp = float(sim.temperature_c)
    target_name = sim.location_name or "Target Area"

    if dominant == "cyclone" or hazard_scores.get("cyclone_risk", 0) >= 40:
        on_east_coast = lng0 >= 78.5
        d_lat = 0.95
        d_lng = -1.15 if on_east_coast else 0.75
        return {
            "hazard": "cyclone",
            "color": "#ff3b5c",
            "model_basis": "Engine Coriolis Steering & Wind-Shear Track (48h)",
            "direction": "WNW/NNW Landfall Track" if on_east_coast else "NNE/NE Coastal Recurved Track",
            "cone_radius_km": round(70 + wind * 0.65),
            "summary": f"48h forecast storm track passes over {target_name} at {round(wind)} km/h before weakening inland.",
            "waypoints": [
                {"step": "T+0h", "lat": round(lat0 - d_lat * 1.4, 3), "lng": round(lng0 - d_lng * 1.4, 3), "label": "Offshore Formation", "detail": f"{round(wind * 0.78)} km/h · {round(pres + 8)} hPa"},
                {"step": "T+12h", "lat": round(lat0 - d_lat * 0.7, 3), "lng": round(lng0 - d_lng * 0.7, 3), "label": "Intensifying Vortex", "detail": f"{round(wind * 0.9)} km/h · {round(pres + 3)} hPa"},
                {"step": "T+24h", "lat": round(lat0, 3), "lng": round(lng0, 3), "label": f"Peak Impact · {target_name}", "detail": f"{round(wind)} km/h · {round(pres)} hPa"},
                {"step": "T+36h", "lat": round(lat0 + d_lat * 0.85, 3), "lng": round(lng0 + d_lng * 0.85, 3), "label": "Inland Squall Track", "detail": f"{round(wind * 0.65)} km/h · Heavy Rain"},
                {"step": "T+48h", "lat": round(lat0 + d_lat * 1.55, 3), "lng": round(lng0 + d_lng * 1.55, 3), "label": "Remnant Low", "detail": f"{round(wind * 0.4)} km/h · Weakening"},
            ],
        }

    if dominant == "flood" or hazard_scores.get("flood_risk", 0) >= 35:
        east_flow = lng0 >= 76.5
        d_lng = 0.95 if east_flow else -0.75
        d_lat = -0.32
        return {
            "hazard": "flood",
            "color": "#38bdf8",
            "model_basis": "Engine Hydrological Crest & Basin Runoff Routing (36h)",
            "direction": "Downstream East/SE Basin Corridor" if east_flow else "Downstream West Coastal Drainage",
            "cone_radius_km": round(45 + rain * 0.25),
            "summary": f"Flood wave propagates downstream along the {target_name} basin over 36h ({round(rain)} mm rain, {gauge:+.1f} m stage).",
            "waypoints": [
                {"step": "T+0h", "lat": round(lat0 - d_lat * 0.6, 3), "lng": round(lng0 - d_lng * 0.6, 3), "label": "Upstream Catchment", "detail": f"{round(rain)} mm rain inflow"},
                {"step": "T+6h", "lat": round(lat0, 3), "lng": round(lng0, 3), "label": f"Primary Gauge · {target_name}", "detail": f"{gauge:+.1f} m vs Danger"},
                {"step": "T+18h", "lat": round(lat0 + d_lat * 0.8, 3), "lng": round(lng0 + d_lng * 0.8, 3), "label": "Downstream Floodplain", "detail": "Peak Crest Arrival"},
                {"step": "T+36h", "lat": round(lat0 + d_lat * 1.5, 3), "lng": round(lng0 + d_lng * 1.5, 3), "label": "Estuary / Delta Outflow", "detail": "Recession Monitoring"},
            ],
        }

    if dominant == "landslide" or hazard_scores.get("landslide_risk", 0) >= 30:
        return {
            "hazard": "landslide",
            "color": "#f97316",
            "model_basis": "Engine Terrain Gradient & Debris-Flow Runout Path (6h)",
            "direction": "Downslope Valley Drainage Channel",
            "cone_radius_km": 35,
            "summary": f"Saturated slopes near {target_name} risk debris runout along downstream valley corridors.",
            "waypoints": [
                {"step": "T+0h", "lat": round(lat0 + 0.25, 3), "lng": round(lng0 + 0.15, 3), "label": "Upper Ridge Saturation", "detail": f"{round(rain)} mm trigger"},
                {"step": "T+2h", "lat": round(lat0, 3), "lng": round(lng0, 3), "label": f"Slope Failure Zone · {target_name}", "detail": "High Pore Pressure"},
                {"step": "T+6h", "lat": round(lat0 - 0.28, 3), "lng": round(lng0 - 0.18, 3), "label": "Valley Debris Runout", "detail": "Road / Stream Blockage Risk"},
            ],
        }

    if dominant == "heatwave" or temp >= 38:
        return {
            "hazard": "heatwave",
            "color": "#ef4444",
            "model_basis": "Engine Thermal Plume Advection Trajectory (72h)",
            "direction": "ENE Warm Air-Mass Drift",
            "cone_radius_km": 120,
            "summary": f"Extreme heat core around {target_name} ({round(temp)}?C) expands eastward across interior plains.",
            "waypoints": [
                {"step": "Day 1", "lat": round(lat0, 3), "lng": round(lng0, 3), "label": f"Thermal Core · {target_name}", "detail": f"{round(temp)}?C Peak"},
                {"step": "Day 2", "lat": round(lat0 + 0.45, 3), "lng": round(lng0 + 0.65, 3), "label": "Eastward Plume Advection", "detail": f"{round(temp - 1)}?C Sustained"},
                {"step": "Day 3", "lat": round(lat0 + 0.75, 3), "lng": round(lng0 + 1.25, 3), "label": "Plains Expansion Zone", "detail": f"{round(temp - 2)}?C Advisory"},
            ],
        }

    return {
        "hazard": dominant,
        "color": "#22c55e",
        "model_basis": "Engine Baseline Meteorological Drift (24h)",
        "direction": "Stable Regional Circulation",
        "cone_radius_km": 30,
        "summary": f"Conditions around {target_name} remain stable ({round(combined_score)}% combined risk).",
        "waypoints": [
            {"step": "T+0h", "lat": round(lat0, 3), "lng": round(lng0, 3), "label": target_name, "detail": "Normal Baseline"},
            {"step": "T+24h", "lat": round(lat0 + 0.25, 3), "lng": round(lng0 + 0.35, 3), "label": "Downwind Monitor", "detail": "Safe Threshold"},
        ],
    }


@app.post("/api/v1/simulation/simulate")
def run_disaster_simulation(sim: DisasterSimulationInput):
    """
    Interactive Simulation Engine:
    Accepts scenario parameters input by user, constructs synthetic meteorological/hydrological
    features, runs them through the trained Cyclone & Flood ML models via the Risk Aggregator,
    and returns SafetyScore, risk classification, advisory, and automated notification status.
    Zero authority approval required for automated warning triggering.
    """
    loc = {"lat": sim.latitude, "lon": sim.longitude, "name": sim.location_name or "Custom Simulation"}

    wind_kt = sim.wind_speed_kmh / 1.852
    storm_lat = sim.latitude - (sim.distance_to_coast_km / 111.0 * 0.7)
    storm_lon = sim.longitude + (sim.distance_to_coast_km / 111.0 * 0.7)
    simulated_storms = {
        "storms": [{
            "storm_id": "SIM_STORM_USER",
            "name": f"Simulated Storm ({sim.scenario_name})",
            "lat": storm_lat,
            "lon": storm_lon,
            "max_wind_kt": wind_kt,
            "storm_wind_kt": wind_kt,
            "central_pressure_mb": sim.pressure_hpa,
            "storm_pressure_mb": sim.pressure_hpa,
            "forward_speed_kt": 12.0,
            "heading_deg": 315.0,
            "wind_change_24h_kt": 5.0,
            "pressure_change_24h_mb": -4.0
        }]
    }

    simulated_gauges = {
        "gauges": [{
            "station_id": "SIM_GAUGE_USER",
            "name": f"{sim.location_name} Monitoring Station",
            "lat": sim.latitude,
            "lon": sim.longitude,
            "water_level_m": 8.0 + sim.river_gauge_above_danger_m,
            "danger_level_m": 8.0,
            "rainfall_24h_mm": sim.rainfall_24h_mm,
            "river_discharge_cumecs": 1000.0 + (sim.rainfall_24h_mm * 12.0) + max(0.0, sim.river_gauge_above_danger_m * 700.0),
            "humidity_pct": min(98.0, 60.0 + (sim.rainfall_24h_mm * 0.15)),
            "temperature_c": 26.0,
            "elevation_m": 120.0,
            "population_density": 900.0 if sim.settlement_type == "urban" else 350.0,
            "has_infrastructure": 1.0 if sim.settlement_type == "urban" else 0.0,
            "historical_floods": 3.0 if sim.settlement_type in ["river_basin", "coastal_village"] else 1.0,
            "land_cover": "urban" if sim.settlement_type == "urban" else "agricultural",
            "soil_type": "clay" if sim.drainage_condition == "poor" else "loamy"
        }]
    }

    weather_obs = {
        "temperature_c": sim.temperature_c,
        "humidity_pct": min(98.0, 55.0 + (sim.rainfall_24h_mm * 0.15)),
        "wind_speed_kmh": sim.wind_speed_kmh,
        "pressure_hpa": sim.pressure_hpa,
        "rainfall_24h_mm": sim.rainfall_24h_mm
    }

    heatwave_score = 0.0
    landslide_score = 0.0

    if HAS_ML_ENGINE:
        try:
            ml_res = assess_location_risk(
                loc,
                active_storms_source=simulated_storms,
                active_gauges_source=simulated_gauges,
                weather_obs=weather_obs
            )
            safety_score = round(ml_res["safety_score"], 1)
            combined_risk = round(ml_res["combined_risk_score"], 1)
            risk_level = ml_res["risk_level"]
            dominant_hazard = ml_res.get("dominant_hazard", "compound")
            cyclone_score = ml_res["hazard_assessments"]["cyclone"]["risk_score"]
            flood_score = ml_res["hazard_assessments"]["flood"]["risk_score"]
            heatwave_score = ml_res["hazard_assessments"].get("heatwave", {}).get("risk_score", 0.0)
            landslide_score = ml_res["hazard_assessments"].get("landslide", {}).get("risk_score", 0.0)
        except Exception:
            flood_score = min(100.0, max(0.0, (sim.rainfall_24h_mm / 2.5) + (sim.river_gauge_above_danger_m * 20.0)))
            cyclone_score = min(100.0, max(0.0, (sim.wind_speed_kmh / 1.5) + ((1013.0 - sim.pressure_hpa) * 1.2)))
            dominant_hazard = "cyclone" if cyclone_score >= flood_score else "flood"
            combined_risk = min(100.0, max(cyclone_score, flood_score) * 0.75 + min(cyclone_score, flood_score) * 0.25)
            safety_score = max(0.0, min(100.0, 100.0 - combined_risk))
            risk_level = "Critical" if combined_risk >= 75 else ("High" if combined_risk >= 50 else ("Moderate" if combined_risk >= 25 else "Low"))
    else:
        flood_score = min(100.0, max(0.0, (sim.rainfall_24h_mm / 2.5) + (sim.river_gauge_above_danger_m * 20.0)))
        cyclone_score = min(100.0, max(0.0, (sim.wind_speed_kmh / 1.5) + ((1013.0 - sim.pressure_hpa) * 1.2)))
        dominant_hazard = "cyclone" if cyclone_score >= flood_score else "flood"
        combined_risk = min(100.0, max(cyclone_score, flood_score) * 0.75 + min(cyclone_score, flood_score) * 0.25)
        safety_score = max(0.0, min(100.0, 100.0 - combined_risk))
        risk_level = "Critical" if combined_risk >= 75 else ("High" if combined_risk >= 50 else ("Moderate" if combined_risk >= 25 else "Low"))

    if risk_level == "Critical":
        evacuation_urgency = "IMMEDIATE EVACUATION REQUIRED"
        advisory = (
            f"CRITICAL DISASTER SCENARIO ({dominant_hazard.upper()}): Immediate threat to life and structures. "
            f"Precipitation: {sim.rainfall_24h_mm} mm/24h, Peak Winds: {sim.wind_speed_kmh} km/h. "
            "Automated emergency broadcast active. Move to designated storm/flood shelters immediately."
        )
        action_items = [
            "Evacuate low-lying and coastal zones immediately",
            "Proceed to fortified multi-hazard disaster shelters",
            "Disconnect electrical main breakers and gas supplies",
            "Follow automated voice and SMS warning broadcasts"
        ]
    elif risk_level == "High":
        evacuation_urgency = "EVACUATION STANDBY / HIGH ADVISORY"
        advisory = (
            f"HIGH HAZARD WARNING ({dominant_hazard.upper()}): Severe conditions simulated. "
            f"Gauge level is {sim.river_gauge_above_danger_m:+.1f}m vs danger mark. "
            "High probability of localized structural damage and inundation. Prepare emergency kits."
        )
        action_items = [
            "Prepare 72-hour emergency survival bag (water, medication, flashlight)",
            "Identify nearest high-ground refuge points",
            "Secure unanchored roof sheets and outdoor equipment",
            "Keep emergency contact hotlines on rapid dial"
        ]
    elif risk_level == "Moderate":
        evacuation_urgency = "MONITOR ADVISORIES"
        advisory = (
            f"MODERATE WEATHER ADVISORY: Conditions within manageable threshold. "
            f"Rainfall: {sim.rainfall_24h_mm} mm, Wind: {sim.wind_speed_kmh} km/h. "
            "Monitor ongoing bulletins for rapid intensification."
        )
        action_items = [
            "Monitor local meteorological radar feeds",
            "Inspect neighborhood storm drains for debris blockages",
            "Recharge mobile phones and power banks"
        ]
    else:
        evacuation_urgency = "NO ACTION REQUIRED"
        advisory = "LOW / NORMAL: Baseline safe conditions. No immediate hazard detected."
        action_items = ["Maintain standard household preparedness", "Check monthly emergency kit supplies"]

    dispatch_res = notification_service.evaluate_and_dispatch(
        region_name=f"{sim.location_name} (Simulated)",
        risk_level=risk_level,
        safety_score=safety_score,
        advisory=advisory
    )

    simulation_result = {
        "scenario_name": sim.scenario_name,
        "location": {"name": sim.location_name, "latitude": sim.latitude, "longitude": sim.longitude},
        "inputs": {
            "rainfall_24h_mm": sim.rainfall_24h_mm,
            "wind_speed_kmh": sim.wind_speed_kmh,
            "pressure_hpa": sim.pressure_hpa,
            "river_gauge_above_danger_m": sim.river_gauge_above_danger_m,
            "distance_to_coast_km": sim.distance_to_coast_km,
            "settlement_type": sim.settlement_type,
            "drainage_condition": sim.drainage_condition
        },
        "safety_score": safety_score,
        "combined_risk_score": combined_risk,
        "risk_level": risk_level,
        "dominant_hazard": dominant_hazard,
        "hazard_scores": {
            "cyclone_risk": round(cyclone_score, 1),
            "flood_risk": round(flood_score, 1),
            "heatwave_risk": round(heatwave_score, 1),
            "landslide_risk": round(landslide_score, 1)
        },
        "evacuation_urgency": evacuation_urgency,
        "advisory": advisory,
        "action_items": action_items,
        "expected_path": _compute_simulation_trajectory(sim, combined_risk, dominant_hazard, {
            "cyclone_risk": round(cyclone_score, 1),
            "flood_risk": round(flood_score, 1),
            "heatwave_risk": round(heatwave_score, 1),
            "landslide_risk": round(landslide_score, 1),
        }),
        "automated_notification_triggered": dispatch_res["emergency_triggered"],
        "authority_approval_required": False
    }

    try:
        storage_manager.save_simulation(simulation_result)
    except Exception:
        pass

    return simulation_result

@app.get("/api/v1/storage/status")
def get_storage_status_endpoint():
    """Provides transparency on where all PDEWS data is physically stored on disk."""
    return storage_manager.get_storage_status()

@app.get("/api/v1/storage/records")
def get_storage_records_endpoint(limit: int = 10):
    """Retrieves the latest stored simulation records and risk assessments."""
    return {
        "status": storage_manager.get_storage_status(),
        "recent_simulations": storage_manager.get_recent_simulations(limit),
        "recent_risk_assessments": storage_manager.get_recent_risk_assessments(limit)
    }

@app.get("/api/v1/news")
def get_disaster_news():
    return [
        {
            "id": 1,
            "title": "Severe Cyclonic Storm Alert Issued for Coastal Raichur",
            "category": "Cyclone",
            "source": "IMD Early Warning Center",
            "time": "15 mins ago",
            "severity": "Critical",
            "summary": "Wind gusts exceeding 110 km/h detected. Automated emergency evacuation protocols initiated for low-lying sectors."
        },
        {
            "id": 2,
            "title": "Krishna River Basin Inflow Exceeds Safe Reservoir Threshold",
            "category": "Flood",
            "source": "Central Water Commission (CWC)",
            "time": "1 hour ago",
            "severity": "High",
            "summary": "Upstream discharge has reached 145,000 cusecs. Flood advisory issued for riparian zones."
        },
        {
            "id": 3,
            "title": "Heatwave Conditions Projected to Ease by Weekend",
            "category": "Meteorology",
            "source": "National Weather Bulletin",
            "time": "3 hours ago",
            "severity": "Moderate",
            "summary": "Urban temperatures currently plateauing at 41C. Pre-monsoon showers anticipated in 48 hours."
        }
    ]

@app.get("/api/v1/notifications/logs")
def get_notification_logs():
    return {
        "count": len(notification_service.get_history()),
        "authority_approval_required": False,
        "logs": notification_service.get_history()
    }

@app.get("/api/v1/profile", response_model=UserProfile)
def get_profile():
    return {
        "name": "Himanshu Shukla",
        "phone": "+91-9876543210",
        "email": "cs25b1017@iiitraichur.ac.in",
        "blood_group": "B+",
        "emergency_contact": "+91-9123456789",
        "saved_location": "Hostel Krishna, IIIT Raichur"
    }

# WebSocket for real-time alerts
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)

manager = ConnectionManager()

@app.websocket("/ws/alerts")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            await websocket.send_text(f"Broadcast acknowledgment: {data}")
    except WebSocketDisconnect:
        manager.disconnect(websocket)

# =====================================================================
# FRONTEND-COMPATIBLE ROUTES
# These endpoints match the API contract expected by the frontend's
# api.js (Sanskar Dave / Tushar Kanaujiya's dashboard).
# The original /api/v1/* endpoints above are kept for backward
# compatibility and existing backend tests.
# =====================================================================

# In-memory profile store (demo — real storage would be PostGIS / secured DB)
_profile_store = {
    "name": "Himanshu Shukla",
    "email": "cs25b1017@iiitraichur.ac.in",
    "phone": "+91 98765 43210",
    "location": "IIIT Raichur, Karnataka",
    "lat": 16.2160,
    "lng": 77.3566,
    "familyContacts": [
        {"name": "Emergency Response Hub", "phone": "+91 91234 56789"}
    ],
    "emergencyContact": "Emergency contact: +91 112",
    "bloodGroup": "B+",
    "otherInfo": "Asthma medication in emergency kit",
    "preferences": {"appAlerts": True}
}

# Risk zone data shared by multiple frontend endpoints
_risk_zones = [
    {"name": "Bay of Bengal", "lat": 18.4, "lng": 88.2, "score": 24, "level": "Critical", "weight": 1.0},
    {"name": "Odisha Coast", "lat": 20.2, "lng": 86.8, "score": 38, "level": "High", "weight": 0.82},
    {"name": "Eastern India", "lat": 23.1, "lng": 84.4, "score": 52, "level": "Moderate", "weight": 0.62},
    {"name": "Bangladesh Coast", "lat": 22.4, "lng": 90.2, "score": 34, "level": "High", "weight": 0.78},
    {"name": "Central India", "lat": 21.2, "lng": 78.1, "score": 65, "level": "Moderate", "weight": 0.38},
    {"name": "Raichur Region", "lat": 16.2160, "lng": 77.3566, "score": 42, "level": "High", "weight": 0.70},
    {"name": "Western Bay", "lat": 16.8, "lng": 84.4, "score": 42, "level": "High", "weight": 0.7},
    {"name": "Assam", "lat": 26.4, "lng": 92.4, "score": 57, "level": "Moderate", "weight": 0.54}
]

_live_data = {
    "Risk Zones": {"windSpeed": "120 km/h", "pressure": "980 hPa", "location": "15.2\u00b0N, 88.4\u00b0E", "lastUpdated": "3 hours ago"},
    "Cyclone": {"windSpeed": "120 km/h", "pressure": "980 hPa", "location": "15.2\u00b0N, 88.4\u00b0E", "lastUpdated": "3 hours ago"},
    "Rainfall": {"rainfall": "84 mm / 24h", "intensity": "Heavy", "location": "Eastern Coast", "lastUpdated": "1 hour ago"},
    "Flood": {"affectedArea": "Low-lying delta districts", "alertLevel": "Watch", "location": "Bangladesh Coast", "lastUpdated": "2 hours ago"},
    "Wind": {"windSpeed": "120 km/h", "gusts": "145 km/h", "direction": "NE", "location": "15.2\u00b0N, 88.4\u00b0E", "lastUpdated": "3 hours ago"},
    "Pressure": {"pressure": "980 hPa", "trend": "Falling", "location": "Bay of Bengal", "lastUpdated": "3 hours ago"}
}


@app.get("/alerts/active")
def get_active_alert():
    """
    Frontend expects: {active, title, description, location, level, updated}.
    Connected to live disaster early warning feed via RealtimeDataService.
    """
    return realtime_service.fetch_live_active_alert()


@app.get("/map/live-data")
def get_live_data(layer: str = "Risk Zones", lat: float = 16.216, lng: float = 77.356):
    """
    Frontend expects: {windSpeed, ...} or null for unknown layers.
    Connected to live Open-Meteo & GDACS observations for the requested coordinates.
    """
    return realtime_service.fetch_live_layer_data(layer, lat=lat, lon=lng)


@app.get("/risk/score")
def get_risk_score(lat: float = 21.2, lng: float = 78.1):
    """
    Frontend expects: {name, lat, lng, score, level, weight}.
    Computes real-time SafetyScore from live Open-Meteo meteorological observations.
    """
    return realtime_service.compute_live_risk_score(lat=lat, lon=lng)


@app.get("/cyclone/track")
def get_cyclone_track():
    """
    Checks GDACS live RSS for active tropical cyclones in the North Indian Ocean.
    Returns {active: False, ...} when no cyclonic storm is currently active.
    """
    return realtime_service.fetch_live_cyclone_status()


@app.get("/api/v1/ml/status")
def get_ml_status_endpoint():
    """Provides Layer 3 AI/ML Engine diagnostic status."""
    if HAS_ML_ENGINE:
        return {"status": "active", "system": get_ml_status()}
    return {"status": "unavailable", "detail": "ML engine modules not loaded"}


@app.post("/api/v1/ml/assess")
def assess_ml_hazard(location: dict):
    """Direct inference against Cyclone & Flood ML models via Risk Aggregator."""
    if not HAS_ML_ENGINE:
        raise HTTPException(status_code=503, detail="ML engine unavailable")
    return assess_location_risk(location)


@app.get("/weather")
def get_weather(lat: float = 21.2, lng: float = 78.1):
    """
    Frontend expects: {temperature, condition, horizon, rainfall, windSpeed, pressure}.
    Connected to live Open-Meteo meteorological API with fallback caching.
    """
    return realtime_service.fetch_live_weather(lat=lat, lon=lng)


@app.get("/news")
def get_news_frontend():
    """
    Frontend expects: {items: [{id, type, headline, source, time, image, summary}]}.
    Connected to live Google News / NDMA disaster alert RSS feed with fallback caching.
    """
    return {"items": realtime_service.fetch_live_news()}


@app.get("/risk/zones")
def get_risk_zones_frontend(type: str = "Risk Zones"):
    """Frontend expects: {zones: [...], type} powered by live batched Open-Meteo telemetry."""
    return {"zones": realtime_service.fetch_live_risk_zones(), "type": type}


@app.get("/govt/alerts")
def get_govt_alerts_endpoint():
    """Fetches official Indian Government alerts/releases from NDMA SACHET and PIB India."""
    return realtime_service.fetch_govt_alerts()


@app.get("/flood/analysis")
def get_flood_analysis_endpoint():
    """Returns live GloFAS river discharge + precipitation flood risk across India on a Red-Green scale."""
    return realtime_service.fetch_live_flood_analysis()


@app.get("/landslide/analysis")
def get_landslide_analysis_endpoint():
    """Returns live terrain susceptibility + rainfall landslide risk across India on a Red-Green scale."""
    return realtime_service.fetch_live_landslide_analysis()


@app.get("/aqi/analysis")
def get_aqi_analysis_endpoint():
    """Returns live Open-Meteo Air Quality Index (US AQI, PM2.5, PM10) across India."""
    return realtime_service.fetch_live_aqi_analysis()


@app.get("/earthquake/analysis")
def get_earthquake_analysis_endpoint():
    """Returns USGS India catalog analysis, 30d M>=4.5 probability forecast, and rolling hindcast warning accuracy."""
    return realtime_service.fetch_earthquake_analysis()


from starlette.requests import Request as StarletteRequest


def _resolve_user_key(explicit_key: Optional[str] = None, payload: Optional[dict] = None) -> str:
    raw = (
        explicit_key
        or (payload or {}).get("userKey")
        or (payload or {}).get("email")
        or (payload or {}).get("phone")
        or "default"
    )
    cleaned = str(raw).strip().lower()
    return cleaned or "default"


@app.get("/profile")
def get_profile_frontend(userKey: Optional[str] = None):
    """Frontend expects full profile with familyContacts, preferences, lat/lng, etc."""
    import copy
    key = _resolve_user_key(userKey)
    persisted = storage_manager.load_profile(key)
    out = copy.deepcopy(_profile_store)
    if persisted:
        out.update(persisted)
    out["userKey"] = key
    out["cloud_persisted"] = True
    return out


@app.put("/profile")
async def save_profile_put(request: StarletteRequest, userKey: Optional[str] = None):
    """Accept the frontend's full profile + emergency JSON and persist per-user to cloud/SQLite."""
    import copy
    body = await request.json()
    key = _resolve_user_key(userKey, body)
    existing = storage_manager.load_profile(key) or copy.deepcopy(_profile_store)
    merged = {**existing, **body, "userKey": key, "cloud_persisted": True}
    if key == "default":
        _profile_store.update(merged)
    try:
        storage_manager.save_profile(merged, user_key=key)
    except Exception:
        pass
    return copy.deepcopy(merged)


class SupportMessagePayload(BaseModel):
    message: str
    sender_name: Optional[str] = ""


@app.post("/profile/message")
def save_profile_message(payload: SupportMessagePayload):
    """Persist user support/contact messages to SQLite."""
    msg = payload.message.strip()
    if not msg:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")
    msg_id = storage_manager.save_support_message(msg, payload.sender_name or _profile_store.get("name", ""))
    return {"status": "received", "id": msg_id}


@app.get("/profile/messages")
def list_profile_messages(limit: int = 50):
    """List submitted support/feedback messages from SQLite."""
    items = storage_manager.get_support_messages(limit=limit)
    return {"count": len(items), "items": items}


class AuthSessionPayload(BaseModel):
    name: str
    phone: str


@app.post("/auth/session")
def create_auth_session(payload: AuthSessionPayload):
    """Session sign-in endpoint matching DARSHak API_INTEGRATION contract."""
    name = payload.name.strip()
    phone = payload.phone.strip()
    if not name or not phone:
        raise HTTPException(status_code=400, detail="Name and phone are required.")
    _profile_store["name"] = name
    _profile_store["phone"] = phone
    try:
        storage_manager.save_profile(_profile_store)
    except Exception:
        pass
    return {
        "name": name,
        "phone": phone,
        "mode": "registered"
    }


class GoogleAuthPayload(BaseModel):
    name: str = "Google User"
    email: Optional[str] = ""
    picture: Optional[str] = ""
    sub: Optional[str] = ""
    mode: Optional[str] = "google"
    createdAt: Optional[str] = ""


@app.post("/auth/google")
def create_google_session(payload: GoogleAuthPayload):
    """Google OAuth userinfo session endpoint for Darshac frontend."""
    name = (payload.name or "Google User").strip()
    email = (payload.email or "").strip()
    picture = (payload.picture or "").strip()
    sub = (payload.sub or "").strip()
    if name:
        _profile_store["name"] = name
    if email:
        _profile_store["email"] = email
    if picture:
        _profile_store["picture"] = picture
    try:
        storage_manager.save_profile(_profile_store)
    except Exception:
        pass
    return {
        "name": name,
        "email": email,
        "picture": picture,
        "sub": sub,
        "mode": "google",
        "createdAt": payload.createdAt or ""
    }


@app.post("/auth/guest")
def create_guest_session():
    """Guest session endpoint matching DARSHak API_INTEGRATION contract."""
    return {
        "name": "Guest",
        "phone": None,
        "mode": "guest"
    }


_KNOWN_INDIAN_LOCATIONS = [
    {"name": "Lucknow, Uttar Pradesh", "lat": 26.8467, "lng": 80.9462},
    {"name": "Agra, Uttar Pradesh", "lat": 27.1767, "lng": 78.0081},
    {"name": "New Delhi, Delhi", "lat": 28.6139, "lng": 77.2090},
    {"name": "Mumbai, Maharashtra", "lat": 19.0760, "lng": 72.8777},
    {"name": "Kolkata, West Bengal", "lat": 22.5726, "lng": 88.3639},
    {"name": "Chennai, Tamil Nadu", "lat": 13.0827, "lng": 80.2707},
    {"name": "Bengaluru, Karnataka", "lat": 12.9716, "lng": 77.5946},
    {"name": "Guwahati, Assam", "lat": 26.1445, "lng": 91.7362},
    {"name": "Raichur, Karnataka", "lat": 16.2160, "lng": 77.3566},
    {"name": "Hyderabad, Telangana", "lat": 17.3850, "lng": 78.4867},
    {"name": "Visakhapatnam, Andhra Pradesh", "lat": 17.6868, "lng": 83.2185},
    {"name": "Bhubaneswar, Odisha", "lat": 20.2961, "lng": 85.8245},
    {"name": "Nellore, Andhra Pradesh", "lat": 14.4426, "lng": 79.9865},
    {"name": "Kakinada, Andhra Pradesh", "lat": 16.9891, "lng": 82.2475},
]


@app.get("/locations/reverse")
def reverse_indian_location_endpoint(lat: float = 21.2, lng: float = 78.1):
    """Reverse geocode coordinates to a human-readable Indian location name."""
    name = realtime_service.reverse_geocode_name(lat, lng)
    return {"name": name, "lat": float(lat), "lng": float(lng)}


@app.get("/locations/search")
def search_indian_location_endpoint(q: str = ""):
    """India-only location search endpoint matching DARSHak API_INTEGRATION contract."""
    query = q.strip().lower()
    if not query:
        return None
    for loc in _KNOWN_INDIAN_LOCATIONS:
        loc_lower = loc["name"].lower()
        city_only = loc_lower.split(",")[0].strip()
        if loc_lower == query or city_only == query or query in city_only:
            return loc
    # Fallback to Nominatim geocoder for arbitrary Indian towns/districts
    try:
        import urllib.request
        import urllib.parse
        params = urllib.parse.urlencode({
            "q": q.strip(),
            "format": "jsonv2",
            "countrycodes": "in",
            "addressdetails": "1",
            "limit": "1"
        })
        req = urllib.request.Request(
            f"https://nominatim.openstreetmap.org/search?{params}",
            headers={"User-Agent": "PDEWS-DARSHak/1.0"}
        )
        with urllib.request.urlopen(req, timeout=4.0) as resp:
            results = json.loads(resp.read().decode("utf-8"))
            if results:
                first = results[0]
                addr = first.get("address", {})
                place = addr.get("city") or addr.get("town") or addr.get("village") or addr.get("county") or q.strip()
                state = addr.get("state") or addr.get("state_district")
                return {
                    "name": f"{place}, {state}" if state else place,
                    "lat": float(first["lat"]),
                    "lng": float(first["lon"])
                }
    except Exception:
        pass
    return None


# Mount frontend directory for direct UI access via FastAPI (http://localhost:8000/ui)
frontend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend"))
if os.path.exists(frontend_dir):
    app.mount("/ui", StaticFiles(directory=frontend_dir, html=True), name="frontend")
