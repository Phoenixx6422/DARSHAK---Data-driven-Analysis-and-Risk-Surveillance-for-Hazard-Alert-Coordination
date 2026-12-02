from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = PACKAGE_DIR.parent
DEFAULT_MODEL_ARTIFACT = PROJECT_ROOT / "models" / "heatwave_risk_model.joblib"

HAZARD_TYPE = "heatwave"
FORECAST_HORIZON_HOURS = 24

RISK_THRESHOLDS = {
    "Low": (0.0, 25.0),
    "Moderate": (25.0, 50.0),
    "High": (50.0, 75.0),
    "Critical": (75.0, 100.0),
}

FEATURE_COLUMNS = [
    "temperature_c",
    "humidity_pct",
    "heat_index_c",
    "wind_speed_kmh",
    "pressure_hpa",
    "is_coastal",
    "is_peak_summer",
    "target_lat",
    "target_lon",
]

MODEL_VERSION = "1.0.0"
RANDOM_SEED = 42
