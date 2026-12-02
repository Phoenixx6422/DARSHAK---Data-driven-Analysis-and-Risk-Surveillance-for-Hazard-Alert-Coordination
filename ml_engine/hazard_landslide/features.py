import numpy as np
import pandas as pd
from .config import FEATURE_COLUMNS


def infer_indian_terrain(lat: float, lon: float) -> tuple[float, float, float]:
    """
    Estimates regional terrain susceptibility (0-1), slope proxy (deg), and elevation (m)
    across major Indian landslide provinces (Himalayas, Northeast Hills, Western Ghats, Plains).
    """
    # Himalayan arc (J&K, Himachal, Uttarakhand, Sikkim, Arunachal)
    if lat >= 28.0 or (lat >= 26.8 and lon >= 88.0):
        return 0.88, 29.0, 1850.0
    # Northeast hills (Meghalaya, Mizoram, Nagaland, Manipur, Assam hills)
    if lat >= 23.0 and lon >= 91.0:
        return 0.78, 22.0, 720.0
    # Western Ghats escarpment (Maharashtra Sahyadri, Karnataka, Kerala, Nilgiris)
    if 8.5 <= lat <= 20.5 and 73.0 <= lon <= 77.2:
        return 0.68, 18.0, 650.0
    # Interior plains & coastal deltas
    return 0.14, 3.0, 120.0


def build_feature_row(obs: dict, lat: float, lon: float, month: int) -> dict:
    rain_24h = float(obs.get("rainfall_24h_mm", 0.0))
    humidity = float(obs.get("humidity_pct", 60.0))
    susc, slope_deg, elev_m = infer_indian_terrain(lat, lon)

    if "elevation_m" in obs:
        elev_m = float(obs["elevation_m"])
    if "slope_proxy_deg" in obs:
        slope_deg = float(obs["slope_proxy_deg"])

    is_monsoon = 1.0 if month in (6, 7, 8, 9, 10) else 0.0

    return {
        "rainfall_24h_mm": rain_24h,
        "humidity_pct": humidity,
        "terrain_susceptibility": float(susc),
        "slope_proxy_deg": float(slope_deg),
        "elevation_m": float(elev_m),
        "is_monsoon": is_monsoon,
        "target_lat": float(lat),
        "target_lon": float(lon),
    }


def build_feature_dataframe(rows: list) -> pd.DataFrame:
    return pd.DataFrame(rows)[FEATURE_COLUMNS].astype(np.float64)
