import math
import numpy as np
import pandas as pd
from hazard_cyclone.geo import approximate_distance_to_coast_km
from .config import FEATURE_COLUMNS


def compute_heat_index_c(temp_c: float, humidity_pct: float) -> float:
    """Computes Steadman/Rothfusz apparent heat index in Celsius."""
    if temp_c < 26.0:
        return float(temp_c)
    t_f = temp_c * 9.0 / 5.0 + 32.0
    rh = max(5.0, min(100.0, float(humidity_pct)))
    hi_f = (
        -42.379
        + 2.04901523 * t_f
        + 10.14333127 * rh
        - 0.22475541 * t_f * rh
        - 6.83783e-3 * t_f * t_f
        - 5.481717e-2 * rh * rh
        + 1.22874e-3 * t_f * t_f * rh
        + 8.5282e-4 * t_f * rh * rh
        - 1.99e-6 * t_f * t_f * rh * rh
    )
    return float((hi_f - 32.0) * 5.0 / 9.0)


def build_feature_row(obs: dict, lat: float, lon: float, month: int) -> dict:
    temp_c = float(obs.get("temperature_c", 28.0))
    humidity = float(obs.get("humidity_pct", 55.0))
    wind_kmh = float(obs.get("wind_speed_kmh", 12.0))
    pressure_hpa = float(obs.get("pressure_hpa", 1010.0))

    hi_c = compute_heat_index_c(temp_c, humidity)
    coast_km = approximate_distance_to_coast_km(lat, lon)
    is_coastal = 1.0 if coast_km <= 80.0 else 0.0
    is_peak_summer = 1.0 if month in (4, 5, 6) else 0.0

    return {
        "temperature_c": temp_c,
        "humidity_pct": humidity,
        "heat_index_c": hi_c,
        "wind_speed_kmh": wind_kmh,
        "pressure_hpa": pressure_hpa,
        "is_coastal": is_coastal,
        "is_peak_summer": is_peak_summer,
        "target_lat": float(lat),
        "target_lon": float(lon),
    }


def build_feature_dataframe(rows: list) -> pd.DataFrame:
    return pd.DataFrame(rows)[FEATURE_COLUMNS].astype(np.float64)
