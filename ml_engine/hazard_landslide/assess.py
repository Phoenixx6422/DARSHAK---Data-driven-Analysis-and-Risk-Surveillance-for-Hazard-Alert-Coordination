from datetime import datetime, timezone
from hazard_flood.preprocess import validate_location, parse_observation_time
from .config import DEFAULT_MODEL_ARTIFACT, FORECAST_HORIZON_HOURS, HAZARD_TYPE, RISK_THRESHOLDS
from .features import build_feature_row, build_feature_dataframe
from .train import load_model_artifact


def map_score_to_risk_level(score: float) -> str:
    s = max(0.0, min(100.0, float(score)))
    for lvl, (low, high) in RISK_THRESHOLDS.items():
        if lvl == "Critical":
            if low <= s <= high:
                return lvl
        elif low <= s < high:
            return lvl
    return "Critical"


def assess_risk(location: dict, observation_time=None, *, weather_obs=None, model_artifact_path=DEFAULT_MODEL_ARTIFACT) -> dict:
    loc = validate_location(location)
    valid_dt = parse_observation_time(observation_time)
    assessed_dt = datetime.now(timezone.utc)

    artifact = load_model_artifact(model_artifact_path)
    estimator = artifact["model"]

    obs = weather_obs or {
        "rainfall_24h_mm": float(location.get("rainfall_24h_mm", 0.0)),
        "humidity_pct": float(location.get("humidity_pct", 60.0)),
    }

    f_row = build_feature_row(obs, loc["lat"], loc["lon"], valid_dt.month)
    X_df = build_feature_dataframe([f_row])
    prob = float(estimator.predict_proba(X_df)[:, 1][0])

    # Physical stability guard: flat plains with low rain stay low landslide risk
    if f_row["terrain_susceptibility"] < 0.25 and f_row["rainfall_24h_mm"] < 50.0:
        prob = min(prob, 0.05)

    risk_score = round(max(0.0, min(100.0, prob * 100.0)), 2)

    return {
        "hazard_type": HAZARD_TYPE,
        "location": loc,
        "assessed_at": assessed_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "valid_for": valid_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "forecast_horizon_hours": FORECAST_HORIZON_HOURS,
        "risk_score": risk_score,
        "risk_level": map_score_to_risk_level(risk_score),
        "confidence": 0.80,
        "key_indicators": {
            "rainfall_24h_mm": round(f_row["rainfall_24h_mm"], 1),
            "terrain_susceptibility": round(f_row["terrain_susceptibility"], 2),
            "slope_proxy_deg": round(f_row["slope_proxy_deg"], 1),
            "elevation_m": round(f_row["elevation_m"], 0),
            "landslide_probability_24h": round(prob, 4),
        },
        "model_info": {
            "model_name": artifact["model_name"],
            "model_version": artifact["model_version"],
            "trained_on": artifact["trained_on"],
        },
        "data_source": "real" if weather_obs else "baseline",
        "limitations": ["Evaluates 24h slope instability using 24h precipitation and regional Indian terrain susceptibility."],
    }
