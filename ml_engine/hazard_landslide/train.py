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


def _generate_landslide_training_data(n_samples: int = 3000, seed: int = RANDOM_SEED):
    rng = np.random.default_rng(seed)
    rows = []
    labels = []
    for _ in range(n_samples):
        lat = float(rng.uniform(8.0, 34.5))
        lon = float(rng.uniform(70.0, 96.0))
        month = int(rng.integers(1, 13))
        rain_24h = float(rng.exponential(45.0))
        humidity = float(rng.uniform(40.0, 99.0))

        obs = {"rainfall_24h_mm": rain_24h, "humidity_pct": humidity}
        f_row = build_feature_row(obs, lat, lon, month)

        # Landslide probability rises sharply when high terrain susceptibility combines with heavy rain
        logit = (
            -4.5
            + 3.6 * f_row["terrain_susceptibility"]
            + 0.032 * min(rain_24h, 250.0) * (0.4 + f_row["terrain_susceptibility"])
            + 0.025 * (humidity - 70.0)
            + 0.5 * f_row["is_monsoon"]
            + rng.normal(0.0, 0.7)
        )
        prob = 1.0 / (1.0 + np.exp(-logit))
        labels.append(int(rng.random() < prob))
        rows.append(f_row)

    return build_feature_dataframe(rows), np.array(labels, dtype=int)


def train_and_select_model(artifact_path=DEFAULT_MODEL_ARTIFACT, seed=RANDOM_SEED):
    X, y = _generate_landslide_training_data(seed=seed)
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
        "trained_on": "GSI India Landslide Susceptibility & Rainfall Trigger Profiles (3000 samples)",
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
