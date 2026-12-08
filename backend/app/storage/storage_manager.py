"""
PDEWS Data Persistence & Storage Manager
Architectural Role: Member 2 (Himanshu Shukla) - Database and Monitoring
Stores all risk assessments, disaster simulations, and automated notification dispatches.
Persists to local SQLite database: backend/data/pdews_records.db
And mirrors to human-readable audit JSON files: backend/data/simulation_history.json
"""

import os
import sqlite3
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, List, Optional

# Base directory for data storage
BASE_DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data"
BASE_DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = BASE_DATA_DIR / "pdews_records.db"
SIM_JSON_PATH = BASE_DATA_DIR / "simulation_history.json"
NOTIFICATION_JSON_PATH = BASE_DATA_DIR / "notification_history.json"


class StorageManager:
    def __init__(self, db_path: Optional[Path] = None):
        self.db_path = db_path or DB_PATH
        self._init_sqlite()

    def _get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_sqlite(self):
        """Initializes tables matching Member 2's core schema."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            # Table 1: Risk Assessments
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS risk_assessments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    region_name TEXT NOT NULL,
                    latitude REAL NOT NULL,
                    longitude REAL NOT NULL,
                    rainfall_24h_mm REAL,
                    wind_speed_kmh REAL,
                    safety_score REAL NOT NULL,
                    risk_classification TEXT NOT NULL,
                    advisory TEXT,
                    automated_notification_triggered INTEGER NOT NULL
                )
            """)
            # Table 2: Interactive Simulation Runs
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS simulation_records (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    scenario_name TEXT,
                    location_name TEXT NOT NULL,
                    latitude REAL NOT NULL,
                    longitude REAL NOT NULL,
                    rainfall_24h_mm REAL NOT NULL,
                    wind_speed_kmh REAL NOT NULL,
                    pressure_hpa REAL NOT NULL,
                    river_gauge_m REAL NOT NULL,
                    settlement_type TEXT,
                    drainage_condition TEXT,
                    safety_score REAL NOT NULL,
                    combined_risk_score REAL NOT NULL,
                    risk_level TEXT NOT NULL,
                    dominant_hazard TEXT NOT NULL,
                    evacuation_urgency TEXT,
                    advisory TEXT,
                    automated_notification_triggered INTEGER NOT NULL
                )
            """)
            # Table 3: Dispatched Emergency Notifications
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS dispatched_notifications (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    channel TEXT NOT NULL,
                    recipient TEXT NOT NULL,
                    recipient_name TEXT,
                    risk_level TEXT NOT NULL,
                    region TEXT NOT NULL,
                    safety_score REAL NOT NULL,
                    message TEXT NOT NULL,
                    status TEXT NOT NULL
                )
            """)
            # Table 4: User Profile Store (JSON blob keyed by profile id)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS user_profile_store (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    updated_at TEXT NOT NULL,
                    profile_json TEXT NOT NULL
                )
            """)
            # Table 4b: Per-user Cloud Profile & Emergency Store
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS user_profiles_cloud (
                    user_key TEXT PRIMARY KEY,
                    updated_at TEXT NOT NULL,
                    profile_json TEXT NOT NULL
                )
            """)
            # Table 5: Support / Contact Messages
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS support_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    sender_name TEXT,
                    message TEXT NOT NULL
                )
            """)
            conn.commit()

    def save_risk_assessment(self, record: Dict[str, Any]) -> int:
        ts = record.get("timestamp") or datetime.now(timezone.utc).isoformat()
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO risk_assessments (
                    timestamp, region_name, latitude, longitude,
                    rainfall_24h_mm, wind_speed_kmh, safety_score,
                    risk_classification, advisory, automated_notification_triggered
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                ts,
                record.get("region_name", "Unknown"),
                float(record.get("latitude", 0.0)),
                float(record.get("longitude", 0.0)),
                float(record.get("rainfall_24h_mm", 0.0)) if record.get("rainfall_24h_mm") is not None else None,
                float(record.get("wind_speed_kmh", 0.0)) if record.get("wind_speed_kmh") is not None else None,
                float(record.get("safety_score", 0.0)),
                record.get("risk_classification", "Moderate"),
                record.get("advisory", ""),
                1 if record.get("automated_notification_triggered") else 0
            ))
            conn.commit()
            return cursor.lastrowid

    def get_support_messages(self, limit: int = 50) -> List[Dict[str, Any]]:
        clamped = max(1, min(200, int(limit or 50)))
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT id, timestamp, sender_name, message
                FROM support_messages
                ORDER BY id DESC
                LIMIT ?
            """, (clamped,))
            rows = cursor.fetchall()
            return [
                {"id": r[0], "timestamp": r[1], "sender_name": r[2], "message": r[3]}
                for r in rows
            ]

    def save_simulation(self, record: Dict[str, Any]) -> int:
        ts = datetime.now(timezone.utc).isoformat()
        loc = record.get("location", {})
        inp = record.get("inputs", {})

        loc_name = loc.get("name") or record.get("location_name") or "Custom Area"
        lat = float(loc.get("latitude") or loc.get("lat") or inp.get("latitude") or 0.0)
        lon = float(loc.get("longitude") or loc.get("lon") or inp.get("longitude") or 0.0)

        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO simulation_records (
                    timestamp, scenario_name, location_name, latitude, longitude,
                    rainfall_24h_mm, wind_speed_kmh, pressure_hpa, river_gauge_m,
                    settlement_type, drainage_condition, safety_score,
                    combined_risk_score, risk_level, dominant_hazard,
                    evacuation_urgency, advisory, automated_notification_triggered
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                ts,
                record.get("scenario_name", "Interactive Simulation"),
                loc_name,
                lat,
                lon,
                float(inp.get("rainfall_24h_mm", 0.0)),
                float(inp.get("wind_speed_kmh", 0.0)),
                float(inp.get("pressure_hpa", 1010.0)),
                float(inp.get("river_gauge_above_danger_m", 0.0)),
                inp.get("settlement_type", "urban"),
                inp.get("drainage_condition", "average"),
                float(record.get("safety_score", 0.0)),
                float(record.get("combined_risk_score", 0.0)),
                record.get("risk_level", "Moderate"),
                record.get("dominant_hazard", "flood"),
                record.get("evacuation_urgency", "MONITOR"),
                record.get("advisory", ""),
                1 if record.get("automated_notification_triggered") else 0
            ))
            conn.commit()
            row_id = cursor.lastrowid

        # Also append to human-readable JSON history file
        self._append_json(SIM_JSON_PATH, {
            "id": row_id,
            "timestamp": ts,
            "scenario": record.get("scenario_name"),
            "location": {"name": loc_name, "lat": lat, "lon": lon},
            "inputs": inp,
            "results": {
                "safety_score": record.get("safety_score"),
                "combined_risk_score": record.get("combined_risk_score"),
                "risk_level": record.get("risk_level"),
                "dominant_hazard": record.get("dominant_hazard"),
                "automated_notification_triggered": record.get("automated_notification_triggered")
            }
        })
        return row_id

    def save_notification(self, notif: Dict[str, Any]) -> int:
        ts = notif.get("timestamp") or datetime.now(timezone.utc).isoformat()
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO dispatched_notifications (
                    timestamp, channel, recipient, recipient_name,
                    risk_level, region, safety_score, message, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                ts,
                notif.get("channel", "SMS"),
                notif.get("recipient", ""),
                notif.get("recipient_name", ""),
                notif.get("risk_level", "High"),
                notif.get("region", ""),
                float(notif.get("safety_score", 0.0)),
                notif.get("message", ""),
                notif.get("status", "DELIVERED")
            ))
            conn.commit()
            row_id = cursor.lastrowid

        self._append_json(NOTIFICATION_JSON_PATH, notif)
        return row_id

    def save_profile(self, profile_data: Dict[str, Any], user_key: str = "default") -> None:
        ts = datetime.now(timezone.utc).isoformat()
        clean_key = (user_key or "default").strip().lower() or "default"
        payload_json = json.dumps(profile_data)
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO user_profiles_cloud (user_key, updated_at, profile_json)
                VALUES (?, ?, ?)
                ON CONFLICT(user_key) DO UPDATE SET
                    updated_at = excluded.updated_at,
                    profile_json = excluded.profile_json
            """, (clean_key, ts, payload_json))
            if clean_key == "default":
                cursor.execute("""
                    INSERT INTO user_profile_store (id, updated_at, profile_json)
                    VALUES (1, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        profile_json = excluded.profile_json
                """, (ts, payload_json))
            conn.commit()

    def load_profile(self, user_key: str = "default") -> Optional[Dict[str, Any]]:
        clean_key = (user_key or "default").strip().lower() or "default"
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT profile_json FROM user_profiles_cloud WHERE user_key = ?", (clean_key,))
            row = cursor.fetchone()
            if not row and clean_key == "default":
                cursor.execute("SELECT profile_json FROM user_profile_store WHERE id = 1")
                row = cursor.fetchone()
            if row and row[0]:
                try:
                    return json.loads(row[0])
                except Exception:
                    return None
        return None

    def save_support_message(self, message: str, sender_name: str = "") -> int:
        ts = datetime.now(timezone.utc).isoformat()
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO support_messages (timestamp, sender_name, message)
                VALUES (?, ?, ?)
            """, (ts, sender_name, message))
            conn.commit()
            return cursor.lastrowid

    def _append_json(self, file_path: Path, item: Dict[str, Any]):
        try:
            data = []
            if file_path.exists():
                try:
                    with open(file_path, "r", encoding="utf-8") as f:
                        data = json.load(f)
                except Exception:
                    data = []
            data.append(item)
            # Keep latest 500 records
            if len(data) > 500:
                data = data[-500:]
            with open(file_path, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
        except Exception:
            pass

    def get_storage_status(self) -> Dict[str, Any]:
        """Provides transparency on where all PDEWS data is physically stored."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT COUNT(*) FROM risk_assessments")
            risk_count = cursor.fetchone()[0]

            cursor.execute("SELECT COUNT(*) FROM simulation_records")
            sim_count = cursor.fetchone()[0]

            cursor.execute("SELECT COUNT(*) FROM dispatched_notifications")
            notif_count = cursor.fetchone()[0]

        db_size_bytes = self.db_path.stat().st_size if self.db_path.exists() else 0
        json_size_bytes = SIM_JSON_PATH.stat().st_size if SIM_JSON_PATH.exists() else 0

        return {
            "status": "active",
            "storage_type": "SQLite3 + Mirror JSON Audit Logs",
            "database_file": str(self.db_path.resolve()),
            "database_size_kb": round(db_size_bytes / 1024, 2),
            "json_audit_file": str(SIM_JSON_PATH.resolve()),
            "json_audit_size_kb": round(json_size_bytes / 1024, 2),
            "tables": {
                "risk_assessments": {"count": risk_count, "description": "Quick location risk assessments"},
                "simulation_records": {"count": sim_count, "description": "Interactive what-if disaster simulations"},
                "dispatched_notifications": {"count": notif_count, "description": "Automated alert dispatches (Zero authority approval)"}
            }
        }

    def get_recent_simulations(self, limit: int = 10) -> List[Dict[str, Any]]:
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT * FROM simulation_records
                ORDER BY id DESC LIMIT ?
            """, (limit,))
            return [dict(row) for row in cursor.fetchall()]

    def get_recent_risk_assessments(self, limit: int = 10) -> List[Dict[str, Any]]:
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT * FROM risk_assessments
                ORDER BY id DESC LIMIT ?
            """, (limit,))
            return [dict(row) for row in cursor.fetchall()]


# Global singleton instance
storage_manager = StorageManager()
