"""
Unit Tests for Real-Time Meteorological & News Ingestion Service
Architectural Role: Layer 3 Data Ingestion & Live Observation Feeds
"""
import pytest
from app.services.realtime_data_service import RealtimeDataService, WMO_WEATHER_CODES

@pytest.fixture
def service():
    return RealtimeDataService(timeout=4)

def test_wmo_weather_code_lookup():
    """Verify that WMO standard codes are mapped accurately."""
    assert WMO_WEATHER_CODES[0] == "Clear sky"
    assert WMO_WEATHER_CODES[65] == "Heavy rain"
    assert WMO_WEATHER_CODES[95] == "Thunderstorm"

def test_fetch_live_weather_schema(service):
    """Verify that live weather fetch returns conforming schema regardless of network state."""
    # Raichur, Karnataka coordinates
    result = service.fetch_live_weather(lat=16.216, lon=77.356)
    
    assert "temperature" in result
    assert isinstance(result["temperature"], (int, float))
    assert "condition" in result
    assert "rainfall" in result
    assert "windSpeed" in result
    assert "pressure" in result
    assert "source" in result
    assert result["source"] in ["Open-Meteo Live API", "PDEWS Baseline"]

def test_fetch_live_weather_caching(service):
    """Verify that subsequent calls retrieve from in-memory cache."""
    res1 = service.fetch_live_weather(16.216, 77.356)
    res2 = service.fetch_live_weather(16.216, 77.356)
    assert res1 == res2

def test_fetch_live_news_schema(service):
    """Verify live news items adhere to the frontend news feed contract."""
    news_items = service.fetch_live_news()
    assert isinstance(news_items, list)
    assert len(news_items) > 0
    
    first = news_items[0]
    required_keys = {"id", "type", "headline", "source", "time", "image", "summary"}
    assert required_keys.issubset(first.keys())
    assert first["type"] in ["Cyclone", "Flood", "Rainfall", "Landslide", "Meteorology"]

def test_fetch_live_active_alert(service):
    """Verify top disaster alert banner derivation."""
    alert = service.fetch_live_active_alert()
    assert alert["active"] is True
    assert "title" in alert
    assert "description" in alert
    assert alert["level"] in ["High", "Critical", "Moderate"]

def test_fetch_live_layer_data(service):
    """Verify map layer telemetry extraction for cyclone, flood, and atmospheric variables."""
    cyclone_layer = service.fetch_live_layer_data("Cyclone")
    assert cyclone_layer is not None
    assert "windSpeed" in cyclone_layer
    assert "pressure" in cyclone_layer
    assert "location" in cyclone_layer

    rainfall_layer = service.fetch_live_layer_data("Rainfall")
    assert rainfall_layer is not None
    assert "rainfall" in rainfall_layer

    unknown_layer = service.fetch_live_layer_data("Volcano")
    assert unknown_layer is None
