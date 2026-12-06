from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = PACKAGE_DIR.parent
DEFAULT_MODEL_ARTIFACT = PROJECT_ROOT / "models" / "earthquake_risk_model.joblib"

HAZARD_TYPE = "earthquake"
FORECAST_HORIZON_DAYS = 30

RISK_THRESHOLDS = {
    "Low": (0.0, 25.0),
    "Moderate": (25.0, 50.0),
    "High": (50.0, 75.0),
    "Critical": (75.0, 100.0),
}

FEATURE_COLUMNS = [
    "bis_seismic_zone",
    "events_30d",
    "max_mag_30d",
    "events_180d",
    "max_mag_180d",
    "energy_log10_30d",
    "target_lat",
    "target_lon",
]

MODEL_VERSION = "1.0.0"
RANDOM_SEED = 42
