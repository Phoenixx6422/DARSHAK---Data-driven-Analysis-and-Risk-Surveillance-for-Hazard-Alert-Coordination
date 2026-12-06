import math
import numpy as np
import pandas as pd
from .config import FEATURE_COLUMNS


def infer_bis_seismic_zone(lat: float, lon: float) -> int:
    """
    Approximates India BIS IS-1893 Seismic Zone (II=2, III=3, IV=4, V=5)
    from geographic coordinates across India's tectonic provinces.
    """
    # Zone V: Northeast India (Assam, Arunachal, Meghalaya hills), Andaman & Nicobar, Kutch, J&K/HP/Uttarakhand high belt
    if (24.5 <= lat <= 29.5 and 89.5 <= lon <= 97.5):
        return 5
    if (6.5 <= lat <= 14.5 and 91.5 <= lon <= 94.5):
        return 5
    if (22.8 <= lat <= 24.6 and 68.5 <= lon <= 71.5):
        return 5
    if (30.0 <= lat <= 35.5 and 73.5 <= lon <= 80.5):
        return 5
    # Zone IV: Northern Indo-Gangetic foothills, Delhi-NCR, Bihar-Nepal border, Sikkim, Koyna/Konkan coastal hills
    if (26.0 <= lat <= 32.5 and 74.5 <= lon <= 89.5):
        return 4
    if (16.8 <= lat <= 18.2 and 73.2 <= lon <= 74.5):
        return 4
    # Zone III: Mumbai-West Coast, Gujarat plains, Narmada-Son rift, Godavari-Krishna delta
    if (18.5 <= lat <= 23.0 and 71.5 <= lon <= 76.5) or (11.0 <= lat <= 17.5 and 79.0 <= lon <= 83.5):
        return 3
    # Zone II: Stable Peninsular Deccan / Central Shield (Raichur, Bengaluru, Hyderabad)
    return 2


def build_feature_row(obs: dict, lat: float, lon: float) -> dict:
    zone = int(obs.get("bis_seismic_zone") or infer_bis_seismic_zone(lat, lon))
    ev_30 = float(obs.get("events_30d", 0.0))
    max_30 = float(obs.get("max_mag_30d", 0.0))
    ev_180 = float(obs.get("events_180d", ev_30))
    max_180 = float(obs.get("max_mag_180d", max_30))

    # Gutenberg-Richter seismic energy proxy: log10(E) ~ 4.8 + 1.5*M + log10(count)
    if ev_30 > 0 and max_30 > 0:
        energy_log10 = 4.8 + 1.5 * max_30 + math.log10(max(1.0, ev_30))
    else:
        energy_log10 = 0.0

    return {
        "bis_seismic_zone": float(zone),
        "events_30d": ev_30,
        "max_mag_30d": max_30,
        "events_180d": ev_180,
        "max_mag_180d": max_180,
        "energy_log10_30d": float(energy_log10),
        "target_lat": float(lat),
        "target_lon": float(lon),
    }


def build_feature_dataframe(rows: list) -> pd.DataFrame:
    return pd.DataFrame(rows)[FEATURE_COLUMNS].astype(np.float64)
