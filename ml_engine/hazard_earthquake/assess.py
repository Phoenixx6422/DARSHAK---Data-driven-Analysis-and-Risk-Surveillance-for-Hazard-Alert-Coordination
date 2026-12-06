from datetime import datetime, timezone
from hazard_flood.preprocess import validate_location, parse_observation_time
from .config import DEFAULT_MODEL_ARTIFACT, FORECAST_HORIZON_DAYS, HAZARD_TYPE, RISK_THRESHOLDS
from .features import build_feature_row, build_feature_dataframe, infer_bis_seismic_zone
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


def assess_risk(location: dict, observation_time=None, *, seismic_obs=None, model_artifact_path=DEFAULT_MODEL_ARTIFACT) -> dict:
    loc = validate_location(location)
    valid_dt = parse_observation_time(observation_time)
    assessed_dt = datetime.now(timezone.utc)

    artifact = load_model_artifact(model_artifact_path)
    estimator = artifact["model"]

    obs = seismic_obs or {
        "bis_seismic_zone": location.get("bis_seismic_zone") or infer_bis_seismic_zone(loc["lat"], loc["lon"]),
        "events_30d": float(location.get("events_30d", 0.0)),
        "max_mag_30d": float(location.get("max_mag_30d", 0.0)),
        "events_180d": float(location.get("events_180d", 0.0)),
        "max_mag_180d": float(location.get("max_mag_180d", 0.0)),
    }

    f_row = build_feature_row(obs, loc["lat"], loc["lon"])
    X_df = build_feature_dataframe([f_row])
    prob = float(estimator.predict_proba(X_df)[:, 1][0])

    # Guard for low-seismic shield Zone II with zero recent earthquakes
    if f_row["bis_seismic_zone"] <= 2 and f_row["events_30d"] == 0 and f_row["events_180d"] <= 1:
        prob = min(prob, 0.14)

    risk_score = round(max(0.0, min(100.0, prob * 100.0)), 2)

    return {
        "hazard_type": HAZARD_TYPE,
        "location": loc,
        "assessed_at": assessed_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "valid_for": valid_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "forecast_horizon_days": FORECAST_HORIZON_DAYS,
        "risk_score": risk_score,
        "risk_level": map_score_to_risk_level(risk_score),
        "confidence": 0.78,
        "key_indicators": {
            "bis_seismic_zone": int(f_row["bis_seismic_zone"]),
            "events_30d": int(f_row["events_30d"]),
            "max_mag_30d": round(f_row["max_mag_30d"], 1),
            "events_180d": int(f_row["events_180d"]),
            "m45_exceedance_prob_30d": round(prob, 4),
        },
        "model_info": {
            "model_name": artifact["model_name"],
            "model_version": artifact["model_version"],
            "trained_on": artifact["trained_on"],
        },
        "data_source": "real" if seismic_obs else "baseline",
        "limitations": [
            "Estimates 30-day M>=4.5 seismic hazard probability from BIS zonation and USGS foreshock clustering; exact earthquake timing cannot be deterministically predicted."
        ],
    }
