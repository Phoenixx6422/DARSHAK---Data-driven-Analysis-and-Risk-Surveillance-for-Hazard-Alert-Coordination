"""
Unit tests for the direct IMD + MSN Weather adapter layer in RealtimeDataService.
Uses deterministic mocked MSN HTML (redux-data) and IMD GeoServer WFS GeoJSON payloads
so tests verify parsing, normalization, and caching without requiring external network access.
"""
import json
from unittest.mock import patch

from app.services.realtime_data_service import RealtimeDataService

SAMPLE_MSN_HTML = """
<!doctype html><html><body>
<script id="redux-data" type="application/json">{
  "WeatherData": {
    "_@STATE@_": {
      "lastUpdated": "2026-12-02T00:30:00+05:30",
      "currentCondition": {
        "currentTemperature": "24",
        "shortCap": "Partly cloudy",
        "windSpeed": "14 km/h",
        "windGust": "26 km/h",
        "windSpeedNumber": 14,
        "windGustNumber": 26,
        "windDir": 45,
        "baro": "1014 mb",
        "humidity": "72%",
        "precipitation": {"children": "20%"},
        "currentRaw": {"temp": 24, "baro": 1014, "windDir": 45, "rh": 72}
      },
      "forecast": [
        {"rainAmount": "1.2 cm", "cap": "Light rain"}
      ],
      "alertsInfoList": []
    }
  }
}</script>
</body></html>
"""

SAMPLE_IMD_WFS = json.dumps({
    "type": "FeatureCollection",
    "features": [
        {
            "type": "Feature",
            "properties": {
                "SUBDIV": "Coastal Andhra Pradesh",
                "lat": 16.5,
                "lon": 81.2,
                "Day_1": "41,8",
                "Day_2": "1",
                "Day1_Color": 2,
                "Day2_Color": 4,
                "Date": "2026-12-02",
                "updat": "2026-12-02T00:00:01Z",
            },
        },
        {
            "type": "Feature",
            "properties": {
                "SUBDIV": "Punjab",
                "lat": 30.4,
                "lon": 75.95,
                "Day_1": "152",
                "Day_2": "151",
                "Day1_Color": 3,
                "Day2_Color": 3,
                "Date": "2026-12-02",
                "updat": "2026-12-02T00:00:01Z",
            },
        },
        {
            "type": "Feature",
            "properties": {
                "SUBDIV": "North Interior Karnataka",
                "lat": 16.2,
                "lon": 76.8,
                "Day_1": "1",
                "Day_2": "1",
                "Day1_Color": 4,
                "Day2_Color": 4,
                "Date": "2026-12-02",
                "updat": "2026-12-02T00:00:01Z",
            },
        },
    ],
})

SAMPLE_IMD_HOME = """
<html><body>
<a href="Forecast/marquee_data/Press_Release.pdf">Press Release Date: 01st December 2026 Outlook for Winter Season</a>
</body></html>
"""


def test_msn_weather_parsing_into_darshak_schema():
    svc = RealtimeDataService()
    with patch.object(svc, "_http_get_text", return_value=SAMPLE_MSN_HTML):
        weather = svc.fetch_live_weather(16.5, 81.2)

    assert weather["temperature"] == 24
    assert weather["condition"] == "Partly cloudy"
    assert weather["rainfall"] == "12 mm"
    assert weather["windSpeed"] == "14 km/h"
    assert weather["gusts"] == "26 km/h"
    assert weather["direction"] == "NE"
    assert weather["pressure"] == "1014 hPa"
    assert weather["source"] == "MSN Weather Live"


def test_imd_wfs_warnings_zones_and_active_alert():
    svc = RealtimeDataService()

    def fake_get(url, timeout=None):
        if "geoserver/imd/wfs" in url:
            return SAMPLE_IMD_WFS
        if "msn.com" in url:
            return SAMPLE_MSN_HTML
        return SAMPLE_IMD_HOME

    with patch.object(svc, "_http_get_text", side_effect=fake_get):
        zones = svc.fetch_live_risk_zones("Risk Zones")
        assert len(zones) == 3
        assert zones[0]["name"] == "Coastal Andhra Pradesh"
        assert zones[0]["level"] == "High"
        assert "Thunderstorm & Lightning" in zones[0]["warning"]
        assert "Strong Surface Winds" in zones[0]["warning"]

        alert = svc.fetch_live_active_alert()
        assert alert["active"] is True
        assert alert["location"] == "Coastal Andhra Pradesh"
        assert alert["level"] == "High"

        news = svc.fetch_live_news()
        assert len(news) >= 2
        assert "IMD" in news[0]["source"]

        layer_wind = svc.fetch_live_layer_data("Wind")
        assert layer_wind is not None
        assert layer_wind["windSpeed"] == "14 km/h"
        assert "Coastal Andhra Pradesh" in layer_wind["location"]

        assert svc.fetch_live_layer_data("UnknownLayer") is None
