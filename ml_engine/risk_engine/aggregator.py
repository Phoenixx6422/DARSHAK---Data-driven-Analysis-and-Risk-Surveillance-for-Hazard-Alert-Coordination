"""Central SafetyScore aggregator and automated alert decision engine."""

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from hazard_cyclone import assess_risk as assess_cyclone_risk
from hazard_flood import assess_risk as assess_flood_risk
from hazard_heatwave import assess_risk as assess_heatwave_risk
from hazard_landslide import assess_risk as assess_landslide_risk
from hazard_earthquake import assess_risk as assess_earthquake_risk


def _map_combined_risk_to_level(risk_score: float) -> str:
    score = max(0.0, min(100.0, float(risk_score)))
    if score < 25.0:
        return "Low"
    elif score < 50.0:
        return "Moderate"
    elif score < 75.0:
        return "High"
    else:
        return "Critical"


def assess_location_risk(
    location: dict,
    observation_time: str | None = None,
    *,
    active_storms_source: Optional[Dict[str, Any] | Path | str] = None,
    active_gauges_source: Optional[Dict[str, Any] | Path | str] = None,
    weather_obs: Optional[Dict[str, Any]] = None,
    seismic_obs: Optional[Dict[str, Any]] = None,
    cyclone_model_path: Optional[Path | str] = None,
    flood_model_path: Optional[Path | str] = None,
    heatwave_model_path: Optional[Path | str] = None,
    landslide_model_path: Optional[Path | str] = None,
    earthquake_model_path: Optional[Path | str] = None,
) -> dict:
    """
    Assess multi-hazard risk for a geographic location by combining Cyclone, Flood,
    Heatwave, Landslide, and Earthquake ML pipelines.
    Computes SafetyScore = 100 - combined_risk, and triggers automated alerts if risk >= 50 (High/Critical).
    Zero Disaster Management Authority approval or human intervention is involved.
    """
    loc = dict(location)
    if "latitude" in loc and "lat" not in loc:
        loc["lat"] = loc["latitude"]
    if "longitude" in loc and "lon" not in loc:
        loc["lon"] = loc["longitude"]

    # 1. Cyclone assessment
    cyclone_kwargs = {"active_storms_source": active_storms_source}
    if cyclone_model_path:
        cyclone_kwargs["model_artifact_path"] = cyclone_model_path
    try:
        cyclone_res = assess_cyclone_risk(loc, observation_time, **cyclone_kwargs)
    except Exception as e:
        cyclone_res = {
            "risk_score": 0.0, "risk_level": "Low", "confidence": 0.5,
            "key_indicators": {}, "data_source": "unavailable",
            "limitations": [f"Cyclone model assessment failed or unavailable: {e}"],
        }

    # 2. Flood assessment
    flood_kwargs = {"active_gauges_source": active_gauges_source}
    if flood_model_path:
        flood_kwargs["model_artifact_path"] = flood_model_path
    try:
        flood_res = assess_flood_risk(loc, observation_time, **flood_kwargs)
    except Exception:
        flood_res = {
            "risk_score": 0.0, "risk_level": "Low", "confidence": 0.5,
            "key_indicators": {}, "data_source": "unavailable",
            "limitations": ["Flood model assessment failed or unavailable."],
        }

    # 3. Heatwave assessment
    heat_kwargs = {"weather_obs": weather_obs}
    if heatwave_model_path:
        heat_kwargs["model_artifact_path"] = heatwave_model_path
    try:
        heatwave_res = assess_heatwave_risk(loc, observation_time, **heat_kwargs)
    except Exception as e:
        heatwave_res = {
            "risk_score": 0.0, "risk_level": "Low", "confidence": 0.5,
            "key_indicators": {}, "data_source": "unavailable",
            "limitations": [f"Heatwave model unavailable: {e}"],
        }

    # 4. Landslide assessment
    slide_kwargs = {"weather_obs": weather_obs}
    if landslide_model_path:
        slide_kwargs["model_artifact_path"] = landslide_model_path
    try:
        landslide_res = assess_landslide_risk(loc, observation_time, **slide_kwargs)
    except Exception as e:
        landslide_res = {
            "risk_score": 0.0, "risk_level": "Low", "confidence": 0.5,
            "key_indicators": {}, "data_source": "unavailable",
            "limitations": [f"Landslide model unavailable: {e}"],
        }

    # 5. Earthquake hazard assessment
    eq_kwargs = {"seismic_obs": seismic_obs}
    if earthquake_model_path:
        eq_kwargs["model_artifact_path"] = earthquake_model_path
    try:
        earthquake_res = assess_earthquake_risk(loc, observation_time, **eq_kwargs)
    except Exception as e:
        earthquake_res = {
            "risk_score": 0.0, "risk_level": "Low", "confidence": 0.5,
            "key_indicators": {}, "data_source": "unavailable",
            "limitations": [f"Earthquake model unavailable: {e}"],
        }

    scores = {
        "cyclone": float(cyclone_res.get("risk_score", 0.0)),
        "flood": float(flood_res.get("risk_score", 0.0)),
        "heatwave": float(heatwave_res.get("risk_score", 0.0)),
        "landslide": float(landslide_res.get("risk_score", 0.0)),
        "earthquake": float(earthquake_res.get("risk_score", 0.0)),
    }

    # Combined risk strategy: Dominant hazard weight + strongest secondary boost
    ranked_vals = sorted(scores.values(), reverse=True)
    dominant_score = ranked_vals[0]
    secondary_score = ranked_vals[1]
    combined_risk = min(100.0, dominant_score * 0.75 + secondary_score * 0.25)

    # Project invariant: SafetyScore = 100 - combined_risk
    safety_score = max(0.0, min(100.0, 100.0 - combined_risk))
    risk_level = _map_combined_risk_to_level(combined_risk)

    # Automated alert rule: Triggered when risk >= 50 (High or Critical) with NO authority approval
    trigger_automated_alert = combined_risk >= 50.0
    alert_severity = risk_level if trigger_automated_alert else "None"

    dominant_hazard = max(scores, key=lambda k: scores[k])
    assessed_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    return {
        "location": cyclone_res.get("location", location),
        "assessed_at": assessed_at,
        "valid_for": cyclone_res.get("valid_for", assessed_at),
        "safety_score": round(safety_score, 2),
        "combined_risk_score": round(combined_risk, 2),
        "risk_level": risk_level,
        "dominant_hazard": dominant_hazard,
        "trigger_automated_alert": trigger_automated_alert,
        "alert_severity": alert_severity,
        "hazard_assessments": {
            "cyclone": cyclone_res,
            "flood": flood_res,
            "heatwave": heatwave_res,
            "landslide": landslide_res,
            "earthquake": earthquake_res,
        },
        "system_governance": {
            "authority_approval_required": False,
            "workflow_type": "fully_automated",
        },
    }


def get_system_status() -> dict:
    return {
        "status": "operational",
        "active_pipelines": [
            "hazard_cyclone",
            "hazard_flood",
            "hazard_heatwave",
            "hazard_landslide",
            "hazard_earthquake",
        ],
        "governance": "Fully automated warning generation (No authority intervention required)",
    }
