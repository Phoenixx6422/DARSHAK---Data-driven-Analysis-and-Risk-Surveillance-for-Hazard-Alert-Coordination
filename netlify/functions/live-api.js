// Netlify Serverless Live Data API for DARSHAK / PDEWS
// Mirrors backend/app/main.py & realtime_data_service.py using live Open-Meteo,
// Google News India RSS, GDACS Tropical Cyclone RSS, and Nominatim India Geocoding.

let netlifyBlobs = null;
try { netlifyBlobs = require("@netlify/blobs"); } catch (_) {}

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
  { name: "Srinagar, J&K", lat: 34.08, lng: 74.79 },
  { name: "Leh, Ladakh", lat: 34.15, lng: 77.58 },
  { name: "Shimla, Himachal", lat: 31.10, lng: 77.17 },
  { name: "Dehradun, Uttarakhand", lat: 30.32, lng: 78.03 },
  { name: "Amritsar, Punjab", lat: 31.63, lng: 74.87 },
  { name: "New Delhi, NCR", lat: 28.61, lng: 77.21 },
  { name: "Bikaner, Rajasthan", lat: 28.02, lng: 73.31 },
  { name: "Jaipur, Rajasthan", lat: 26.91, lng: 75.79 },
  { name: "Jodhpur, Rajasthan", lat: 26.24, lng: 73.02 },
  { name: "Lucknow, UP", lat: 26.85, lng: 80.95 },
  { name: "Varanasi, UP", lat: 25.32, lng: 83.00 },
  { name: "Patna, Bihar", lat: 25.59, lng: 85.14 },
  { name: "Guwahati, Assam", lat: 26.14, lng: 91.74 },
  { name: "Itanagar, Arunachal", lat: 27.08, lng: 93.61 },
  { name: "Imphal, Manipur", lat: 24.82, lng: 93.94 },
  { name: "Ahmedabad, Gujarat", lat: 23.02, lng: 72.57 },
  { name: "Rajkot, Gujarat", lat: 22.30, lng: 70.80 },
  { name: "Surat, Gujarat", lat: 21.17, lng: 72.83 },
  { name: "Bhopal, MP", lat: 23.26, lng: 77.41 },
  { name: "Indore, MP", lat: 22.72, lng: 75.86 },
  { name: "Ranchi, Jharkhand", lat: 23.34, lng: 85.31 },
  { name: "Kolkata, West Bengal", lat: 22.57, lng: 88.36 },
  { name: "Raipur, Chhattisgarh", lat: 21.25, lng: 81.63 },
  { name: "Nagpur, Maharashtra", lat: 21.15, lng: 79.09 },
  { name: "Bhubaneswar, Odisha Coast", lat: 20.29, lng: 85.82 },
  { name: "Mumbai, Maharashtra", lat: 19.08, lng: 72.88 },
  { name: "Pune, Maharashtra", lat: 18.52, lng: 73.86 },
  { name: "Bay of Bengal", lat: 18.40, lng: 88.20 },
  { name: "Hyderabad, Telangana", lat: 17.39, lng: 78.49 },
  { name: "Visakhapatnam, Andhra", lat: 17.69, lng: 83.22 },
  { name: "Raichur, Karnataka", lat: 16.22, lng: 77.36 },
  { name: "Panaji, Goa", lat: 15.49, lng: 73.83 },
  { name: "Bengaluru, Karnataka", lat: 12.97, lng: 77.59 },
  { name: "Chennai, Tamil Nadu", lat: 13.08, lng: 80.27 },
  { name: "Kochi, Kerala", lat: 9.93, lng: 76.27 },
  { name: "Madurai, Tamil Nadu", lat: 9.93, lng: 78.12 },
  { name: "Thiruvananthapuram, Kerala", lat: 8.52, lng: 76.94 },
  { name: "Port Blair, Andaman", lat: 11.62, lng: 92.73 }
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
  name: "DARSHAK User",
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
  preferences: { appAlerts: true }
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = {
  weather: new Map(),
  reverse: new Map(),
  zones: { ts: 0, data: null },
  news: { ts: 0, data: null },
  cyclone: { ts: 0, data: null },
  govt: { ts: 0, data: null },
  flood: { ts: 0, data: null },
  landslide: { ts: 0, data: null },
  earthquake: { ts: 0, data: null },
  aqi: { ts: 0, data: null }
};
const memoryProfiles = new Map();
const memoryFeedbacks = [];

function resolveUserKey(qs, body) {
  const raw = (qs && qs.userKey) || (body && (body.userKey || body.email || body.phone)) || "default";
  return String(raw).trim().toLowerCase().replace(/[^a-z0-9._@-]+/g, "_") || "default";
}

function getCloudStore(event, storeName) {
  if (!netlifyBlobs) return null;
  try {
    if (typeof netlifyBlobs.connectLambda === "function" && event && event.blobs) {
      netlifyBlobs.connectLambda(event);
    }
    if (typeof netlifyBlobs.getStore === "function") {
      // connectLambda does not configure uncachedEdgeURL, so strong consistency throws BlobsConsistencyError.
      return netlifyBlobs.getStore(storeName);
    }
  } catch (err) {
    console.warn(`Netlify Blobs init warning (${storeName}):`, err && err.message ? err.message : err);
  }
  return null;
}

function profileBlobKey(userKey) {
  const safeSlug = String(userKey || "default")
    .trim()
    .toLowerCase()
    .replace(/@/g, "_at_")
    .replace(/[^a-z0-9._-]+/g, "_") || "default";
  return `profile_${safeSlug}.json`;
}

async function readCloudProfile(event, userKey) {
  const store = getCloudStore(event, "darshak-cloud-profiles");
  const blobKey = profileBlobKey(userKey);
  if (store) {
    try {
      let saved = await store.get(blobKey, { type: "json" });
      if (!saved) {
        const legacyKey = "profile_" + userKey;
        if (legacyKey !== blobKey) {
          const legacySaved = await store.get(legacyKey, { type: "json" }).catch(() => null);
          if (legacySaved && typeof legacySaved === "object") {
            saved = legacySaved;
            await store.setJSON(blobKey, legacySaved).catch(() => {});
          }
        }
      }
      if (saved && typeof saved === "object") {
        memoryProfiles.set(userKey, saved);
        return { ...DEFAULT_PROFILE, ...saved, userKey, blob_key: blobKey, cloud_persisted: true, cloud_provider: "netlify-blobs" };
      }
    } catch (err) {
      console.warn("Netlify Blobs read error:", err && err.message ? err.message : err);
    }
  }
  const mem = memoryProfiles.get(userKey);
  const provider = store ? "netlify-blobs" : "memory-fallback";
  return mem
    ? { ...DEFAULT_PROFILE, ...mem, userKey, blob_key: blobKey, cloud_persisted: true, cloud_provider: provider }
    : { ...DEFAULT_PROFILE, userKey, blob_key: blobKey, cloud_persisted: true, cloud_provider: provider };
}

async function writeCloudProfile(event, userKey, updates) {
  const existing = await readCloudProfile(event, userKey);
  const blobKey = profileBlobKey(userKey);
  const nextProfile = {
    ...existing,
    ...updates,
    userKey,
    blob_key: blobKey,
    updatedAt: new Date().toISOString(),
    cloud_persisted: true
  };
  memoryProfiles.set(userKey, nextProfile);
  const store = getCloudStore(event, "darshak-cloud-profiles");
  let provider = "memory-fallback";
  if (store) {
    try {
      await store.setJSON(blobKey, nextProfile);
      provider = "netlify-blobs";
    } catch (err) {
      console.warn("Netlify Blobs write error:", err && err.message ? err.message : err);
    }
  }
  return { ...nextProfile, cloud_provider: provider };
}

async function saveCloudFeedback(event, body) {
  const message = String((body && body.message) || "").trim().slice(0, 1000);
  const tsMs = Date.now();
  const suffix = Math.random().toString(36).slice(2, 8);
  const id = `feedback_${tsMs}_${suffix}.json`;
  const entry = {
    id,
    timestamp: new Date(tsMs).toISOString(),
    sender_name: String((body && (body.sender_name || body.name)) || "DARSHAK User").trim().slice(0, 120),
    email: String((body && body.email) || "").trim().slice(0, 160),
    userKey: String((body && body.userKey) || "").trim().toLowerCase().slice(0, 120),
    message,
    cloud_persisted: true
  };
  memoryFeedbacks.unshift(entry);
  if (memoryFeedbacks.length > 200) memoryFeedbacks.length = 200;

  const store = getCloudStore(event, "darshak-cloud-feedback");
  let provider = "memory-fallback";
  if (store) {
    try {
      await store.setJSON(id, entry);
      provider = "netlify-blobs";
    } catch (err) {
      console.warn("Netlify Blobs feedback write error:", err && err.message ? err.message : err);
    }
  }
  return { status: "received", id, entry: { ...entry, cloud_provider: provider }, cloud_provider: provider };
}

async function listCloudFeedbacks(event, limit = 50) {
  const clamped = Math.max(1, Math.min(200, Number(limit) || 50));
  const store = getCloudStore(event, "darshak-cloud-feedback");
  if (store && typeof store.list === "function") {
    try {
      const listing = await store.list({ prefix: "feedback_" });
      const blobs = Array.isArray(listing && listing.blobs) ? listing.blobs : [];
      const sortedKeys = blobs
        .map(b => b.key)
        .filter(Boolean)
        .sort((a, b) => b.localeCompare(a))
        .slice(0, clamped);
      const items = (await Promise.all(
        sortedKeys.map(k => store.get(k, { type: "json" }).catch(() => null))
      )).filter(Boolean);
      return { count: items.length, items, cloud_provider: "netlify-blobs" };
    } catch (err) {
      console.warn("Netlify Blobs feedback list error:", err && err.message ? err.message : err);
    }
  }
  const items = memoryFeedbacks.slice(0, clamped);
  return { count: items.length, items, cloud_provider: store ? "netlify-blobs" : "memory-fallback" };
}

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

function computeLiveRiskScore(lat, lon, w, placeName) {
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
    name: placeName || nearestKnownPlace(lat, lon),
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
      const rawLink = extractTag(itemXml, "link").trim();
      const articleUrl = /^https?:\/\//i.test(rawLink)
        ? rawLink
        : `https://news.google.com/search?q=${encodeURIComponent(cleanHeadline)}&hl=en-IN&gl=IN`;
      return {
        id: index + 1,
        type,
        headline: cleanHeadline,
        source,
        time: pubDate.includes(" +") ? pubDate.split(" +")[0] : pubDate,
        image,
        url: articleUrl,
        link: articleUrl,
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
  const [w, placeName] = await Promise.all([
    fetchLiveWeather(lat, lon),
    reverseGeocodeLocation(lat, lon)
  ]);
  const nowStr = `Live (${w.timestamp || "Just now"})`;
  const locStr = placeName || `${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E`;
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
  if (layer === "AQI") {
    const pt = await fetchPointAqi(lat, lon);
    return {
      usAqi: `${pt.us_aqi} AQI`,
      category: pt.category,
      pm25: `${pt.pm2_5} µg/m³`,
      pm10: `${pt.pm10} µg/m³`,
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
  if (layer === "Landslide") {
    const slide = await fetchLiveLandslideAnalysis();
    const top = slide.zones[0] || {};
    return {
      highestRiskZone: top.name || "Himalayan Belt",
      riskScore: `${top.landslide_risk_score ?? 0}% (${top.level || "Safe"})`,
      sensitiveZones: `${slide.summary.sensitive_zones} of ${slide.summary.total_zones}`,
      location: locStr,
      lastUpdated: nowStr
    };
  }
  if (layer === "Earthquake") {
    const eq = await fetchEarthquakeAnalysis();
    const bt = eq.backtest || {};
    return {
      events30d: `${eq.catalog_stats.recent_30d_events} (India Belt)`,
      maxMag365d: `M ${eq.catalog_stats.max_magnitude_365d}`,
      backtestHitRate: `${bt.recall_hit_rate_pct ?? 0}% (${bt.true_positives ?? 0}/${(bt.true_positives ?? 0) + (bt.missed_events ?? 0)})`,
      warningPrecision: `${bt.precision_pct ?? 0}%`,
      lastUpdated: nowStr
    };
  }
  return null;
}

function riskColorRedGreen(score) {
  if (score < 25) return ["Safe", "#16a34a"];
  if (score < 50) return ["Moderate", "#eab308"];
  if (score < 75) return ["High", "#f97316"];
  return ["Highly Sensitive", "#dc2626"];
}

async function fetchGovtAlerts() {
  if (cache.govt.data && Date.now() - cache.govt.ts < CACHE_TTL_MS) return cache.govt.data;
  const sachetAlerts = [];
  const pibReleases = [];

  try {
    const resp = await fetch("https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails", {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; PDEWS-DARSHak/1.0)", "Accept": "application/json" },
      signal: AbortSignal.timeout(6000)
    });
    if (resp.ok) {
      const raw = await resp.json();
      if (Array.isArray(raw)) {
        const sorted = [...raw].sort((a, b) => (a.actual_lang === "en" ? 0 : 1) - (b.actual_lang === "en" ? 0 : 1));
        for (const item of sorted.slice(0, 10)) {
          sachetAlerts.push({
            disaster_type: item.disaster_type || "Weather Advisory",
            area: item.area_description || "India",
            severity: item.severity || "ALERT",
            severity_level: item.severity_level || "Active",
            severity_color: item.severity_color || "orange",
            authority: item.alert_source || "NDMA SACHET",
            effective_from: item.effective_start_time || "Active Now",
            effective_until: item.effective_end_time || "",
            message: String(item.warning_message || "").trim(),
            lang: item.actual_lang || "en",
            url: "https://sachet.ndma.gov.in/"
          });
        }
      }
    }
  } catch (_) {}

  try {
    const resp = await fetch("https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3", {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; PDEWS-DARSHak/1.0)" },
      signal: AbortSignal.timeout(6000)
    });
    if (resp.ok) {
      const xml = await resp.text();
      const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
      for (const itemXml of items.slice(0, 8)) {
        const title = extractTag(itemXml, "title");
        const link = extractTag(itemXml, "link") || "https://pib.gov.in/";
        if (title) pibReleases.push({ title, link, source: "PIB India (pib.gov.in)" });
      }
    }
  } catch (_) {}

  const out = {
    source: "Government of India (NDMA SACHET & PIB India)",
    fetched_at: new Date().toISOString(),
    sachet_alerts: sachetAlerts,
    pib_releases: pibReleases
  };
  if (sachetAlerts.length || pibReleases.length) cache.govt = { ts: Date.now(), data: out };
  return out;
}

async function fetchLiveFloodAnalysis() {
  if (cache.flood.data && Date.now() - cache.flood.ts < CACHE_TTL_MS) return cache.flood.data;
  const basins = [
    { name: "Assam · Brahmaputra Basin", lat: 26.40, lng: 92.40, danger_q: 18000 },
    { name: "Bihar · Kosi River Basin", lat: 25.90, lng: 86.80, danger_q: 3500 },
    { name: "UP · Ganga (Varanasi)", lat: 25.31, lng: 83.01, danger_q: 5500 },
    { name: "Odisha · Mahanadi Delta", lat: 20.46, lng: 85.88, danger_q: 2800 },
    { name: "Andhra · Godavari Basin", lat: 17.00, lng: 81.78, danger_q: 4500 },
    { name: "Karnataka · Krishna (Raichur)", lat: 16.22, lng: 77.36, danger_q: 1500 },
    { name: "Kerala · Periyar Basin", lat: 10.12, lng: 76.35, danger_q: 650 },
    { name: "Gujarat · Tapi (Surat)", lat: 21.17, lng: 72.83, danger_q: 1800 },
    { name: "Delhi · Yamuna Floodplain", lat: 28.61, lng: 77.23, danger_q: 950 },
    { name: "West Bengal · Sundarbans", lat: 22.15, lng: 88.85, danger_q: 9000 },
    { name: "Maharashtra · Mumbai Coast", lat: 19.08, lng: 72.88, danger_q: 450 },
    { name: "Tamil Nadu · Chennai Basin", lat: 13.08, lng: 80.27, danger_q: 450 },
    { name: "Uttarakhand · Alaknanda", lat: 30.22, lng: 78.78, danger_q: 700 },
    { name: "Telangana · Musi / Hyderabad", lat: 17.39, lng: 78.49, danger_q: 400 }
  ];
  const lats = basins.map(b => b.lat).join(",");
  const lons = basins.map(b => b.lng).join(",");
  let weatherItems = [];
  let floodItems = [];
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure&daily=precipitation_sum&forecast_days=1&timezone=auto`,
      { headers: { "User-Agent": "PDEWS-DARSHak/1.0" }, signal: AbortSignal.timeout(6000) }
    );
    if (r.ok) {
      const p = await r.json();
      weatherItems = Array.isArray(p) ? p : [p];
    }
  } catch (_) {}
  try {
    const r = await fetch(
      `https://flood-api.open-meteo.com/v1/flood?latitude=${lats}&longitude=${lons}&daily=river_discharge&forecast_days=1`,
      { headers: { "User-Agent": "PDEWS-DARSHak/1.0" }, signal: AbortSignal.timeout(6000) }
    );
    if (r.ok) {
      const p = await r.json();
      floodItems = Array.isArray(p) ? p : [p];
    }
  } catch (_) {}

  const zones = basins.map((meta, idx) => {
    const w = weatherItems[idx] ? parseOpenMeteoPayload(weatherItems[idx]) : { daily_rain_mm: 0, raw_rain_mm: 0, condition: "Clear" };
    const fRaw = floodItems[idx] || {};
    const discharge = Number(((fRaw.daily && fRaw.daily.river_discharge) || [0])[0] || 0);
    const rain24 = Math.max(Number(w.daily_rain_mm || 0), Number(w.raw_rain_mm || 0));
    const qScore = Math.min(65, (discharge / Math.max(100, meta.danger_q)) * 42);
    const rScore = Math.min(65, (rain24 / 140) * 55);
    const floodScore = Math.round(Math.min(100, Math.max(3, qScore + rScore * 0.75)) * 10) / 10;
    const [level, color] = riskColorRedGreen(floodScore);
    return {
      name: meta.name,
      lat: meta.lat,
      lng: meta.lng,
      flood_risk_score: floodScore,
      safety_score: Math.round((100 - floodScore) * 10) / 10,
      level,
      color,
      river_discharge_m3s: Math.round(discharge * 10) / 10,
      danger_discharge_m3s: meta.danger_q,
      rainfall_24h_mm: Math.round(rain24 * 10) / 10,
      condition: w.condition || "Clear"
    };
  }).sort((a, b) => b.flood_risk_score - a.flood_risk_score);

  const highCnt = zones.filter(z => z.flood_risk_score >= 50).length;
  const out = {
    source: "Open-Meteo GloFAS River Flood API & Live Precipitation",
    updated_at: new Date().toISOString(),
    summary: {
      total_basins: zones.length,
      sensitive_basins: highCnt,
      safe_basins: zones.length - highCnt,
      max_flood_risk: zones[0] ? zones[0].flood_risk_score : 0
    },
    zones
  };
  cache.flood = { ts: Date.now(), data: out };
  return out;
}

async function fetchLiveLandslideAnalysis() {
  if (cache.landslide.data && Date.now() - cache.landslide.ts < CACHE_TTL_MS) return cache.landslide.data;
  const terrainZones = [
    { name: "Uttarakhand · Chamoli / Joshimath", lat: 30.55, lng: 79.56, slope_deg: 32, terrain_susc: 0.90 },
    { name: "Uttarakhand · Rudraprayag", lat: 30.28, lng: 78.98, slope_deg: 30, terrain_susc: 0.88 },
    { name: "Himachal · Shimla Hills", lat: 31.10, lng: 77.17, slope_deg: 27, terrain_susc: 0.82 },
    { name: "Himachal · Kullu Valley", lat: 31.96, lng: 77.11, slope_deg: 31, terrain_susc: 0.86 },
    { name: "Sikkim · Gangtok Belt", lat: 27.33, lng: 88.61, slope_deg: 29, terrain_susc: 0.85 },
    { name: "West Bengal · Darjeeling", lat: 27.04, lng: 88.26, slope_deg: 26, terrain_susc: 0.80 },
    { name: "Meghalaya · Cherrapunji", lat: 25.27, lng: 91.73, slope_deg: 24, terrain_susc: 0.78 },
    { name: "Arunachal · Itanagar Hills", lat: 27.08, lng: 93.61, slope_deg: 28, terrain_susc: 0.84 },
    { name: "Kerala · Wayanad Ghats", lat: 11.68, lng: 76.13, slope_deg: 23, terrain_susc: 0.75 },
    { name: "Kerala · Idukki High Range", lat: 9.85, lng: 76.97, slope_deg: 25, terrain_susc: 0.77 },
    { name: "Tamil Nadu · Nilgiris", lat: 11.41, lng: 76.70, slope_deg: 22, terrain_susc: 0.72 },
    { name: "Maharashtra · Ratnagiri Konkan", lat: 16.99, lng: 73.31, slope_deg: 19, terrain_susc: 0.65 },
    { name: "Karnataka · Raichur Plains (Safe)", lat: 16.22, lng: 77.36, slope_deg: 3, terrain_susc: 0.12 },
    { name: "UP · Lucknow Plains (Safe)", lat: 26.85, lng: 80.95, slope_deg: 2, terrain_susc: 0.10 }
  ];
  const lats = terrainZones.map(z => z.lat).join(",");
  const lons = terrainZones.map(z => z.lng).join(",");
  let weatherItems = [];
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure&daily=precipitation_sum&forecast_days=1&timezone=auto`,
      { headers: { "User-Agent": "PDEWS-DARSHak/1.0" }, signal: AbortSignal.timeout(6000) }
    );
    if (r.ok) {
      const p = await r.json();
      weatherItems = Array.isArray(p) ? p : [p];
    }
  } catch (_) {}

  const zones = terrainZones.map((meta, idx) => {
    const w = weatherItems[idx] ? parseOpenMeteoPayload(weatherItems[idx]) : { daily_rain_mm: 0, raw_rain_mm: 0, humidity_pct: 60, condition: "Clear" };
    const rain24 = Math.max(Number(w.daily_rain_mm || 0), Number(w.raw_rain_mm || 0));
    const hum = Number(w.humidity_pct || 60);
    const rainTrig = Math.min(1, rain24 / 95);
    const moistFactor = Math.max(0, (hum - 55) / 45) * 0.22;
    let rawRisk = meta.terrain_susc * 22 + meta.terrain_susc * 68 * rainTrig + meta.terrain_susc * 25 * moistFactor;
    if (meta.terrain_susc < 0.2 && rain24 < 40) rawRisk = Math.min(rawRisk, 8);
    const slideScore = Math.round(Math.min(100, Math.max(2, rawRisk)) * 10) / 10;
    const [level, color] = riskColorRedGreen(slideScore);
    return {
      name: meta.name,
      lat: meta.lat,
      lng: meta.lng,
      landslide_risk_score: slideScore,
      safety_score: Math.round((100 - slideScore) * 10) / 10,
      level,
      color,
      slope_deg: meta.slope_deg,
      rainfall_24h_mm: Math.round(rain24 * 10) / 10,
      humidity_pct: Math.round(hum),
      condition: w.condition || "Clear"
    };
  }).sort((a, b) => b.landslide_risk_score - a.landslide_risk_score);

  const highCnt = zones.filter(z => z.landslide_risk_score >= 50).length;
  const out = {
    source: "GSI Susceptibility + Live Open-Meteo Rainfall & Humidity Trigger",
    updated_at: new Date().toISOString(),
    summary: {
      total_zones: zones.length,
      sensitive_zones: highCnt,
      safe_zones: zones.length - highCnt,
      max_landslide_risk: zones[0] ? zones[0].landslide_risk_score : 0
    },
    zones
  };
  cache.landslide = { ts: Date.now(), data: out };
  return out;
}

function aqiCategoryColor(usAqi) {
  const v = Number(usAqi || 0);
  if (v <= 50) return ["Good", "#16a34a"];
  if (v <= 100) return ["Moderate", "#eab308"];
  if (v <= 150) return ["Sensitive", "#f97316"];
  if (v <= 200) return ["Unhealthy", "#dc2626"];
  if (v <= 300) return ["Very Unhealthy", "#9333ea"];
  return ["Hazardous", "#7f1d1d"];
}

async function fetchPointAqi(lat, lon) {
  try {
    const resp = await fetch(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=us_aqi,european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone`,
      { headers: { "User-Agent": "PDEWS-DARSHak/1.0" }, signal: AbortSignal.timeout(4500) }
    );
    if (resp.ok) {
      const data = await resp.json();
      const cur = data.current || {};
      const usAqi = Math.round(Number(cur.us_aqi ?? 60));
      const [category, color] = aqiCategoryColor(usAqi);
      return {
        us_aqi: usAqi,
        category,
        color,
        pm2_5: Math.round(Number(cur.pm2_5 ?? 16) * 10) / 10,
        pm10: Math.round(Number(cur.pm10 ?? 34) * 10) / 10,
        no2: Math.round(Number(cur.nitrogen_dioxide ?? 14) * 10) / 10,
        ozone: Math.round(Number(cur.ozone ?? 42) * 10) / 10
      };
    }
  } catch (_) {}
  const [category, color] = aqiCategoryColor(62);
  return { us_aqi: 62, category, color, pm2_5: 16.5, pm10: 34, no2: 14, ozone: 44 };
}

async function fetchLiveAqiAnalysis() {
  if (cache.aqi.data && Date.now() - cache.aqi.ts < CACHE_TTL_MS) return cache.aqi.data;
  const metaList = MONITORED_ZONES.filter(z => !z.name.includes("Bay of Bengal"));
  const lats = metaList.map(z => z.lat).join(",");
  const lons = metaList.map(z => z.lng).join(",");
  let items = [];
  try {
    const resp = await fetch(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}&current=us_aqi,european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone`,
      { headers: { "User-Agent": "PDEWS-DARSHak/1.0" }, signal: AbortSignal.timeout(6000) }
    );
    if (resp.ok) {
      const p = await resp.json();
      items = Array.isArray(p) ? p : [p];
    }
  } catch (_) {}

  const stations = metaList.map((meta, idx) => {
    const cur = (items[idx] && items[idx].current) || {};
    const usAqi = Math.round(Number(cur.us_aqi ?? 64));
    const [category, color] = aqiCategoryColor(usAqi);
    return {
      name: meta.name,
      lat: meta.lat,
      lng: meta.lng,
      us_aqi: usAqi,
      category,
      color,
      pm2_5: Math.round(Number(cur.pm2_5 ?? 18) * 10) / 10,
      pm10: Math.round(Number(cur.pm10 ?? 36) * 10) / 10,
      no2: Math.round(Number(cur.nitrogen_dioxide ?? 14) * 10) / 10,
      ozone: Math.round(Number(cur.ozone ?? 44) * 10) / 10
    };
  }).sort((a, b) => b.us_aqi - a.us_aqi);

  const unhealthy = stations.filter(s => s.us_aqi > 100).length;
  const goodCnt = stations.filter(s => s.us_aqi <= 50).length;
  const avgAqi = Math.round(stations.reduce((sum, s) => sum + s.us_aqi, 0) / Math.max(1, stations.length));
  const out = {
    source: "Open-Meteo Live Global Air Quality & CAMS API",
    updated_at: new Date().toISOString(),
    summary: {
      total_stations: stations.length,
      unhealthy_or_sensitive: unhealthy,
      good_stations: goodCnt,
      avg_aqi: avgAqi,
      max_aqi: stations[0] ? stations[0].us_aqi : 0,
      most_polluted_city: stations[0] ? stations[0].name : "India"
    },
    stations
  };
  cache.aqi = { ts: Date.now(), data: out };
  return out;
}

async function fetchEarthquakeAnalysis() {
  if (cache.earthquake.data && Date.now() - cache.earthquake.ts < CACHE_TTL_MS) return cache.earthquake.data;
  const seismicRegions = [
    { name: "Assam & Arunachal (Zone V)", lat: 26.8, lng: 93.2, bis_zone: 5 },
    { name: "Kashmir & Ladakh Belt (Zone V)", lat: 34.1, lng: 74.8, bis_zone: 5 },
    { name: "Andaman & Nicobar Arc (Zone V)", lat: 11.7, lng: 92.7, bis_zone: 5 },
    { name: "Uttarakhand · Chamoli (Zone V)", lat: 30.4, lng: 79.3, bis_zone: 5 },
    { name: "Kutch · Bhuj Rift (Zone V)", lat: 23.2, lng: 70.2, bis_zone: 5 },
    { name: "Himachal Himalaya (Zone IV-V)", lat: 31.6, lng: 77.1, bis_zone: 4 },
    { name: "Bihar–Nepal Foothills (Zone IV)", lat: 26.6, lng: 86.0, bis_zone: 4 },
    { name: "Delhi–NCR Seismic Belt (Zone IV)", lat: 28.6, lng: 77.2, bis_zone: 4 },
    { name: "Koyna–Satara Belt (Zone IV)", lat: 17.4, lng: 73.8, bis_zone: 4 },
    { name: "Deccan Shield · Raichur (Zone II)", lat: 16.2, lng: 77.4, bis_zone: 2 }
  ];

  const nowSec = Date.now() / 1000;
  const dayS = 86400;
  const startDt = new Date((nowSec - 365 * dayS) * 1000).toISOString().slice(0, 10);
  const url = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${startDt}&minmagnitude=3.5&minlatitude=6&maxlatitude=38&minlongitude=68&maxlongitude=98&limit=2000`;
  const events = [];
  try {
    const resp = await fetch(url, { headers: { "User-Agent": "PDEWS-DARSHak/1.0" }, signal: AbortSignal.timeout(7000) });
    if (resp.ok) {
      const payload = await resp.json();
      for (const feat of (payload.features || [])) {
        const props = feat.properties || {};
        const coords = (feat.geometry && feat.geometry.coordinates) || [];
        if (coords.length >= 2 && props.mag != null && props.time != null) {
          const tsSec = Number(props.time) / 1000;
          events.push({
            id: feat.id || "",
            place: props.place || "India Region",
            mag: Number(props.mag),
            depth_km: coords.length > 2 ? Math.round(Number(coords[2]) * 10) / 10 : 10,
            lat: Number(coords[1]),
            lng: Number(coords[0]),
            ts_sec: tsSec,
            time_iso: new Date(tsSec * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC"
          });
        }
      }
    }
  } catch (_) {}

  events.sort((a, b) => b.ts_sec - a.ts_sec);
  const recentQuakes = events.filter(e => (nowSec - e.ts_sec) <= 30 * dayS).slice(0, 25);

  const regions = seismicRegions.map(reg => {
    const near = events.filter(e => Math.abs(e.lat - reg.lat) <= 2.6 && Math.abs(e.lng - reg.lng) <= 2.6);
    const w30 = near.filter(e => (nowSec - e.ts_sec) <= 30 * dayS);
    const max30 = w30.reduce((m, e) => Math.max(m, e.mag), 0);
    const max365 = near.reduce((m, e) => Math.max(m, e.mag), 0);
    const baseZoneRisk = ({ 2: 5, 3: 18, 4: 34, 5: 50 })[reg.bis_zone] || 20;
    const clusterBoost = Math.min(35, w30.length * 6.5 + Math.max(0, max30 - 3.8) * 14);
    const hazardScore = Math.round(Math.min(96, baseZoneRisk + clusterBoost) * 10) / 10;
    const [level, color] = riskColorRedGreen(hazardScore);
    return {
      name: reg.name,
      lat: reg.lat,
      lng: reg.lng,
      bis_zone: reg.bis_zone,
      events_30d: w30.length,
      max_mag_30d: Math.round(max30 * 10) / 10,
      events_365d: near.length,
      max_mag_365d: Math.round(max365 * 10) / 10,
      hazard_score: hazardScore,
      m45_prob_30d_pct: Math.round(Math.min(92, hazardScore * 0.85) * 10) / 10,
      level,
      color
    };
  }).sort((a, b) => b.hazard_score - a.hazard_score);

  let tp = 0, fp = 0, fn = 0, tn = 0;
  const sampleChecks = [];
  for (let cursor = nowSec - 330 * dayS; cursor <= nowSec - 30 * dayS; cursor += 30 * dayS) {
    const winLabel = new Date(cursor * 1000).toISOString().slice(0, 10);
    for (const reg of seismicRegions) {
      const near = events.filter(e => Math.abs(e.lat - reg.lat) <= 2.6 && Math.abs(e.lng - reg.lng) <= 2.6);
      const lb = near.filter(e => e.ts_sec >= cursor - 30 * dayS && e.ts_sec < cursor);
      const la = near.filter(e => e.ts_sec >= cursor && e.ts_sec < cursor + 30 * dayS);
      const maxLb = lb.reduce((m, e) => Math.max(m, e.mag), 0);
      const maxLa = la.reduce((m, e) => Math.max(m, e.mag), 0);
      const warned = lb.length >= 2 || (reg.bis_zone >= 5 && maxLb >= 4.2);
      const actualM45 = maxLa >= 4.5;
      let outcome = "Correct Quiet Window";
      if (warned && actualM45) { tp++; outcome = "Accurate Warning"; }
      else if (warned && !actualM45) { fp++; outcome = "False Alarm"; }
      else if (!warned && actualM45) { fn++; outcome = "Missed M>=4.5 Event"; }
      else { tn++; }
      if (lb.length > 0 || actualM45) {
        sampleChecks.push({
          date: winLabel,
          region: reg.name,
          issued_warning: warned ? "Elevated Watch" : "Baseline Quiet",
          prior_30d_events: lb.length,
          actual_max_mag_next_30d: Math.round(maxLa * 10) / 10,
          outcome
        });
      }
    }
  }
  const totalW = Math.max(1, tp + fp + fn + tn);
  const precision = (tp + fp) > 0 ? Math.round((tp / (tp + fp)) * 1000) / 10 : 0;
  const recall = (tp + fn) > 0 ? Math.round((tp / (tp + fn)) * 1000) / 10 : 0;
  const accuracy = Math.round(((tp + tn) / totalW) * 1000) / 10;
  sampleChecks.sort((a, b) => (b.date + b.actual_max_mag_next_30d).localeCompare(a.date + a.actual_max_mag_next_30d));

  const out = {
    source: "USGS ComCat Live & 365-Day Historical Seismic Catalog (6°N-38°N, 68°E-98°E)",
    updated_at: new Date().toISOString(),
    catalog_stats: {
      total_events_365d: events.length,
      recent_30d_events: recentQuakes.length,
      max_magnitude_365d: Math.round(events.reduce((m, e) => Math.max(m, e.mag), 0) * 10) / 10
    },
    scientific_note: "Probabilistic 30-day M>=4.5 clustering & BIS Zone hazard index trained on real USGS India catalogs. Exact deterministic earthquake timing is not predictable; warning hit rates below come from retrospective 30-day rolling windows.",
    backtest: {
      windows_evaluated: totalW,
      warnings_issued: tp + fp,
      true_positives: tp,
      false_alarms: fp,
      missed_events: fn,
      true_negatives: tn,
      precision_pct: precision,
      recall_hit_rate_pct: recall,
      overall_accuracy_pct: accuracy,
      recent_verifications: sampleChecks.slice(0, 12)
    },
    regions,
    recent_earthquakes: recentQuakes
  };
  cache.earthquake = { ts: Date.now(), data: out };
  return out;
}

function nearestKnownPlace(lat, lng) {
  let best = null;
  let bestDist = Infinity;
  for (const loc of KNOWN_INDIAN_LOCATIONS) {
    const d = Math.hypot(lat - loc.lat, lng - loc.lng);
    if (d < bestDist) {
      bestDist = d;
      best = loc;
    }
  }
  if (best && bestDist <= 0.35) return best.name;
  if (best && bestDist <= 4.0) return `Near ${best.name}`;
  return `India (${Number(lat).toFixed(2)}°N, ${Number(lng).toFixed(2)}°E)`;
}

async function reverseGeocodeLocation(lat, lng) {
  const nLat = Number(lat);
  const nLng = Number(lng);
  const key = `${nLat.toFixed(2)}_${nLng.toFixed(2)}`;
  const hit = cache.reverse.get(key);
  if (hit) return hit;
  try {
    const params = new URLSearchParams({
      format: "jsonv2",
      lat: String(nLat),
      lon: String(nLng),
      addressdetails: "1"
    });
    const resp = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
      headers: { "User-Agent": "PDEWS-DARSHak/1.0" },
      signal: AbortSignal.timeout(3500)
    });
    if (resp.ok) {
      const data = await resp.json();
      const addr = data.address || {};
      const place = addr.city || addr.town || addr.village || addr.suburb || addr.municipality || addr.county || addr.state_district;
      const state = addr.state || addr.state_district;
      const label = (place && state && place !== state) ? `${place}, ${state}` : (place || state);
      if (label) {
        cache.reverse.set(key, label);
        return label;
      }
    }
  } catch (_) {}
  const fallback = nearestKnownPlace(nLat, nLng);
  cache.reverse.set(key, fallback);
  return fallback;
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

function computeSimulationTrajectory(simInput, combinedScore, dominant, hazardScores) {
  const lat0 = Number(simInput.latitude ?? 16.216);
  const lng0 = Number(simInput.longitude ?? 77.3566);
  const wind = Number(simInput.wind_speed_kmh || 0);
  const pres = Number(simInput.pressure_hpa || 1008);
  const rain = Number(simInput.rainfall_24h_mm || 0);
  const gauge = Number(simInput.river_gauge_above_danger_m || 0);
  const temp = Number(simInput.temperature_c || 30);
  const targetName = simInput.location_name || "Target Area";

  if (dominant === "cyclone" || (hazardScores.cyclone_risk || 0) >= 40) {
    // North Indian Ocean Coriolis steering toward WNW/NNW coast & inland dissipation
    const onEastCoast = lng0 >= 78.5;
    const dLat = 0.95;
    const dLng = onEastCoast ? -1.15 : 0.75;
    const wps = [
      { step: "T+0h", lat: +(lat0 - dLat * 1.4).toFixed(3), lng: +(lng0 - dLng * 1.4).toFixed(3), label: "Offshore Formation", detail: `${Math.round(wind * 0.78)} km/h · ${Math.round(pres + 8)} hPa` },
      { step: "T+12h", lat: +(lat0 - dLat * 0.7).toFixed(3), lng: +(lng0 - dLng * 0.7).toFixed(3), label: "Intensifying Vortex", detail: `${Math.round(wind * 0.9)} km/h · ${Math.round(pres + 3)} hPa` },
      { step: "T+24h", lat: +lat0.toFixed(3), lng: +lng0.toFixed(3), label: `Peak Impact · ${targetName}`, detail: `${Math.round(wind)} km/h · ${Math.round(pres)} hPa` },
      { step: "T+36h", lat: +(lat0 + dLat * 0.85).toFixed(3), lng: +(lng0 + dLng * 0.85).toFixed(3), label: "Inland Squall Track", detail: `${Math.round(wind * 0.65)} km/h · Heavy Rain` },
      { step: "T+48h", lat: +(lat0 + dLat * 1.55).toFixed(3), lng: +(lng0 + dLng * 1.55).toFixed(3), label: "Remnant Low", detail: `${Math.round(wind * 0.4)} km/h · Weakening` }
    ];
    return {
      hazard: "cyclone",
      color: "#ff3b5c",
      model_basis: "Engine Coriolis Steering & Wind-Shear Track (48h)",
      direction: onEastCoast ? "WNW/NNW Landfall Track" : "NNE/NE Coastal Recurved Track",
      cone_radius_km: Math.round(70 + wind * 0.65),
      summary: `48h forecast storm track passes directly over ${targetName} at ${Math.round(wind)} km/h before weakening inland.`,
      waypoints: wps
    };
  }

  if (dominant === "flood" || (hazardScores.flood_risk || 0) >= 35) {
    // Downstream river basin runoff toward Bay of Bengal / Arabian Sea drainage gradient
    const eastFlow = lng0 >= 76.5;
    const dLng = eastFlow ? 0.95 : -0.75;
    const dLat = -0.32;
    const wps = [
      { step: "T+0h", lat: +(lat0 - dLat * 0.6).toFixed(3), lng: +(lng0 - dLng * 0.6).toFixed(3), label: "Upstream Catchment", detail: `${Math.round(rain)} mm rain inflow` },
      { step: "T+6h", lat: +lat0.toFixed(3), lng: +lng0.toFixed(3), label: `Primary Gauge · ${targetName}`, detail: `+${gauge.toFixed(1)} m vs Danger` },
      { step: "T+18h", lat: +(lat0 + dLat * 0.8).toFixed(3), lng: +(lng0 + dLng * 0.8).toFixed(3), label: "Downstream Floodplain", detail: "Peak Crest Arrival" },
      { step: "T+36h", lat: +(lat0 + dLat * 1.5).toFixed(3), lng: +(lng0 + dLng * 1.5).toFixed(3), label: "Estuary / Delta Outflow", detail: "Recession Monitoring" }
    ];
    return {
      hazard: "flood",
      color: "#38bdf8",
      model_basis: "Engine Hydrological Crest & Basin Runoff Routing (36h)",
      direction: eastFlow ? "Downstream East/SE Basin Corridor" : "Downstream West Coastal Drainage",
      cone_radius_km: Math.round(45 + rain * 0.25),
      summary: `Flood wave propagates downstream along the ${targetName} basin corridor over 36h (${Math.round(rain)} mm rainfall, ${gauge >= 0 ? "+" : ""}${gauge.toFixed(1)} m stage).`,
      waypoints: wps
    };
  }

  if (dominant === "landslide" || (hazardScores.landslide_risk || 0) >= 30) {
    const wps = [
      { step: "T+0h", lat: +(lat0 + 0.25).toFixed(3), lng: +(lng0 + 0.15).toFixed(3), label: "Upper Ridge Saturation", detail: `${Math.round(rain)} mm trigger` },
      { step: "T+2h", lat: +lat0.toFixed(3), lng: +lng0.toFixed(3), label: `Slope Failure Zone · ${targetName}`, detail: "High Pore Pressure" },
      { step: "T+6h", lat: +(lat0 - 0.28).toFixed(3), lng: +(lng0 - 0.18).toFixed(3), label: "Valley Debris Runout", detail: "Road / Stream Blockage Risk" }
    ];
    return {
      hazard: "landslide",
      color: "#f97316",
      model_basis: "Engine Terrain Gradient & Debris-Flow Runout Path (6h)",
      direction: "Downslope Valley Drainage Channel",
      cone_radius_km: 35,
      summary: `Saturated hillslopes near ${targetName} show potential debris-flow runout down adjacent valley roads.`,
      waypoints: wps
    };
  }

  if (dominant === "heatwave" || temp >= 38) {
    const wps = [
      { step: "Day 1", lat: +lat0.toFixed(3), lng: +lng0.toFixed(3), label: `Thermal Core · ${targetName}`, detail: `${Math.round(temp)}°C Peak` },
      { step: "Day 2", lat: +(lat0 + 0.45).toFixed(3), lng: +(lng0 + 0.65).toFixed(3), label: "Eastward Plume Advection", detail: `${Math.round(temp - 1)}°C Sustained` },
      { step: "Day 3", lat: +(lat0 + 0.75).toFixed(3), lng: +(lng0 + 1.25).toFixed(3), label: "Plains Expansion Zone", detail: `${Math.round(temp - 2)}°C Advisory` }
    ];
    return {
      hazard: "heatwave",
      color: "#ef4444",
      model_basis: "Engine Thermal Plume Advection Trajectory (72h)",
      direction: "ENE Warm Air-Mass Drift",
      cone_radius_km: 120,
      summary: `Extreme heat core around ${targetName} (${Math.round(temp)}°C) expands eastward over adjacent interior plains.`,
      waypoints: wps
    };
  }

  return {
    hazard: dominant,
    color: "#22c55e",
    model_basis: "Engine Baseline Meteorological Drift (24h)",
    direction: "Stable Regional Circulation",
    cone_radius_km: 30,
    summary: `Conditions around ${targetName} remain stable along normal atmospheric drift (${Math.round(combinedScore)}% combined risk).`,
    waypoints: [
      { step: "T+0h", lat: +lat0.toFixed(3), lng: +lng0.toFixed(3), label: targetName, detail: "Normal Baseline" },
      { step: "T+24h", lat: +(lat0 + 0.25).toFixed(3), lng: +(lng0 + 0.35).toFixed(3), label: "Downwind Monitor", detail: "Safe Threshold" }
    ]
  };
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
    expected_path: computeSimulationTrajectory(simInput, combined, dominant, {
      cyclone_risk: cycloneRisk,
      flood_risk: floodRisk,
      heatwave_risk: heatwaveRisk,
      landslide_risk: landslideRisk
    }),
    automated_notification_triggered: level === "High" || level === "Critical",
    authority_approval_required: false
  };
}

function jsonResponse(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      ...extraHeaders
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
    const [w, placeName] = await Promise.all([fetchLiveWeather(lat, lng), reverseGeocodeLocation(lat, lng)]);
    return jsonResponse(200, computeLiveRiskScore(lat, lng, w, placeName));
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
  if (pathname === "/locations/reverse") {
    const name = await reverseGeocodeLocation(lat, lng);
    return jsonResponse(200, { name, lat, lng });
  }
  if (pathname === "/locations/search") {
    return jsonResponse(200, await searchIndianLocation(qs.q || ""));
  }
  if (pathname === "/govt/alerts") {
    return jsonResponse(200, await fetchGovtAlerts());
  }
  if (pathname === "/flood/analysis") {
    return jsonResponse(200, await fetchLiveFloodAnalysis());
  }
  if (pathname === "/landslide/analysis") {
    return jsonResponse(200, await fetchLiveLandslideAnalysis());
  }
  if (pathname === "/aqi/analysis") {
    return jsonResponse(200, await fetchLiveAqiAnalysis());
  }
  if (pathname === "/earthquake/analysis") {
    return jsonResponse(200, await fetchEarthquakeAnalysis());
  }
  if (pathname === "/profile" && event.httpMethod === "GET") {
    const userKey = resolveUserKey(qs, body);
    return jsonResponse(200, await readCloudProfile(event, userKey), { "Cache-Control": "no-store" });
  }
  if (pathname === "/profile" && event.httpMethod === "PUT") {
    const userKey = resolveUserKey(qs, body);
    return jsonResponse(200, await writeCloudProfile(event, userKey, body), { "Cache-Control": "no-store" });
  }
  if (pathname === "/profile/message" && event.httpMethod === "POST") {
    if (!String(body.message || "").trim()) return jsonResponse(400, { detail: "Message cannot be empty." });
    return jsonResponse(200, await saveCloudFeedback(event, body), { "Cache-Control": "no-store" });
  }
  if (pathname === "/profile/messages" && event.httpMethod === "GET") {
    return jsonResponse(200, await listCloudFeedbacks(event, qs.limit), { "Cache-Control": "no-store" });
  }
  if (pathname === "/auth/session" && event.httpMethod === "POST") {
    const name = String(body.name || "").trim();
    const phone = String(body.phone || "").trim();
    if (!name || !phone) return jsonResponse(400, { detail: "Name and phone are required." });
    const userKey = resolveUserKey(qs, { phone });
    const existing = await readCloudProfile(event, userKey);
    const hasCustomName = existing.name && existing.name !== DEFAULT_PROFILE.name && existing.name !== "DARSHak User";
    const saved = await writeCloudProfile(event, userKey, {
      name: hasCustomName ? existing.name : name,
      phone: existing.phone || phone
    });
    return jsonResponse(200, { name: saved.name, phone: saved.phone, mode: "registered" }, { "Cache-Control": "no-store" });
  }
  if (pathname === "/auth/google" && event.httpMethod === "POST") {
    const name = String(body.name || "Google User").trim();
    const email = String(body.email || "").trim();
    const picture = String(body.picture || "").trim();
    const userKey = resolveUserKey(qs, { email });
    const existing = await readCloudProfile(event, userKey);
    const hasCustomName = existing.name && existing.name !== DEFAULT_PROFILE.name && existing.name !== "DARSHak User" && existing.name !== "Google User";
    const saved = await writeCloudProfile(event, userKey, {
      name: hasCustomName ? existing.name : name,
      email: existing.email || email,
      picture: picture || existing.picture || ""
    });
    return jsonResponse(200, {
      name: saved.name,
      email: saved.email || email,
      picture: saved.picture || picture,
      sub: body.sub || "",
      mode: "google",
      createdAt: body.createdAt || ""
    }, { "Cache-Control": "no-store" });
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
