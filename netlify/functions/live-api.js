// Netlify Serverless Live Data API for DARSHAK / PDEWS
// Mirrors backend/app/main.py & realtime_data_service.py using live Open-Meteo,
// Google News India RSS, GDACS Tropical Cyclone RSS, and Nominatim India Geocoding.

const WMO_WEATHER_CODES = {
  0: "Clear sky",
  1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Depositing rime fog",
  51: "Light drizzle", 53: "Moderate drizzle", 55: "Dense drizzle",
  61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain",
  71: "Slight snowfall", 73: "Moderate snowfall", 75: "Heavy snowfall",
  80: "Slight rain showers", 81: "Moderate rain showers", 82: "Violent rain showers",
  95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail"
};

const MONITORED_ZONES = [
  { name: "Bay of Bengal", lat: 18.4, lng: 88.2 },
  { name: "Odisha Coast", lat: 20.2, lng: 86.8 },
  { name: "Eastern India", lat: 23.1, lng: 84.4 },
  { name: "Kolkata / Delta", lat: 22.57, lng: 88.36 },
  { name: "Central India", lat: 21.2, lng: 78.1 },
  { name: "Raichur Region", lat: 16.216, lng: 77.3566 },
  { name: "Andhra Coast", lat: 16.8, lng: 82.25 },
  { name: "Assam / Brahmaputra", lat: 26.4, lng: 92.4 }
];

const KNOWN_INDIAN_LOCATIONS = [
  { name: "Lucknow, Uttar Pradesh", lat: 26.8467, lng: 80.9462 },
  { name: "Agra, Uttar Pradesh", lat: 27.1767, lng: 78.0081 },
  { name: "New Delhi, Delhi", lat: 28.6139, lng: 77.2090 },
  { name: "Mumbai, Maharashtra", lat: 19.0760, lng: 72.8777 },
  { name: "Kolkata, West Bengal", lat: 22.5726, lng: 88.3639 },
  { name: "Chennai, Tamil Nadu", lat: 13.0827, lng: 80.2707 },
  { name: "Bengaluru, Karnataka", lat: 12.9716, lng: 77.5946 },
  { name: "Guwahati, Assam", lat: 26.1445, lng: 91.7362 },
  { name: "Raichur, Karnataka", lat: 16.2160, lng: 77.3566 },
  { name: "Hyderabad, Telangana", lat: 17.3850, lng: 78.4867 },
  { name: "Visakhapatnam, Andhra Pradesh", lat: 17.6868, lng: 83.2185 },
  { name: "Bhubaneswar, Odisha", lat: 20.2961, lng: 85.8245 },
  { name: "Nellore, Andhra Pradesh", lat: 14.4426, lng: 79.9865 },
  { name: "Kakinada, Andhra Pradesh", lat: 16.9891, lng: 82.2475 }
];

const SIMULATION_PRESETS = [
  {
    id: "cyclone_akvan",
    name: "Very Severe Cyclone Akvan Landfall",
    location_name: "Odisha & Andhra Coast",
    latitude: 17.6868,
    longitude: 83.2185,
    hazard_focus: "cyclone",
    rainfall_24h_mm: 210.0,
    wind_speed_kmh: 130.0,
    pressure_hpa: 965.0,
    temperature_c: 28.0,
    river_gauge_above_danger_m: 0.5,
    distance_to_coast_km: 15.0,
    settlement_type: "coastal_village",
    drainage_condition: "poor"
  },
  {
    id: "krishna_flood",
    name: "Krishna Basin Monsoon Inflow Surge",
    location_name: "Raichur",
    latitude: 16.2160,
    longitude: 77.3566,
    hazard_focus: "flood",
    rainfall_24h_mm: 185.0,
    wind_speed_kmh: 45.0,
    pressure_hpa: 998.0,
    temperature_c: 27.0,
    river_gauge_above_danger_m: 2.4,
    distance_to_coast_km: 360.0,
    settlement_type: "river_basin",
    drainage_condition: "average"
  },
  {
    id: "urban_deluge",
    name: "Urban Flash Flood & Clogged Drainage",
    location_name: "Chennai / Mumbai",
    latitude: 13.0827,
    longitude: 80.2707,
    hazard_focus: "compound",
    rainfall_24h_mm: 240.0,
    wind_speed_kmh: 70.0,
    pressure_hpa: 992.0,
    temperature_c: 29.0,
    river_gauge_above_danger_m: 1.2,
    distance_to_coast_km: 10.0,
    settlement_type: "urban",
    drainage_condition: "poor"
  },
  {
    id: "baseline_calm",
    name: "Normal / Baseline Calm Conditions",
    location_name: "Raichur Campus",
    latitude: 16.2160,
    longitude: 77.3566,
    hazard_focus: "compound",
    rainfall_24h_mm: 5.0,
    wind_speed_kmh: 15.0,
    pressure_hpa: 1012.0,
    temperature_c: 30.0,
    river_gauge_above_danger_m: -2.5,
    distance_to_coast_km: 360.0,
    settlement_type: "urban",
    drainage_condition: "good"
  }
];

const DEFAULT_PROFILE = {
  name: "DARSHak User",
  email: "",
  phone: "",
  location: "Raichur, Karnataka",
  lat: 16.2160,
  lng: 77.3566,
  familyContacts: [
    { name: "Emergency Response Hub", phone: "+91 112" }
  ],
  emergencyContact: "Emergency contact: +91 112",
  bloodGroup: "",
  otherInfo: "",
  preferences: { smsAlerts: true, emailAlerts: true, appAlerts: true }
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = {
  weather: new Map(),
  zones: { ts: 0, data: null },
  news: { ts: 0, data: null },
  cyclone: { ts: 0, data: null }
};
let memoryProfile = { ...DEFAULT_PROFILE };

function degToCompass(deg) {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round((Number(deg) || 0) / 45) % 8];
}

function decodeXml(str) {
  return String(str || "")
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = block.match(re);
  return m ? decodeXml(m[1]) : "";
}

function parseOpenMeteoPayload(data) {
  const current = data.current || {};
  const daily = data.daily || {};
  const dailyRain = Number((daily.precipitation_sum && daily.precipitation_sum[0]) || 0);
  const wCode = Number(current.weather_code || 0);
  const condition = WMO_WEATHER_CODES[wCode] || "Variable conditions";
  const temp = Math.round(Number(current.temperature_2m ?? 26));
  const curRain = Number(current.precipitation || 0);
  const rainDisplay = Math.max(curRain, dailyRain);
  const windVal = Math.round(Number(current.wind_speed_10m ?? 10));
  const gustVal = Math.round(Number(current.wind_gusts_10m ?? windVal * 1.4));
  const windDirDeg = Number(current.wind_direction_10m || 0);
  const pressureVal = Math.round(Number(current.surface_pressure ?? 1012));
  const humidityVal = Math.round(Number(current.relative_humidity_2m ?? 60));

  return {
    temperature: temp,
    condition,
    horizon: "Live Now",
    rainfall: `${Math.round(rainDisplay * 10) / 10} mm`,
    windSpeed: `${windVal} km/h`,
    pressure: `${pressureVal} hPa`,
    source: "Open-Meteo Live API",
    timestamp: current.time || new Date().toISOString(),
    raw_rain_mm: curRain,
    daily_rain_mm: dailyRain,
    raw_wind_kmh: windVal,
    wind_gusts_kmh: gustVal,
    wind_direction_deg: windDirDeg,
    wind_direction: degToCompass(windDirDeg),
    raw_pressure_hpa: pressureVal,
    humidity_pct: humidityVal
  };
}

async function fetchLiveWeather(lat, lon) {
  const key = `${lat.toFixed(2)}_${lon.toFixed(2)}`;
  const hit = cache.weather.get(key);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.data;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure` +
    `&daily=precipitation_sum&forecast_days=1&timezone=auto`;
  try {
    const resp = await fetch(url, {
      headers: { "User-Agent": "PDEWS-DARSHak/1.0" },
      signal: AbortSignal.timeout(6000)
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const parsed = parseOpenMeteoPayload(await resp.json());
    cache.weather.set(key, { ts: Date.now(), data: parsed });
    return parsed;
  } catch (_) {
    if (hit) return hit.data;
    return {
      temperature: 26,
      condition: "Clear / Offline Fallback",
      horizon: "Cached Baseline",
      rainfall: "0 mm",
      windSpeed: "12 km/h",
      pressure: "1012 hPa",
      source: "PDEWS Baseline",
      raw_rain_mm: 0,
      daily_rain_mm: 0,
      raw_wind_kmh: 12,
      wind_gusts_kmh: 18,
      wind_direction_deg: 45,
      wind_direction: "NE",
      raw_pressure_hpa: 1012,
      humidity_pct: 60
    };
  }
}

function computeLiveRiskScore(lat, lon, w) {
  const rain24h = Math.max(Number(w.daily_rain_mm || 0), Number(w.raw_rain_mm || 0));
  const windKmh = Number(w.raw_wind_kmh || 12);
  const pressureHpa = Number(w.raw_pressure_hpa || 1012);
  const cond = String(w.condition || "").toLowerCase();

  const rainRisk = Math.min(95, rain24h / 2.1);
  const windRisk = Math.min(95, Math.max(0, (windKmh - 15) * 0.85));
  const pressureRisk = Math.min(40, Math.max(0, (1005 - pressureHpa) * 1.2));
  const codeRisk = (cond.includes("thunderstorm") || cond.includes("violent")) ? 18 : (cond.includes("heavy") ? 8 : 0);

  let dominantHazard = (windRisk + pressureRisk) > rainRisk ? "cyclone" : "flood";
  if (rain24h < 2 && windKmh < 25 && codeRisk === 0) dominantHazard = "none";

  const combinedRisk = Math.min(
    100,
    Math.max(4, Math.max(rainRisk, windRisk + pressureRisk * 0.5) * 0.75 + Math.min(rainRisk, windRisk) * 0.25 + codeRisk)
  );
  const safetyScore = Math.round(Math.max(0, Math.min(100, 100 - combinedRisk)) * 10) / 10;
  const level = combinedRisk >= 75 ? "Critical" : (combinedRisk >= 50 ? "High" : (combinedRisk >= 25 ? "Moderate" : "Low"));

  return {
    name: `Area (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
    lat,
    lng: lon,
    score: Math.round(safetyScore),
    level,
    weight: Math.round((combinedRisk / 100) * 100) / 100,
    dominant_hazard: dominantHazard,
    source: w.source || "Open-Meteo Live API",
    live_weather: {
      temperature: w.temperature,
      condition: w.condition,
      rainfall: w.rainfall,
      windSpeed: w.windSpeed,
      pressure: w.pressure,
      raw_rain_mm: w.raw_rain_mm || 0,
      daily_rain_mm: w.daily_rain_mm || 0,
      raw_wind_kmh: w.raw_wind_kmh || 0,
      wind_gusts_kmh: w.wind_gusts_kmh || 0,
      wind_direction_deg: w.wind_direction_deg || 0,
      wind_direction: w.wind_direction || "NE",
      raw_pressure_hpa: w.raw_pressure_hpa || 1012,
      humidity_pct: w.humidity_pct || 60
    }
  };
}

async function fetchLiveRiskZones() {
  if (cache.zones.data && Date.now() - cache.zones.ts < CACHE_TTL_MS) return cache.zones.data;
  const lats = MONITORED_ZONES.map(z => z.lat).join(",");
  const lons = MONITORED_ZONES.map(z => z.lng).join(",");
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure` +
    `&daily=precipitation_sum&forecast_days=1&timezone=auto`;
  try {
    const resp = await fetch(url, {
      headers: { "User-Agent": "PDEWS-DARSHak/1.0" },
      signal: AbortSignal.timeout(6000)
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const payload = await resp.json();
    const items = Array.isArray(payload) ? payload : [payload];
    const zones = MONITORED_ZONES.map((meta, idx) => {
      const w = parseOpenMeteoPayload(items[idx] || items[0]);
      const scored = computeLiveRiskScore(meta.lat, meta.lng, w);
      scored.name = meta.name;
      return scored;
    });
    cache.zones = { ts: Date.now(), data: zones };
    return zones;
  } catch (_) {
    if (cache.zones.data) return cache.zones.data;
    return MONITORED_ZONES.map(z => ({
      name: z.name,
      lat: z.lat,
      lng: z.lng,
      score: 88,
      level: "Low",
      weight: 0.12,
      source: "PDEWS Baseline"
    }));
  }
}

async function fetchLiveNews() {
  if (cache.news.data && Date.now() - cache.news.ts < CACHE_TTL_MS) return cache.news.data;
  const url = "https://news.google.com/rss/search?q=when:24h+IMD+cyclone+OR+flood+OR+weather+warning+India&hl=en-IN&gl=IN&ceid=IN:en";
  try {
    const resp = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; PDEWS-DARSHak/1.0)" },
      signal: AbortSignal.timeout(6000)
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const xml = await resp.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    const parsed = items.slice(0, 8).map((itemXml, index) => {
      const rawTitle = extractTag(itemXml, "title") || "Disaster Advisory";
      const source = extractTag(itemXml, "source") || "IMD Weather Desk";
      const pubDate = extractTag(itemXml, "pubDate") || "Just now";
      const lower = rawTitle.toLowerCase();
      let type = "Meteorology";
      let image = "https://images.unsplash.com/photo-1433863448220-78aaa064ff47?auto=format&fit=crop&w=360&q=80";
      if (lower.includes("cyclone") || lower.includes("storm") || lower.includes("wind")) {
        type = "Cyclone";
        image = "https://images.unsplash.com/photo-1527482797697-8795b05a13fe?auto=format&fit=crop&w=360&q=80";
      } else if (lower.includes("flood") || lower.includes("river") || lower.includes("water")) {
        type = "Flood";
        image = "https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=360&q=80";
      } else if (lower.includes("rain") || lower.includes("monsoon")) {
        type = "Rainfall";
        image = "https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=360&q=80";
      } else if (lower.includes("landslide")) {
        type = "Landslide";
        image = "https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=360&q=80";
      }
      const cleanHeadline = rawTitle.split(" - ")[0];
      return {
        id: index + 1,
        type,
        headline: cleanHeadline,
        source,
        time: pubDate.includes(" +") ? pubDate.split(" +")[0] : pubDate,
        image,
        summary: cleanHeadline
      };
    });
    if (parsed.length) {
      cache.news = { ts: Date.now(), data: parsed };
      return parsed;
    }
  } catch (_) {}
  if (cache.news.data) return cache.news.data;
  return [
    {
      id: 1,
      type: "Meteorology",
      headline: "IMD Regional Weather Monitoring Active Across India",
      source: "IMD Weather Warning",
      time: "Live",
      image: "https://images.unsplash.com/photo-1433863448220-78aaa064ff47?auto=format&fit=crop&w=360&q=80",
      summary: "Real-time meteorological feeds are active."
    }
  ];
}

async function fetchLiveActiveAlert() {
  const news = await fetchLiveNews();
  const urgent = news.filter(n => ["Cyclone", "Flood", "Rainfall"].includes(n.type));
  const top = urgent[0] || news[0];
  if (top) {
    return {
      active: true,
      title: `Live Alert: ${top.type}`,
      description: top.headline,
      location: "India Regional Feed",
      level: ["Cyclone", "Flood"].includes(top.type) ? "High" : "Moderate",
      updated: top.time || "Live Now"
    };
  }
  return {
    active: false,
    title: "No active alerts",
    description: "No severe disaster warnings reported in the live regional feed.",
    location: "India",
    level: "Low",
    updated: "Live Feed"
  };
}

async function fetchLiveCycloneStatus() {
  if (cache.cyclone.data && Date.now() - cache.cyclone.ts < CACHE_TTL_MS) return cache.cyclone.data;
  try {
    const resp = await fetch("https://www.gdacs.org/xml/rss.xml", {
      headers: { "User-Agent": "PDEWS-DARSHak/1.0" },
      signal: AbortSignal.timeout(6000)
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const xml = await resp.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    for (const itemXml of items) {
      const evType = extractTag(itemXml, "gdacs:eventtype");
      if (evType === "TC") {
        const latV = Number(extractTag(itemXml, "geo:lat"));
        const lonV = Number(extractTag(itemXml, "geo:long"));
        if (Number.isFinite(latV) && Number.isFinite(lonV) && latV >= 4 && latV <= 30 && lonV >= 50 && lonV <= 100) {
          const title = extractTag(itemXml, "title") || "Active Cyclone";
          const alertLvl = extractTag(itemXml, "gdacs:alertlevel") || "Active";
          const activeCyclone = {
            active: true,
            name: title,
            category: `GDACS ${alertLvl} Tropical Cyclone`,
            source: "GDACS Live RSS",
            current: { lat: latV, lng: lonV, time: "Live GDACS" },
            observed: [{ lat: latV, lng: lonV, time: "Live" }],
            path: []
          };
          cache.cyclone = { ts: Date.now(), data: activeCyclone };
          return activeCyclone;
        }
      }
    }
  } catch (_) {}

  const calm = {
    active: false,
    name: null,
    status: "No active cyclonic storm in the North Indian Ocean",
    source: "GDACS Live RSS"
  };
  cache.cyclone = { ts: Date.now(), data: calm };
  return calm;
}

async function fetchLiveLayerData(layer, lat, lon) {
  const w = await fetchLiveWeather(lat, lon);
  const nowStr = `Live (${w.timestamp || "Just now"})`;
  const locStr = `${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E`;
  const dailyRain = Number(w.daily_rain_mm || 0);
  const pressureVal = Number(w.raw_pressure_hpa || 1012);

  if (layer === "Risk Zones" || layer === "Cyclone") {
    const cycloneStatus = await fetchLiveCycloneStatus();
    return {
      windSpeed: w.windSpeed || "12 km/h",
      pressure: w.pressure || "1012 hPa",
      status: cycloneStatus.name || "No active cyclone nearby",
      location: locStr,
      lastUpdated: nowStr
    };
  }
  if (layer === "Rainfall") {
    return {
      rainfall: `${Math.round(dailyRain * 10) / 10} mm / 24h`,
      intensity: w.condition || "Clear sky",
      location: locStr,
      lastUpdated: nowStr
    };
  }
  if (layer === "Flood") {
    return {
      affectedArea: `Local Basin (${locStr})`,
      alertLevel: dailyRain >= 100 ? "Warning" : (dailyRain >= 35 ? "Watch" : "Normal"),
      rainfall: `${Math.round(dailyRain * 10) / 10} mm / 24h`,
      location: locStr,
      lastUpdated: nowStr
    };
  }
  if (layer === "Wind") {
    return {
      windSpeed: w.windSpeed || "12 km/h",
      gusts: `${w.wind_gusts_kmh ?? 18} km/h`,
      direction: w.wind_direction || "NE",
      location: locStr,
      lastUpdated: nowStr
    };
  }
  if (layer === "Pressure") {
    return {
      pressure: w.pressure || "1012 hPa",
      trend: pressureVal < 1002 ? "Low / Falling" : (pressureVal >= 1012 ? "High / Steady" : "Normal"),
      location: locStr,
      lastUpdated: nowStr
    };
  }
  return null;
}

async function searchIndianLocation(q) {
  const query = String(q || "").trim().toLowerCase();
  if (!query) return null;
  const local = KNOWN_INDIAN_LOCATIONS.find(loc => {
    const full = loc.name.toLowerCase();
    const city = full.split(",")[0].trim();
    return full === query || city === query || city.includes(query);
  });
  if (local) return local;
  try {
    const params = new URLSearchParams({
      q: String(q || "").trim(),
      format: "jsonv2",
      countrycodes: "in",
      addressdetails: "1",
      limit: "1"
    });
    const resp = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { "User-Agent": "PDEWS-DARSHak/1.0" },
      signal: AbortSignal.timeout(4500)
    });
    if (resp.ok) {
      const results = await resp.json();
      if (results.length) {
        const first = results[0];
        const addr = first.address || {};
        const place = addr.city || addr.town || addr.village || addr.county || String(q).trim();
        const state = addr.state || addr.state_district;
        return {
          name: state ? `${place}, ${state}` : place,
          lat: Number(first.lat),
          lng: Number(first.lon)
        };
      }
    }
  } catch (_) {}
  return null;
}

function runSimulation(simInput) {
  const rain = Number(simInput.rainfall_24h_mm || 0);
  const wind = Number(simInput.wind_speed_kmh || 0);
  const gauge = Number(simInput.river_gauge_above_danger_m || 0);
  const temp = Number(simInput.temperature_c || 30);
  const pressure = Number(simInput.pressure_hpa || 1008);

  const floodRisk = Math.min(100, Math.max(0, rain / 2.5 + gauge * 20));
  const cycloneRisk = Math.min(100, Math.max(0, wind / 1.5 + Math.max(0, 1005 - pressure) * 0.7));
  const heatwaveRisk = temp >= 38 ? Math.min(100, (temp - 34) * 8) : 5;
  const landslideRisk = rain >= 100 ? Math.min(100, rain * 0.25) : 4;

  const scores = [
    ["cyclone", cycloneRisk],
    ["flood", floodRisk],
    ["heatwave", heatwaveRisk],
    ["landslide", landslideRisk]
  ].sort((a, b) => b[1] - a[1]);

  const dominant = scores[0][0];
  const combined = Math.min(100, scores[0][1] * 0.75 + scores[1][1] * 0.25);
  const safety = Math.max(0, Math.min(100, 100 - combined));
  const level = combined >= 75 ? "Critical" : (combined >= 50 ? "High" : (combined >= 25 ? "Moderate" : "Low"));

  return {
    scenario_name: simInput.scenario_name || "Custom Simulation",
    location: {
      name: simInput.location_name || "Target Area",
      latitude: Number(simInput.latitude ?? 16.216),
      longitude: Number(simInput.longitude ?? 77.3566)
    },
    inputs: simInput,
    safety_score: Math.round(safety * 10) / 10,
    combined_risk_score: Math.round(combined * 10) / 10,
    risk_level: level,
    dominant_hazard: dominant,
    hazard_scores: {
      cyclone_risk: Math.round(cycloneRisk * 10) / 10,
      flood_risk: Math.round(floodRisk * 10) / 10,
      heatwave_risk: Math.round(heatwaveRisk * 10) / 10,
      landslide_risk: Math.round(landslideRisk * 10) / 10
    },
    evacuation_urgency: level === "Critical" ? "IMMEDIATE EVACUATION REQUIRED" : (level === "High" ? "EVACUATION STANDBY / PREPARE" : "MONITOR"),
    advisory: `Simulated ${dominant.toUpperCase()} conditions. SafetyScore: ${Math.round(safety)}.`,
    action_items: [
      "Review automated emergency early warning protocols",
      "Inspect high-water barriers and storm drainage",
      "Follow local disaster management authority advisories"
    ],
    automated_notification_triggered: level === "High" || level === "Critical",
    authority_approval_required: false
  };
}

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS"
    },
    body: JSON.stringify(body)
  };
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return jsonResponse(204, null);

  let pathname = event.path || "/";
  if (event.rawUrl) {
    try {
      pathname = new URL(event.rawUrl).pathname;
    } catch (_) {}
  }
  pathname = pathname.replace(/^\/\.netlify\/functions\/live-api/, "") || "/";

  const qs = event.queryStringParameters || {};
  let body = {};
  if (event.body) {
    try {
      body = JSON.parse(event.body);
    } catch (_) {}
  }

  const lat = Number.isFinite(Number(qs.lat)) ? Number(qs.lat) : 16.2160;
  const lng = Number.isFinite(Number(qs.lng)) ? Number(qs.lng) : 77.3566;

  if (pathname === "/health") {
    return jsonResponse(200, { status: "healthy", runtime: "netlify-functions", live_apis: true });
  }
  if (pathname === "/weather") {
    return jsonResponse(200, await fetchLiveWeather(lat, lng));
  }
  if (pathname === "/risk/score") {
    const w = await fetchLiveWeather(lat, lng);
    return jsonResponse(200, computeLiveRiskScore(lat, lng, w));
  }
  if (pathname === "/risk/zones") {
    return jsonResponse(200, { zones: await fetchLiveRiskZones(), type: qs.type || "Risk Zones" });
  }
  if (pathname === "/news") {
    return jsonResponse(200, { items: await fetchLiveNews() });
  }
  if (pathname === "/alerts/active") {
    return jsonResponse(200, await fetchLiveActiveAlert());
  }
  if (pathname === "/cyclone/track") {
    return jsonResponse(200, await fetchLiveCycloneStatus());
  }
  if (pathname === "/map/live-data") {
    return jsonResponse(200, await fetchLiveLayerData(qs.layer || "Risk Zones", lat, lng));
  }
  if (pathname === "/locations/search") {
    return jsonResponse(200, await searchIndianLocation(qs.q || ""));
  }
  if (pathname === "/profile" && event.httpMethod === "GET") {
    return jsonResponse(200, memoryProfile);
  }
  if (pathname === "/profile" && event.httpMethod === "PUT") {
    memoryProfile = { ...memoryProfile, ...body };
    return jsonResponse(200, memoryProfile);
  }
  if (pathname === "/profile/message" && event.httpMethod === "POST") {
    if (!String(body.message || "").trim()) return jsonResponse(400, { detail: "Message cannot be empty." });
    return jsonResponse(200, { status: "received", id: Date.now() });
  }
  if (pathname === "/auth/session" && event.httpMethod === "POST") {
    const name = String(body.name || "").trim();
    const phone = String(body.phone || "").trim();
    if (!name || !phone) return jsonResponse(400, { detail: "Name and phone are required." });
    memoryProfile = { ...memoryProfile, name, phone };
    return jsonResponse(200, { name, phone, mode: "registered" });
  }
  if (pathname === "/auth/google" && event.httpMethod === "POST") {
    const name = String(body.name || "Google User").trim();
    const email = String(body.email || "").trim();
    const picture = String(body.picture || "").trim();
    memoryProfile = { ...memoryProfile, name, email, picture };
    return jsonResponse(200, { name, email, picture, sub: body.sub || "", mode: "google", createdAt: body.createdAt || "" });
  }
  if (pathname === "/auth/guest" && event.httpMethod === "POST") {
    return jsonResponse(200, { name: "Guest", phone: null, mode: "guest" });
  }
  if (pathname === "/api/v1/simulation/presets") {
    return jsonResponse(200, { presets: SIMULATION_PRESETS });
  }
  if (pathname === "/api/v1/simulation/simulate" && event.httpMethod === "POST") {
    return jsonResponse(200, runSimulation(body));
  }

  return jsonResponse(404, { detail: `Unknown endpoint: ${pathname}` });
};
