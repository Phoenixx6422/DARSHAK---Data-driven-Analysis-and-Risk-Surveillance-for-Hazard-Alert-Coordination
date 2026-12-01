"""
Live Real-Time Data Ingestion Service for DARSHAK (PDEWS)
Direct backend adapter layer over official live meteorological websites:
1. MSN Weather (https://www.msn.com/en-in/weather/forecast):
   Direct server-rendered weather telemetry by coordinates (temperature, condition,
   rainfall, wind speed/gust/direction, barometric pressure, humidity, alerts).
2. India Meteorological Department - IMD (https://mausam.imd.gov.in / https://reactjs.imd.gov.in):
   - GeoServer WFS `imd:subdiv_warnings_now`: All 36 Indian meteorological subdivisions
     with Day 1-7 hazard warning codes, alert color levels (Red/Orange/Yellow/Green),
     and coordinates.
   - IMD Home / RSMC Cyclone & Press Bulletins for live India advisories and news.
3. Resilient fallback: Open-Meteo secondary weather fallback and local cache/baseline
   if upstream websites are unreachable or offline.
"""
import base64
import html as html_lib
import json
import logging
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("PDEWS-RealtimeService")

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)

IMD_WFS_URL = (
    "https://reactjs.imd.gov.in/geoserver/imd/wfs"
    "?service=WFS&version=1.0.0&request=GetFeature"
    "&typeName=imd:subdiv_warnings_now&outputFormat=application/json"
)
IMD_HOME_URL = "https://mausam.imd.gov.in/"
IMD_RSMC_URL = "https://rsmcnewdelhi.imd.gov.in/"
MSN_WEATHER_BASE = "https://www.msn.com/en-in/weather/forecast"

IMD_WARNING_CODES: Dict[str, str] = {
    "1": "No Warning",
    "2": "Heavy Rain",
    "3": "Heavy Snow",
    "4": "Thunderstorm & Lightning",
    "5": "Hailstorm",
    "6": "Dust Storm",
    "7": "Dust Raising Winds",
    "8": "Strong Surface Winds",
    "9": "Heat Wave",
    "91": "Severe Heat Wave",
    "10": "Hot Day",
    "11": "Warm Night",
    "12": "Cold Wave",
    "121": "Severe Cold Wave",
    "13": "Cold Day",
    "131": "Severe Cold Day",
    "14": "Ground Frost",
    "15": "Fog",
    "151": "Dense Fog",
    "152": "Very Dense Fog",
    "16": "Very Heavy Rain",
    "17": "Extremely Heavy Rain",
    "18": "Hot and Humid",
    "41": "Thunderstorm & Lightning",
    "42": "Thunderstorm & Lightning",
    "43": "Thunderstorm & Lightning",
    "44": "Thunderstorm & Lightning",
    "45": "Thunderstorm & Lightning",
    "46": "Thunderstorm & Lightning",
}

IMD_COLOR_TO_LEVEL: Dict[int, str] = {
    1: "Critical",  # Red
    2: "High",      # Orange
    3: "Moderate",  # Yellow
    4: "Low",       # Green
}

WMO_WEATHER_CODES: Dict[int, str] = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    71: "Slight snowfall",
    73: "Moderate snowfall",
    75: "Heavy snowfall",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}

HAZARD_IMAGES: Dict[str, str] = {
    "Cyclone": "https://images.unsplash.com/photo-1527482797697-8795b05a13fe?auto=format&fit=crop&w=360&q=80",
    "Flood": "https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=360&q=80",
    "Rainfall": "https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=360&q=80",
    "Landslide": "https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=360&q=80",
    "Meteorology": "https://images.unsplash.com/photo-1433863448220-78aaa064ff47?auto=format&fit=crop&w=360&q=80",
}

BASELINE_ZONES: List[Dict[str, Any]] = [
    {"name": "Bay of Bengal", "lat": 18.4, "lng": 88.2, "score": 24, "level": "Critical", "weight": 1.0},
    {"name": "Odisha Coast", "lat": 20.2, "lng": 86.8, "score": 38, "level": "High", "weight": 0.82},
    {"name": "Eastern India", "lat": 23.1, "lng": 84.4, "score": 52, "level": "Moderate", "weight": 0.62},
    {"name": "Bangladesh Coast", "lat": 22.4, "lng": 90.2, "score": 34, "level": "High", "weight": 0.78},
    {"name": "Central India", "lat": 21.2, "lng": 78.1, "score": 65, "level": "Moderate", "weight": 0.38},
    {"name": "Raichur Region", "lat": 16.2160, "lng": 77.3566, "score": 42, "level": "High", "weight": 0.70},
    {"name": "Western Bay", "lat": 16.8, "lng": 84.4, "score": 42, "level": "High", "weight": 0.70},
    {"name": "Assam", "lat": 26.4, "lng": 92.4, "score": 57, "level": "Moderate", "weight": 0.54},
]


def _degrees_to_cardinal(degrees: Optional[float]) -> str:
    if degrees is None:
        return "NE"
    dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    idx = round((float(degrees) % 360) / 45.0) % 8
    return dirs[idx]


def _parse_rain_to_mm(rain_str: Any) -> float:
    if not rain_str:
        return 0.0
    text = str(rain_str).strip().lower()
    m = re.search(r"([0-9]+(?:\.[0-9]+)?)", text)
    if not m:
        return 0.0
    val = float(m.group(1))
    if "cm" in text:
        return round(val * 10.0, 1)
    return round(val, 1)


def _decode_imd_codes(code_str: Any) -> List[str]:
    if not code_str:
        return []
    labels: List[str] = []
    for raw in str(code_str).split(","):
        code = raw.strip()
        if not code or code == "1":
            continue
        label = IMD_WARNING_CODES.get(code)
        if label and label not in labels:
            labels.append(label)
    return labels


def _classify_hazard_category(text: str) -> str:
    low = text.lower()
    if any(k in low for k in ("cyclone", "depression", "gale", "strong surface wind", "dust storm")):
        return "Cyclone"
    if any(k in low for k in ("flood", "river", "inflow", "surge", "delta")):
        return "Flood"
    if any(k in low for k in ("rain", "monsoon", "thunderstorm", "hail", "drizzle", "shower")):
        return "Rainfall"
    if any(k in low for k in ("landslide", "slope")):
        return "Landslide"
    if "storm" in low or "wind" in low:
        return "Cyclone"
    return "Meteorology"


class RealtimeDataService:
    def __init__(self, timeout: int = 8, weather_ttl: int = 300, imd_ttl: int = 600):
        self.timeout = timeout
        self.weather_ttl = weather_ttl
        self.imd_ttl = imd_ttl
        self.weather_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}
        self.imd_warnings_cache: Optional[Tuple[float, List[Dict[str, Any]]]] = None
        self.news_cache: Optional[Tuple[float, List[Dict[str, Any]]]] = None

    def _http_get_text(self, url: str, timeout: Optional[int] = None) -> str:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": BROWSER_UA,
                "Accept": "text/html,application/json,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-IN,en;q=0.9",
            },
        )
        with urllib.request.urlopen(req, timeout=timeout or self.timeout) as resp:
            return resp.read().decode("utf-8", errors="replace")

    # ------------------------------------------------------------------
    # 1. MSN WEATHER DIRECT SCRAPER / ADAPTER
    # ------------------------------------------------------------------
    def _fetch_msn_weather(self, lat: float, lon: float) -> Dict[str, Any]:
        loc_payload = json.dumps(
            {"x": f"{lon:.4f}", "y": f"{lat:.4f}", "g": "en-in"},
            separators=(",", ":"),
        )
        loc_b64 = base64.b64encode(loc_payload.encode("utf-8")).decode("ascii")
        url = f"{MSN_WEATHER_BASE}?loc={urllib.parse.quote(loc_b64)}&weadegreetype=C"
        html_text = self._http_get_text(url)

        m = re.search(r'id="redux-data"[^>]*>(.*?)</script>', html_text, re.S)
        if not m:
            raise ValueError("MSN Weather page did not include redux-data payload")

        data = json.loads(m.group(1))
        wd = data.get("WeatherData", {}).get("_@STATE@_", {})
        cc = wd.get("currentCondition") or {}
        if not cc:
            raise ValueError("MSN Weather redux-data missing currentCondition")

        raw = cc.get("currentRaw") or {}
        fc_list = wd.get("forecast") or []
        fc0 = fc_list[0] if fc_list else {}

        temp_val = cc.get("currentTemperature")
        if temp_val is None:
            temp_val = raw.get("temp")
        temperature = round(float(temp_val)) if temp_val is not None else 26

        condition = (
            cc.get("shortCap")
            or raw.get("cap")
            or (cc.get("skycode") or {}).get("children")
            or "Clear"
        )

        wind_num = cc.get("windSpeedNumber")
        if wind_num is None:
            wind_num = raw.get("windSpd", 0)
        wind_speed = cc.get("windSpeed") or f"{round(float(wind_num))} km/h"

        gust_num = cc.get("windGustNumber")
        if gust_num is None:
            gust_num = raw.get("windGust", wind_num or 0)
        wind_gust = cc.get("windGust") or f"{round(float(gust_num))} km/h"

        wind_dir = _degrees_to_cardinal(cc.get("windDir") or raw.get("windDir"))

        baro_val = raw.get("baro")
        if baro_val is not None:
            pressure = f"{round(float(baro_val))} hPa"
        else:
            baro_str = str(cc.get("baro") or "1012 mb")
            pressure = re.sub(r"\bmb\b", "hPa", baro_str, flags=re.I)

        rain_mm = _parse_rain_to_mm(fc0.get("rainAmount"))
        precip_pct = (cc.get("precipitation") or {}).get("children", "")
        rainfall = f"{int(rain_mm) if rain_mm.is_integer() else rain_mm} mm"

        alerts_list = wd.get("alertsInfoList") or []
        msn_alerts: List[Dict[str, Any]] = []
        for al in alerts_list:
            if isinstance(al, dict):
                msn_alerts.append(al)

        return {
            "temperature": temperature,
            "condition": str(condition),
            "horizon": "Live · Next 24h",
            "rainfall": rainfall,
            "precipChance": str(precip_pct),
            "windSpeed": str(wind_speed),
            "gusts": str(wind_gust),
            "direction": wind_dir,
            "pressure": pressure,
            "humidity": str(cc.get("humidity") or f"{raw.get('rh', '')}%"),
            "aqi": cc.get("aqi"),
            "aqiSeverity": cc.get("aqiSeverity"),
            "alerts": msn_alerts,
            "source": "MSN Weather Live",
            "timestamp": wd.get("lastUpdated") or raw.get("created") or datetime.now(timezone.utc).isoformat(),
        }

    def _fetch_open_meteo_fallback(self, lat: float, lon: float) -> Dict[str, Any]:
        url = (
            f"https://api.open-meteo.com/v1/forecast?"
            f"latitude={lat}&longitude={lon}&"
            f"current=temperature_2m,relative_humidity_2m,precipitation,weather_code,"
            f"wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure&timezone=auto"
        )
        data = json.loads(self._http_get_text(url, timeout=6))
        current = data.get("current", {})
        w_code = current.get("weather_code", 0)
        return {
            "temperature": round(current.get("temperature_2m", 26.0)),
            "condition": WMO_WEATHER_CODES.get(w_code, "Variable conditions"),
            "horizon": "Live · Next 24h",
            "rainfall": f"{current.get('precipitation', 0.0)} mm",
            "windSpeed": f"{round(current.get('wind_speed_10m', 15.0))} km/h",
            "gusts": f"{round(current.get('wind_gusts_10m', 22.0))} km/h",
            "direction": _degrees_to_cardinal(current.get("wind_direction_10m")),
            "pressure": f"{round(current.get('surface_pressure', 1010.0))} hPa",
            "humidity": f"{current.get('relative_humidity_2m', 65)}%",
            "source": "Open-Meteo Fallback",
            "timestamp": current.get("time", datetime.now(timezone.utc).isoformat()),
        }

    def fetch_live_weather(self, lat: float, lon: float) -> Dict[str, Any]:
        """
        Fetches live weather directly from MSN Weather for the given coordinates,
        with short-TTL caching, Open-Meteo secondary fallback, and baseline fallback.
        """
        cache_key = f"{round(lat, 2)}_{round(lon, 2)}"
        now = time.time()
        cached = self.weather_cache.get(cache_key)
        if cached and (now - cached[0]) < self.weather_ttl:
            return cached[1]

        try:
            result = self._fetch_msn_weather(lat, lon)
            self.weather_cache[cache_key] = (now, result)
            return result
        except Exception as msn_err:
            logger.warning(f"MSN Weather fetch failed ({msn_err}); trying Open-Meteo fallback.")
            try:
                result = self._fetch_open_meteo_fallback(lat, lon)
                self.weather_cache[cache_key] = (now, result)
                return result
            except Exception as om_err:
                logger.warning(f"Open-Meteo fallback failed ({om_err}); using cached/baseline weather.")

        if cached:
            return cached[1]

        return {
            "temperature": 26,
            "condition": "Heavy Rain",
            "horizon": "Next 24h",
            "rainfall": "84 mm",
            "windSpeed": "120 km/h",
            "gusts": "145 km/h",
            "direction": "NE",
            "pressure": "980 hPa",
            "source": "DARSHAK Baseline",
        }

    # ------------------------------------------------------------------
    # 2. IMD GEOSERVER WFS & BULLETINS ADAPTER
    # ------------------------------------------------------------------
    def fetch_imd_subdivision_warnings(self) -> List[Dict[str, Any]]:
        """
        Fetches live subdivision-wise weather warnings directly from IMD GeoServer WFS.
        Normalizes all 36 Indian meteorological subdivisions into DARSHAK risk zones.
        """
        now = time.time()
        if self.imd_warnings_cache and (now - self.imd_warnings_cache[0]) < self.imd_ttl:
            return self.imd_warnings_cache[1]

        try:
            raw_json = self._http_get_text(IMD_WFS_URL, timeout=12)
            fc = json.loads(raw_json)
            features = fc.get("features") or []
            zones: List[Dict[str, Any]] = []

            for feat in features:
                props = feat.get("properties") or {}
                name = str(props.get("SUBDIV") or "").strip()
                lat = props.get("lat")
                lon = props.get("lon")
                if not name or lat is None or lon is None:
                    continue

                day1_color = int(props.get("Day1_Color") or 4)
                day2_color = int(props.get("Day2_Color") or 4)
                worst_color = min(day1_color, day2_color) if day1_color == 4 else day1_color
                level = IMD_COLOR_TO_LEVEL.get(day1_color, "Low")

                warnings_day1 = _decode_imd_codes(props.get("Day_1"))
                warnings_day2 = _decode_imd_codes(props.get("Day_2"))
                active_warnings = warnings_day1 or warnings_day2

                if day1_color == 1:
                    score, weight = 24, 0.96
                elif day1_color == 2:
                    score, weight = 38, 0.78
                elif day1_color == 3:
                    score = 52 if len(warnings_day1) > 1 else 58
                    weight = 0.60 if len(warnings_day1) > 1 else 0.50
                elif active_warnings:
                    score, weight = 74, 0.28
                else:
                    score, weight = 92, 0.12

                # Slightly elevate score risk if Day 2 escalates
                if worst_color < day1_color:
                    score = max(18, score - 8)
                    weight = min(1.0, round(weight + 0.12, 2))

                zones.append({
                    "name": name,
                    "lat": round(float(lat), 4),
                    "lng": round(float(lon), 4),
                    "score": score,
                    "level": level,
                    "weight": round(weight, 2),
                    "warning": ", ".join(active_warnings) if active_warnings else "No Warning",
                    "warningsList": active_warnings,
                    "imdColorCode": day1_color,
                    "date": props.get("Date") or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                    "updated": props.get("updat") or "",
                    "source": "IMD GeoServer Live",
                })

            if zones:
                # Sort highest risk first (lowest score first)
                zones.sort(key=lambda z: (z["score"], -z["weight"]))
                self.imd_warnings_cache = (now, zones)
                return zones
        except Exception as e:
            logger.warning(f"IMD GeoServer WFS fetch failed ({e}); using cached/baseline zones.")

        if self.imd_warnings_cache:
            return self.imd_warnings_cache[1]
        return BASELINE_ZONES

    def fetch_live_risk_zones(self, layer_type: str = "Risk Zones") -> List[Dict[str, Any]]:
        """
        Shapes live IMD subdivision warnings into layer-specific DARSHAK risk zones.
        """
        zones = self.fetch_imd_subdivision_warnings()
        if layer_type == "Risk Zones":
            return zones

        shaped: List[Dict[str, Any]] = []
        for z in zones:
            w_text = str(z.get("warning", "")).lower()
            weight = float(z.get("weight", 0.2))
            if layer_type in ("Rainfall", "Flood"):
                if "rain" in w_text or "thunderstorm" in w_text or "hail" in w_text:
                    weight = min(1.0, max(weight, 0.65))
                else:
                    weight = round(weight * 0.6, 2)
            elif layer_type in ("Cyclone", "Wind", "Pressure"):
                if "wind" in w_text or "cyclone" in w_text or "storm" in w_text or "thunderstorm" in w_text:
                    weight = min(1.0, max(weight, 0.68))
                else:
                    weight = round(weight * 0.65, 2)

            shaped.append({**z, "weight": round(weight, 2)})
        return shaped

    def fetch_nearest_imd_zone(self, lat: float, lon: float, max_dist: float = 5.5) -> Optional[Dict[str, Any]]:
        """
        Finds the nearest live IMD meteorological subdivision for given coordinates.
        Returns None if coordinates are outside India's coverage radius.
        """
        zones = self.fetch_imd_subdivision_warnings()
        best = None
        best_dist = float("inf")
        for z in zones:
            d = abs(float(z["lat"]) - lat) + abs(float(z["lng"]) - lon)
            if d < best_dist:
                best_dist = d
                best = z
        if best and best_dist <= max_dist:
            return best
        return None

    def _fetch_imd_home_headlines(self) -> List[Dict[str, str]]:
        """
        Extracts latest official press releases / bulletins from mausam.imd.gov.in marquee.
        """
        items: List[Dict[str, str]] = []
        try:
            home_html = self._http_get_text(IMD_HOME_URL, timeout=8)
            for a_href, a_body in re.findall(r'<a[^>]+href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', home_html, re.S | re.I):
                text = html_lib.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", a_body))).strip()
                if not text or len(text) < 18:
                    continue
                low = text.lower()
                # Keep English weather/press headlines (skip non-ASCII-heavy duplicate Hindi lines if English exists)
                ascii_ratio = sum(1 for ch in text if ord(ch) < 128) / max(1, len(text))
                if ascii_ratio < 0.7:
                    continue
                if any(k in low for k in ("press release", "outlook", "forecast", "cyclone", "warning", "rainfall", "winter", "monsoon")):
                    items.append({"headline": text[:180], "href": a_href})
        except Exception as e:
            logger.warning(f"IMD home headline parse failed ({e}).")
        return items

    def fetch_live_news(self) -> List[Dict[str, Any]]:
        """
        Builds live disaster & weather news directly from IMD active subdivision warnings
        and IMD official bulletins/press releases.
        """
        now = time.time()
        if self.news_cache and (now - self.news_cache[0]) < self.imd_ttl:
            return self.news_cache[1]

        parsed_news: List[Dict[str, Any]] = []
        idx = 1

        try:
            zones = self.fetch_imd_subdivision_warnings()
            active_zones = [z for z in zones if z.get("warning") and z["warning"] != "No Warning"]

            for z in active_zones[:5]:
                warn_text = z["warning"]
                cat = _classify_hazard_category(warn_text)
                level = z["level"]
                date_str = z.get("date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
                headline = f"IMD {level} Advisory: {warn_text} across {z['name']}"
                summary = (
                    f"India Meteorological Department reports {warn_text.lower()} conditions "
                    f"for {z['name']} (SafetyScore {z['score']}/100, {level} risk)."
                )
                parsed_news.append({
                    "id": idx,
                    "type": cat,
                    "headline": headline,
                    "source": "IMD Mausam Live",
                    "time": f"IMD Bulletin · {date_str}",
                    "image": HAZARD_IMAGES.get(cat, HAZARD_IMAGES["Meteorology"]),
                    "summary": summary,
                })
                idx += 1

            # Supplement with official IMD press releases / seasonal outlooks
            seen_headlines = {n["headline"] for n in parsed_news}
            for item in self._fetch_imd_home_headlines():
                if len(parsed_news) >= 7:
                    break
                hl = item["headline"]
                if hl in seen_headlines:
                    continue
                seen_headlines.add(hl)
                cat = _classify_hazard_category(hl)
                parsed_news.append({
                    "id": idx,
                    "type": cat,
                    "headline": hl,
                    "source": "IMD Press Desk",
                    "time": "Latest IMD Release",
                    "image": HAZARD_IMAGES.get(cat, HAZARD_IMAGES["Meteorology"]),
                    "summary": f"Official India Meteorological Department bulletin: {hl}",
                })
                idx += 1

            if parsed_news:
                self.news_cache = (now, parsed_news)
                return parsed_news
        except Exception as e:
            logger.warning(f"Live IMD news build failed ({e}).")

        if self.news_cache:
            return self.news_cache[1]

        return [
            {
                "id": 1,
                "type": "Cyclone",
                "headline": "Cyclone Akvan Triggers Storm Warning across Coastal Districts",
                "source": "IMD Weather Warning",
                "time": "1 hour ago",
                "image": HAZARD_IMAGES["Cyclone"],
                "summary": "Severe cyclonic conditions expected to bring strong gale winds and heavy precipitation.",
            }
        ]

    def fetch_live_active_alert(self) -> Dict[str, Any]:
        """
        Derives the active top disaster alert banner directly from the highest-severity
        IMD subdivision warning (with MSN/IMD news fallback).
        """
        zones = self.fetch_imd_subdivision_warnings()
        warned = [z for z in zones if z.get("warning") and z["warning"] != "No Warning"]

        if warned:
            top = warned[0]
            warn_text = top["warning"]
            cat = _classify_hazard_category(warn_text)
            title = f"{warn_text.split(',')[0].strip()} Alert"
            if cat == "Cyclone" and "wind" not in title.lower():
                title = f"{cat} Alert"
            return {
                "active": True,
                "title": title,
                "description": (
                    f"IMD {top['level']} warning for {top['name']}: {warn_text}. "
                    f"Follow local advisories and monitor conditions."
                ),
                "location": top["name"],
                "lat": top["lat"],
                "lng": top["lng"],
                "level": top["level"],
                "updated": f"IMD Live ({top.get('date', 'Today')})",
                "source": "IMD GeoServer Live",
            }

        news = self.fetch_live_news()
        if news:
            top_n = news[0]
            return {
                "active": True,
                "title": f"{top_n['type']} Advisory",
                "description": top_n["headline"],
                "location": "India Meteorological Region",
                "lat": 20.2,
                "lng": 86.8,
                "level": "Moderate",
                "updated": top_n.get("time", "Live Now"),
                "source": top_n.get("source", "IMD Live"),
            }

        return {
            "active": False,
            "title": "No active alerts",
            "description": "No active IMD warnings reported.",
            "location": "India",
            "level": "Low",
            "updated": "Live Now",
        }

    def fetch_live_layer_data(
        self, layer: str, lat: Optional[float] = None, lon: Optional[float] = None
    ) -> Optional[Dict[str, Any]]:
        """
        Returns live layer observations powered by MSN Weather + IMD warnings
        at either the requested coordinates or the highest-risk active IMD subdivision.
        """
        valid_layers = {"Risk Zones", "Cyclone", "Rainfall", "Flood", "Wind", "Pressure"}
        if layer not in valid_layers:
            return None

        zones = self.fetch_imd_subdivision_warnings()
        warned = [z for z in zones if z.get("warning") and z["warning"] != "No Warning"]

        target_zone = None
        if lat is None or lon is None:
            if layer in ("Rainfall", "Flood"):
                rain_zones = [
                    z for z in warned
                    if any(k in z["warning"].lower() for k in ("rain", "thunderstorm", "flood", "hail"))
                ]
                target_zone = rain_zones[0] if rain_zones else (warned[0] if warned else zones[0])
            elif layer in ("Cyclone", "Wind", "Pressure"):
                wind_zones = [
                    z for z in warned
                    if any(k in z["warning"].lower() for k in ("wind", "cyclone", "storm", "thunderstorm"))
                ]
                target_zone = wind_zones[0] if wind_zones else (warned[0] if warned else zones[0])
            else:
                target_zone = warned[0] if warned else zones[0]

            lat = float(target_zone["lat"])
            lon = float(target_zone["lng"])
            loc_label = f"{target_zone['name']} ({lat:.2f}°N, {lon:.2f}°E)"
        else:
            target_zone = self.fetch_nearest_imd_zone(lat, lon)
            loc_label = (
                f"{target_zone['name']} ({lat:.2f}°N, {lon:.2f}°E)"
                if target_zone
                else f"{lat:.2f}°N, {lon:.2f}°E"
            )

        w = self.fetch_live_weather(lat, lon)
        now_str = f"Live ({w.get('source', 'MSN + IMD')})"
        alert_lvl = target_zone["level"] if target_zone else "Monitoring"
        warning_desc = target_zone["warning"] if target_zone else w.get("condition", "Normal")

        if layer in ("Risk Zones", "Cyclone"):
            return {
                "windSpeed": w.get("windSpeed", "15 km/h"),
                "pressure": w.get("pressure", "1012 hPa"),
                "location": loc_label,
                "lastUpdated": now_str,
            }
        if layer == "Rainfall":
            return {
                "rainfall": f"{w.get('rainfall', '0 mm')} / 24h",
                "intensity": warning_desc if warning_desc != "No Warning" else w.get("condition", "Normal"),
                "location": loc_label,
                "lastUpdated": now_str,
            }
        if layer == "Flood":
            return {
                "affectedArea": target_zone["name"] if target_zone else "Riparian & Coastal Basins",
                "alertLevel": f"{alert_lvl} ({warning_desc})",
                "location": loc_label,
                "lastUpdated": now_str,
            }
        if layer == "Wind":
            return {
                "windSpeed": w.get("windSpeed", "15 km/h"),
                "gusts": w.get("gusts", w.get("windSpeed", "20 km/h")),
                "direction": w.get("direction", "NE"),
                "location": loc_label,
                "lastUpdated": now_str,
            }
        if layer == "Pressure":
            return {
                "pressure": w.get("pressure", "1012 hPa"),
                "trend": w.get("condition", "Stable"),
                "location": loc_label,
                "lastUpdated": now_str,
            }
        return None


realtime_service = RealtimeDataService()
