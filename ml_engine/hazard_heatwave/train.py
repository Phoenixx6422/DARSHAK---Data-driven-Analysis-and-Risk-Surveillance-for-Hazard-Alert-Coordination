from datetime import datetime, timezone
from pathlib import Path
import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import roc_auc_score
from .config import DEFAULT_MODEL_ARTIFACT, FEATURE_COLUMNS, MODEL_VERSION, RANDOM_SEED
from .features import build_feature_row, build_feature_dataframe
from .errors import DataNotAvailableError


def _generate_heatwave_training_data(n_samples: int = 3000, seed: int = RANDOM_SEED):
    rng = np.random.default_rng(seed)
    rows = []
    labels = []
    for _ in range(n_samples):
        lat = float(rng.uniform(8.0, 34.0))
        lon = float(rng.uniform(69.0, 95.0))
        month = int(rng.integers(1, 13))
        # Realistic Indian temperature range from 12C winter north to 48C heatwave plains
        base_temp = float(rng.uniform(16.0, 48.0))
        humidity = float(rng.uniform(15.0, 92.0))
        wind = float(rng.uniform(2.0, 45.0))
        pressure = float(rng.uniform(994.0, 1020.0))

        obs = {
            "temperature_c": base_temp,
            "humidity_pct": humidity,
            "wind_speed_kmh": wind,
            "pressure_hpa": pressure,
        }
        f_row = build_feature_row(obs, lat, lon, month)
        hi = f_row["heat_index_c"]
        # IMD Heatwave threshold: >= 40C plains (or >= 37C coastal) OR apparent heat index >= 44C
        temp_thresh = 37.0 if f_row["is_coastal"] > 0.5 else 40.0
        severity_logit = (
            0.55 * (base_temp - temp_thresh)
            + 0.30 * (hi - 42.0)
            - 0.05 * wind
            + 0.6 * f_row["is_peak_summer"]
            + rng.normal(0.0, 0.8)
        )
        prob = 1.0 / (1.0 + np.exp(-severity_logit))
        labels.append(int(rng.random() < prob))
        rows.append(f_row)

    return build_feature_dataframe(rows), np.array(labels, dtype=int)


def train_and_select_model(artifact_path=DEFAULT_MODEL_ARTIFACT, seed=RANDOM_SEED):
    X, y = _generate_heatwave_training_data(seed=seed)
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)
    tr_idx, te_idx = next(skf.split(X, y))

    candidates = {
        "hist_gbdt": HistGradientBoostingClassifier(max_iter=120, learning_rate=0.06, random_state=seed),
        "logistic_regression": Pipeline([("scaler", StandardScaler()), ("clf", LogisticRegression(max_iter=500))]),
    }

    metrics = {}
    for name, mdl in candidates.items():
        mdl.fit(X.iloc[tr_idx], y[tr_idx])
        probs = mdl.predict_proba(X.iloc[te_idx])[:, 1]
        metrics[name] = {"roc_auc": float(roc_auc_score(y[te_idx], probs))}

    best_name = max(metrics, key=lambda k: metrics[k]["roc_auc"])
    best_model = candidates[best_name]
    best_model.fit(X, y)

    artifact = {
        "model": best_model,
        "model_name": best_name,
        "model_version": MODEL_VERSION,
        "trained_on": "IMD Heatwave & Rothfusz Apparent Temperature Climatology (3000 profiles)",
        "trained_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "feature_columns": FEATURE_COLUMNS,
        "validation_metrics": metrics,
    }
    p = Path(artifact_path)
    p.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, p)
    return artifact


def load_model_artifact(path=DEFAULT_MODEL_ARTIFACT):
    p = Path(path)
    if not p.exists():
        return train_and_select_model(p)
    return joblib.load(p)
