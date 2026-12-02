"""
Live Real-Time Data Ingestion Service for PDEWS / Darshac
Fetches real-time observations from free, publicly accessible APIs:
1. Open-Meteo: Real-time temperature, wind, gusts, direction, rainfall, 24h precipitation, pressure, humidity
2. Google News India RSS: Breaking 24h IMD / weather / disaster warnings
3. GDACS Live RSS: Active tropical cyclones in the North Indian Ocean
4. Dynamic Map Telemetry & Live Multi-Zone Risk Scoring

Architectural Rule: Built with resilient fallback to local telemetry cache if offline.
"""
import urllib.request
import json
import time
import xml.etree.ElementTree as ET
import logging
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone

logger = logging.getLogger("PDEWS-RealtimeService")

WMO_WEATHER_CODES = {
    0: "Clear sky",
    1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Depositing rime fog",
    51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
    61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain",
    71: "Slight snowfall", 73: "Moderate snowfall", 75: "Heavy snowfall",
    80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers",
    95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail"
}

MONITORED_ZONES = [
    {"name": "Bay of Bengal", "lat": 18.4, "lng": 88.2},
    {"name": "Odisha Coast", "lat": 20.2, "lng": 86.8},
    {"name": "Eastern India", "lat": 23.1, "lng": 84.4},
    {"name": "Kolkata / Delta", "lat": 22.57, "lng": 88.36},
    {"name": "Central India", "lat": 21.2, "lng": 78.1},
    {"name": "Raichur Region", "lat": 16.216, "lng": 77.3566},
    {"name": "Andhra Coast", "lat": 16.8, "lng": 82.25},
    {"name": "Assam / Brahmaputra", "lat": 26.4, "lng": 92.4},
]


def _deg_to_compass(deg: float) -> str:
    dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    ix = round(float(deg) / 45.0) % 8
    return dirs[ix]


class RealtimeDataService:
    def __init__(self, timeout: int = 5):
        self.timeout = timeout
        self.cache_ttl = 300  # 5 minutes cache
        self.weather_cache: Dict[str, Dict[str, Any]] = {}
        self.news_cache: List[Dict[str, Any]] = []
        self.news_cache_ts: float = 0.0
        self.zones_cache: List[Dict[str, Any]] = []
        self.zones_cache_ts: float = 0.0
        self.cyclone_cache: Optional[Dict[str, Any]] = None
        self.cyclone_cache_ts: float = 0.0

    def _parse_open_meteo_payload(self, data: Dict[str, Any]) -> Dict[str, Any]:
        current = data.get("current", {})
        daily = data.get("daily", {})
        daily_rain_list = daily.get("precipitation_sum") or [0.0]
        daily_rain = float(daily_rain_list[0] or 0.0)

        w_code = int(current.get("weather_code", 0) or 0)
        condition = WMO_WEATHER_CODES.get(w_code, "Variable conditions")
        temp = round(float(current.get("temperature_2m", 26.0) or 26.0))
        cur_rain = float(current.get("precipitation", 0.0) or 0.0)
        rain_display = max(cur_rain, daily_rain)
        wind_val = round(float(current.get("wind_speed_10m", 10.0) or 10.0))
        gust_val = round(float(current.get("wind_gusts_10m", wind_val * 1.4) or (wind_val * 1.4)))
        wind_dir_deg = float(current.get("wind_direction_10m", 0.0) or 0.0)
        pressure_val = round(float(current.get("surface_pressure", 1012.0) or 1012.0))
        humidity_val = round(float(current.get("relative_humidity_2m", 60.0) or 60.0))

        return {
            "temperature": temp,
            "condition": condition,
            "horizon": "Live Now",
            "rainfall": f"{round(rain_display, 1)} mm",
            "windSpeed": f"{wind_val} km/h",
            "pressure": f"{pressure_val} hPa",
            "source": "Open-Meteo Live API",
            "timestamp": current.get("time", datetime.now(timezone.utc).isoformat()),
            "raw_rain_mm": cur_rain,
            "daily_rain_mm": daily_rain,
            "raw_wind_kmh": wind_val,
            "wind_gusts_kmh": gust_val,
            "wind_direction_deg": wind_dir_deg,
            "wind_direction": _deg_to_compass(wind_dir_deg),
            "raw_pressure_hpa": pressure_val,
            "humidity_pct": humidity_val,
        }

    def fetch_live_weather(self, lat: float, lon: float) -> Dict[str, Any]:
        """
        Fetches live real-time weather from Open-Meteo API with 5-minute TTL cache.
        """
        cache_key = f"{round(lat, 2)}_{round(lon, 2)}"
        cached = self.weather_cache.get(cache_key)
        if cached and (time.time() - cached.get("_ts", 0)) < self.cache_ttl:
            return cached["data"]

        url = (
            f"https://api.open-meteo.com/v1/forecast?"
            f"latitude={lat}&longitude={lon}&"
            f"current=temperature_2m,relative_humidity_2m,precipitation,weather_code,"
            f"wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure&"
            f"daily=precipitation_sum&forecast_days=1&timezone=auto"
        )
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "PDEWS-System/1.0"})
            with urllib.request.urlopen(req, timeout=self.timeout) as response:
                data = json.loads(response.read().decode("utf-8"))
                result = self._parse_open_meteo_payload(data)
                self.weather_cache[cache_key] = {"_ts": time.time(), "data": result}
                return result
        except Exception as e:
            logger.warning(f"Could not reach live Open-Meteo API ({e}). Using cached or baseline telemetry.")
            if cached:
                return cached["data"]
            return {
                "temperature": 26,
                "condition": "Clear / Offline Fallback",
                "horizon": "Cached Baseline",
                "rainfall": "0.0 mm",
                "windSpeed": "12 km/h",
                "pressure": "1012 hPa",
                "source": "PDEWS Baseline",
                "raw_rain_mm": 0.0,
                "daily_rain_mm": 0.0,
                "raw_wind_kmh": 12.0,
                "wind_gusts_kmh": 18.0,
                "wind_direction": "NE",
                "raw_pressure_hpa": 1012.0,
                "humidity_pct": 60.0,
            }

    def compute_live_risk_score(self, lat: float, lon: float, weather: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Computes a real-time SafetyScore (0-100) and risk level for (lat, lon)
        directly from live Open-Meteo meteorological observations.
        """
        w = weather or self.fetch_live_weather(lat, lon)
        rain_24h = max(float(w.get("daily_rain_mm", 0.0)), float(w.get("raw_rain_mm", 0.0)))
        wind_kmh = float(w.get("raw_wind_kmh", 12.0))
        pressure_hpa = float(w.get("raw_pressure_hpa", 1012.0))
        cond = str(w.get("condition", "")).lower()

        # Meteorological hazard forcing:
        # - Rainfall: 0mm -> 0, 50mm -> ~25, 115mm -> ~55, 200+mm -> 90+
        rain_risk = min(95.0, (rain_24h / 2.1))
        # - Wind: <25km/h -> minimal, 62km/h (Cyclonic storm) -> ~45, 120+km/h -> 95
        wind_risk = min(95.0, max(0.0, (wind_kmh - 15.0) * 0.85))
        # - Pressure drop below 1005 hPa adds cyclonic risk
        pressure_risk = min(40.0, max(0.0, (1005.0 - pressure_hpa) * 1.2))
        # - Thunderstorm / violent showers weather code adds localized hazard
        code_risk = 18.0 if ("thunderstorm" in cond or "violent" in cond) else (8.0 if "heavy" in cond else 0.0)

        dominant_hazard = "cyclone" if (wind_risk + pressure_risk) > rain_risk else "flood"
        if rain_24h < 2.0 and wind_kmh < 25.0 and code_risk == 0.0:
            dominant_hazard = "none"

        combined_risk = min(100.0, max(4.0, max(rain_risk, wind_risk + pressure_risk * 0.5) * 0.75 + min(rain_risk, wind_risk) * 0.25 + code_risk))
        safety_score = round(max(0.0, min(100.0, 100.0 - combined_risk)), 1)

        if combined_risk >= 75.0:
            level = "Critical"
        elif combined_risk >= 50.0:
            level = "High"
        elif combined_risk >= 25.0:
            level = "Moderate"
        else:
            level = "Low"

        return {
            "name": f"Area ({lat:.2f}, {lon:.2f})",
            "lat": lat,
            "lng": lon,
            "score": round(safety_score),
            "level": level,
            "weight": round(combined_risk / 100.0, 2),
            "dominant_hazard": dominant_hazard,
            "source": w.get("source", "Open-Meteo Live API"),
            "live_weather": {
                "temperature": w.get("temperature"),
                "condition": w.get("condition"),
                "rainfall": w.get("rainfall"),
                "windSpeed": w.get("windSpeed"),
                "pressure": w.get("pressure"),
                "raw_rain_mm": w.get("raw_rain_mm", 0.0),
                "daily_rain_mm": w.get("daily_rain_mm", 0.0),
                "raw_wind_kmh": w.get("raw_wind_kmh", 0.0),
                "wind_gusts_kmh": w.get("wind_gusts_kmh", 0.0),
                "wind_direction_deg": w.get("wind_direction_deg", 0.0),
                "wind_direction": w.get("wind_direction", "NE"),
                "raw_pressure_hpa": w.get("raw_pressure_hpa", 1012.0),
                "humidity_pct": w.get("humidity_pct", 60.0),
            },
        }

    def fetch_live_risk_zones(self) -> List[Dict[str, Any]]:
        """
        Fetches batched live weather for all monitored Indian zones in one Open-Meteo call
        and calculates real-time SafetyScores & heatmap weights.
        """
        if self.zones_cache and (time.time() - self.zones_cache_ts) < self.cache_ttl:
            return self.zones_cache

        lats = ",".join(str(z["lat"]) for z in MONITORED_ZONES)
        lons = ",".join(str(z["lng"]) for z in MONITORED_ZONES)
        url = (
            f"https://api.open-meteo.com/v1/forecast?"
            f"latitude={lats}&longitude={lons}&"
            f"current=temperature_2m,relative_humidity_2m,precipitation,weather_code,"
            f"wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure&"
            f"daily=precipitation_sum&forecast_days=1&timezone=auto"
        )
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "PDEWS-System/1.0"})
            with urllib.request.urlopen(req, timeout=self.timeout) as response:
                payload = json.loads(response.read().decode("utf-8"))
                items = payload if isinstance(payload, list) else [payload]
                zones_out = []
                for idx, zone_meta in enumerate(MONITORED_ZONES):
                    raw_item = items[idx] if idx < len(items) else items[0]
                    w = self._parse_open_meteo_payload(raw_item)
                    scored = self.compute_live_risk_score(zone_meta["lat"], zone_meta["lng"], weather=w)
                    scored["name"] = zone_meta["name"]
                    zones_out.append(scored)
                self.zones_cache = zones_out
                self.zones_cache_ts = time.time()
                return zones_out
        except Exception as e:
            logger.warning(f"Could not fetch batched live risk zones ({e}).")
            if self.zones_cache:
                return self.zones_cache
            return [
                {
                    "name": z["name"],
                    "lat": z["lat"],
                    "lng": z["lng"],
                    "score": 88,
                    "level": "Low",
                    "weight": 0.12,
                    "source": "PDEWS Baseline",
                }
                for z in MONITORED_ZONES
            ]

    def fetch_live_news(self) -> List[Dict[str, Any]]:
        """
        Fetches breaking 24h disaster and weather warnings across India via live Google News feed.
        """
        if self.news_cache and (time.time() - self.news_cache_ts) < self.cache_ttl:
            return self.news_cache

        url = "https://news.google.com/rss/search?q=when:24h+IMD+cyclone+OR+flood+OR+weather+warning+India&hl=en-IN&gl=IN&ceid=IN:en"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
            with urllib.request.urlopen(req, timeout=self.timeout) as response:
                root = ET.fromstring(response.read())
                items = root.findall(".//item")
                parsed_news = []
                idx = 1
                for item in items[:8]:
                    title = item.find("title").text if item.find("title") is not None else "Disaster Advisory"
                    source_elem = item.find("source")
                    source = source_elem.text if source_elem is not None else "IMD Weather Desk"
                    pub_date = item.find("pubDate").text if item.find("pubDate") is not None else "Just now"

                    title_lower = title.lower()
                    if "cyclone" in title_lower or "storm" in title_lower or "wind" in title_lower:
                        cat = "Cyclone"
                        img = "https://images.unsplash.com/photo-1527482797697-8795b05a13fe?auto=format&fit=crop&w=360&q=80"
                    elif "flood" in title_lower or "river" in title_lower or "water" in title_lower:
                        cat = "Flood"
                        img = "https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=360&q=80"
                    elif "rain" in title_lower or "monsoon" in title_lower:
                        cat = "Rainfall"
                        img = "https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=360&q=80"
                    elif "landslide" in title_lower:
                        cat = "Landslide"
                        img = "https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=360&q=80"
                    else:
                        cat = "Meteorology"
                        img = "https://images.unsplash.com/photo-1433863448220-78aaa064ff47?auto=format&fit=crop&w=360&q=80"

                    clean_headline = title.split(" - ")[0]
                    parsed_news.append({
                        "id": idx,
                        "type": cat,
                        "headline": clean_headline,
                        "source": source,
                        "time": pub_date.split(" +")[0] if " +" in pub_date else pub_date,
                        "image": img,
                        "summary": clean_headline
                    })
                    idx += 1

                if parsed_news:
                    self.news_cache = parsed_news
                    self.news_cache_ts = time.time()
                    return parsed_news
        except Exception as e:
            logger.warning(f"Live news RSS error ({e}).")

        if self.news_cache:
            return self.news_cache

        return [
            {
                "id": 1, "type": "Meteorology",
                "headline": "IMD Regional Weather Monitoring Active Across India",
                "source": "IMD Weather Warning", "time": "Live",
                "image": "https://images.unsplash.com/photo-1433863448220-78aaa064ff47?auto=format&fit=crop&w=360&q=80",
                "summary": "Real-time meteorological feeds are active."
            }
        ]

    def fetch_live_active_alert(self) -> Dict[str, Any]:
        """
        Dynamically derives the active top disaster alert banner from real-time news & weather telemetry.
        """
        news = self.fetch_live_news()
        cyclone_or_flood = [n for n in news if n.get("type") in ["Cyclone", "Flood", "Rainfall"]]
        top_hazard = cyclone_or_flood[0] if cyclone_or_flood else (news[0] if news else None)

        if top_hazard:
            return {
                "active": True,
                "title": f"Live Alert: {top_hazard['type']}",
                "description": top_hazard["headline"],
                "location": "India Regional Feed",
                "level": "High" if top_hazard["type"] in ["Cyclone", "Flood"] else "Moderate",
                "updated": top_hazard.get("time", "Live Now")
            }

        return {
            "active": False,
            "title": "No active alerts",
            "description": "No severe disaster warnings reported in the live regional feed.",
            "location": "India",
            "level": "Low",
            "updated": "Live Feed"
        }

    def fetch_live_cyclone_status(self) -> Dict[str, Any]:
        """
        Checks GDACS live RSS for active Tropical Cyclones (TC) in the North Indian Ocean.
        Returns active=False cleanly when no cyclonic storm is currently active.
        """
        if self.cyclone_cache is not None and (time.time() - self.cyclone_cache_ts) < self.cache_ttl:
            return self.cyclone_cache

        url = "https://www.gdacs.org/xml/rss.xml"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "PDEWS-System/1.0"})
            with urllib.request.urlopen(req, timeout=self.timeout) as response:
                root = ET.fromstring(response.read())
                ns = {
                    "gdacs": "http://www.gdacs.org",
                    "geo": "http://www.w3.org/2003/01/geo/wgs84_pos#"
                }
                for item in root.findall(".//item"):
                    ev_type = item.find("gdacs:eventtype", ns)
                    if ev_type is not None and ev_type.text == "TC":
                        lat_el = item.find("geo:lat", ns)
                        lon_el = item.find("geo:long", ns)
                        if lat_el is not None and lon_el is not None:
                            lat_v = float(lat_el.text)
                            lon_v = float(lon_el.text)
                            # North Indian Ocean bounding box
                            if 4.0 <= lat_v <= 30.0 and 50.0 <= lon_v <= 100.0:
                                title = item.find("title").text if item.find("title") is not None else "Active Cyclone"
                                alert_lvl = item.find("gdacs:alertlevel", ns)
                                res = {
                                    "active": True,
                                    "name": title,
                                    "category": f"GDACS {alert_lvl.text if alert_lvl is not None else 'Active'} Tropical Cyclone",
                                    "source": "GDACS Live RSS",
                                    "current": {"lat": lat_v, "lng": lon_v, "time": "Live GDACS"},
                                    "observed": [{"lat": lat_v, "lng": lon_v, "time": "Live"}],
                                    "path": []
                                }
                                self.cyclone_cache = res
                                self.cyclone_cache_ts = time.time()
                                return res
        except Exception as e:
            logger.warning(f"GDACS cyclone RSS check failed ({e}).")

        res = {
            "active": False,
            "name": None,
            "status": "No active cyclonic storm in the North Indian Ocean",
            "source": "GDACS Live RSS"
        }
        self.cyclone_cache = res
        self.cyclone_cache_ts = time.time()
        return res

    def fetch_live_layer_data(self, layer: str, lat: float = 16.216, lon: float = 77.356) -> Optional[Dict[str, Any]]:
        """
        Returns dynamic real-time layer observations for the interactive map based on live Open-Meteo feeds.
        """
        w = self.fetch_live_weather(lat, lon)
        now_str = f"Live ({w.get('timestamp', 'Just now')})"
        loc_str = f"{round(lat, 2)}°N, {round(lon, 2)}°E"
        daily_rain = float(w.get("daily_rain_mm", 0.0))
        pressure_val = float(w.get("raw_pressure_hpa", 1012.0))

        if layer in ["Risk Zones", "Cyclone"]:
            cyclone_status = self.fetch_live_cyclone_status()
            return {
                "windSpeed": w.get("windSpeed", "12 km/h"),
                "pressure": w.get("pressure", "1012 hPa"),
                "status": cyclone_status.get("name") or "No active cyclone nearby",
                "location": loc_str,
                "lastUpdated": now_str
            }
        elif layer == "Rainfall":
            return {
                "rainfall": f"{round(daily_rain, 1)} mm / 24h",
                "intensity": w.get("condition", "Clear sky"),
                "location": loc_str,
                "lastUpdated": now_str
            }
        elif layer == "Flood":
            flood_lvl = "Warning" if daily_rain >= 100 else ("Watch" if daily_rain >= 35 else "Normal")
            return {
                "affectedArea": f"Local Basin ({loc_str})",
                "alertLevel": flood_lvl,
                "rainfall": f"{round(daily_rain, 1)} mm / 24h",
                "location": loc_str,
                "lastUpdated": now_str
            }
        elif layer == "Wind":
            return {
                "windSpeed": w.get("windSpeed", "12 km/h"),
                "gusts": f"{w.get('wind_gusts_kmh', 18)} km/h",
                "direction": w.get("wind_direction", "NE"),
                "location": loc_str,
                "lastUpdated": now_str
            }
        elif layer == "Pressure":
            trend = "Low / Falling" if pressure_val < 1002 else ("High / Steady" if pressure_val >= 1012 else "Normal")
            return {
                "pressure": w.get("pressure", "1012 hPa"),
                "trend": trend,
                "location": loc_str,
                "lastUpdated": now_str
            }
        return None


realtime_service = RealtimeDataService()
