// =====================================================================
// PDEWS / DARSHak Frontend API Layer
// Auto-detects backend: when served via FastAPI (/ui), calls real API.
// When opened as a local file (file://), falls back to built-in mock data.
// Manual override: set window.DARSHAK_USE_MOCK / window.DARSHAK_API_BASE_URL
// (or window.PDEWS_USE_MOCK / window.AEGIS_API_BASE_URL).
// =====================================================================

const USE_MOCK = (function () {
  if (typeof window !== "undefined" && window.DARSHAK_USE_MOCK !== undefined) return window.DARSHAK_USE_MOCK !== false;
  if (typeof window !== "undefined" && window.PDEWS_USE_MOCK !== undefined) return window.PDEWS_USE_MOCK;
  if (typeof window !== "undefined" && (window.DARSHAK_API_BASE_URL || window.AEGIS_API_BASE_URL)) return false;
  if (typeof window !== "undefined" && window.location.protocol === "file:") return true;
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/ui")) return false;
  if (typeof window !== "undefined" && window.location.hostname && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") return false;
  return true;
})();

const BASE_URL = (function () {
  if (typeof window !== "undefined" && window.DARSHAK_API_BASE_URL) return window.DARSHAK_API_BASE_URL;
  if (typeof window !== "undefined" && window.AEGIS_API_BASE_URL) return window.AEGIS_API_BASE_URL;
  if (typeof window !== "undefined" && !USE_MOCK) {
    if (window.location.pathname && window.location.pathname.startsWith("/ui")) {
      return window.location.origin;
    }
    return `${window.location.origin}/.netlify/functions/live-api`;
  }
  return "";
})();

if (typeof window !== "undefined") {
  window.DARSHAK_GOOGLE_CLIENT_ID = window.DARSHAK_GOOGLE_CLIENT_ID || "941504830305-8b9vqn3bebb2b6vs34cua3476bi11hvc.apps.googleusercontent.com";
}

const LOCATIONS = {
  "Lucknow, Uttar Pradesh": { lat: 26.8467, lng: 80.9462 },
  "Agra, Uttar Pradesh": { lat: 27.1767, lng: 78.0081 },
  "New Delhi, Delhi": { lat: 28.6139, lng: 77.2090 },
  "Mumbai, Maharashtra": { lat: 19.0760, lng: 72.8777 },
  "Kolkata, West Bengal": { lat: 22.5726, lng: 88.3639 },
  "Chennai, Tamil Nadu": { lat: 13.0827, lng: 80.2707 },
  "Bengaluru, Karnataka": { lat: 12.9716, lng: 77.5946 },
  "Guwahati, Assam": { lat: 26.1445, lng: 91.7362 },
  "Raichur, Karnataka": { lat: 16.2160, lng: 77.3566 }
};

const LOCAL_INDIA_BOUNDARIES_URL = "data/india-adm1.geojson";
const LOCAL_INDIA_OUTLINE_URL = "data/india-adm0.geojson";
const INDIA_BOUNDARIES_URL = "https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/IND/ADM1/geoBoundaries-IND-ADM1_simplified.geojson";
const INDIA_OUTLINE_URL = "https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/IND/ADM0/geoBoundaries-IND-ADM0_simplified.geojson";
let indiaBoundariesPromise;
let indiaOutlinePromise;
let lastGeocodeAt = 0;
const geocodeCache = {};

const mockFallback = {
  "alerts.json": {
    "active": true,
    "title": "Cyclone Akvan heads for the Andhra Pradesh coast",
    "description": "Very severe cyclonic storm expected to cross between Nellore and Tuni around noon on 20 Nov, with winds of 120–130 km/h and gusts to 145 km/h. A storm surge of 1–1.5 m is forecast in six coastal districts.",
    "location": "Andhra Pradesh and Yanam coasts",
    "level": "Critical",
    "updated": "IMD bulletin, 17 Nov 2026, 02:30 IST"
  },
  "weather.json": {
    "label": "Cyclone",
    "condition": "Very severe cyclonic storm",
    "horizon": "Landfall, 20 Nov",
    "rainfall": "≥210 mm (isolated)",
    "windSpeed": "120–130 km/h",
    "pressure": "1002 hPa (16 Nov)"
  },
  "risk-zones.json": {
    "zones": [
      { "name": "Storm core, Bay of Bengal", "lat": 12.2, "lng": 85.7, "score": 30, "level": "High", "weight": 0.8 },
      { "name": "Nellore–Prakasam coast", "lat": 15.2, "lng": 80.2, "score": 28, "level": "High", "weight": 0.84 },
      { "name": "Krishna–Machilipatnam coast", "lat": 16.2, "lng": 81.1, "score": 12, "level": "Critical", "weight": 1 },
      { "name": "East Godavari–Kakinada coast", "lat": 17, "lng": 82.2, "score": 30, "level": "High", "weight": 0.82 },
      { "name": "Ganjam–Gopalpur, Odisha", "lat": 19.3, "lng": 84.9, "score": 36, "level": "High", "weight": 0.78 },
      { "name": "North Tamil Nadu & Puducherry", "lat": 11.9, "lng": 79.8, "score": 55, "level": "Moderate", "weight": 0.45 },
      { "name": "South Bengal coast", "lat": 22.2, "lng": 88.2, "score": 48, "level": "Moderate", "weight": 0.5 },
      { "name": "Lucknow Region", "lat": 26.8467, "lng": 80.9462, "score": 72, "level": "Moderate", "weight": 0.32 }
    ]
  },
  "news.json": {
    "items": [
      {
        "id": 1,
        "type": "Cyclone",
        "headline": "IMD: Cyclone Akvan to reach the Andhra coast on 20 November",
        "source": "India Meteorological Department",
        "time": "17 Nov, 02:30 IST",
        "image": "https://images.unsplash.com/photo-1527482797697-8795b05a13fe?auto=format&fit=crop&w=360&q=80",
        "summary": "The storm stalled over the central Bay of Bengal overnight. It is expected to become a very severe cyclonic storm before landfall between Nellore and Tuni."
      },
      {
        "id": 2,
        "type": "Cyclone",
        "headline": "Odisha deploys 74 rescue teams and begins early evacuations",
        "source": "Business Standard (PTI)",
        "time": "17 Nov, 10:05 IST",
        "image": "https://images.unsplash.com/photo-1527482797697-8795b05a13fe?auto=format&fit=crop&w=360&q=80",
        "summary": "Collectors in several southern districts have been told to move people out of landslide-prone areas and open relief centres."
      },
      {
        "id": 3,
        "type": "Rainfall",
        "headline": "Extremely heavy rain possible on the north Andhra coast",
        "source": "India Meteorological Department",
        "time": "17 Nov, 02:30 IST",
        "image": "https://images.unsplash.com/photo-1519692933481-e162a57d6721?auto=format&fit=crop&w=360&q=80",
        "summary": "Isolated falls of 21 cm or more are forecast on 19 and 20 November, with heavy rain across coastal Andhra Pradesh and Odisha."
      },
      {
        "id": 4,
        "type": "Flood",
        "headline": "Storm surge of 1–1.5 m expected at landfall in six Andhra districts",
        "source": "India Meteorological Department",
        "time": "16 Nov, 16:00 IST",
        "image": "https://images.unsplash.com/photo-1547683905-f686c993aae5?auto=format&fit=crop&w=360&q=80",
        "summary": "Low-lying areas of Prakasam, Bapatla, Krishna, West Godavari, Konaseema and Kakinada could flood, most of all in Bapatla, Krishna and West Godavari."
      },
      {
        "id": 5,
        "type": "Cyclone",
        "headline": "Trawlers recalled and fishing halted at Visakhapatnam",
        "source": "Business Standard (citing The Hindu)",
        "time": "17 Nov, 10:05 IST",
        "image": "https://images.unsplash.com/photo-1527482797697-8795b05a13fe?auto=format&fit=crop&w=360&q=80",
        "summary": "Fisheries officials and the Coast Guard have asked boats to return, and marine work at the fishing harbour is on hold."
      }
    ]
  },
  "profile.json": {
    "name": "",
    "email": "",
    "phone": "",
    "location": "",
    "lat": null,
    "lng": null,
    "familyContacts": [],
    "emergencyContact": "",
    "bloodGroup": "",
    "otherInfo": "",
    "preferences": { "smsAlerts": false, "emailAlerts": false, "appAlerts": false }
  },
  "live-data.json": {
    "Risk Zones": {
      "windSpeed": "120–130 km/h (landfall)",
      "pressure": "1002 hPa (16 Nov)",
      "location": "Nellore–Tuni coast",
      "lastUpdated": "17 Nov, 02:30 IST"
    },
    "Cyclone": {
      "status": "Cyclonic storm, 62–88 km/h",
      "location": "12.2°N, 85.7°E",
      "motion": "NNW, then WNW",
      "windSpeed": "120–130 km/h at landfall",
      "gusts": "145 km/h at landfall",
      "pressure": "1002 hPa (16 Nov)",
      "pattern": "Convection W & NW (16 Nov)",
      "landfall": "Nellore–Tuni, 20 Nov noon",
      "lastUpdated": "17 Nov, 02:30 IST",
      "timeline": [
        { "time": "17 Nov, evening", "text": "Severe cyclonic storm over the west-central Bay of Bengal" },
        { "time": "19 Nov, late", "text": "Very severe cyclonic storm: winds 115–125 km/h, gusts 140 km/h" },
        { "time": "20 Nov, about 11:30 IST", "text": "Landfall between Nellore and Tuni: winds 120–130 km/h, gusts 145 km/h" },
        { "time": "20 Nov, late", "text": "Over land, winds ease to 90–100 km/h" }
      ],
      "note": "Solid line: observed track (IMD). Dashed line and dots: approximate path, because IMD gives the direction and landfall window, not every point. IMD orange alert for Andhra Pradesh and south Odisha coasts (17 Nov)."
    },
    "Rainfall": {
      "rainfall": "≥210 mm / 24h (isolated)",
      "intensity": "Extremely heavy",
      "location": "North coastal Andhra",
      "lastUpdated": "IMD forecast, 17 Nov"
    },
    "Flood": {
      "affectedArea": "Prakasam to Kakinada coast",
      "alertLevel": "Storm surge 1–1.5 m",
      "location": "Six Andhra districts",
      "lastUpdated": "IMD, 16 Nov, 16:00 IST"
    },
    "Wind": {
      "windSpeed": "120–130 km/h (landfall)",
      "gusts": "145 km/h (landfall)",
      "direction": "Anticlockwise, moving NNW",
      "location": "Nellore–Tuni coast",
      "lastUpdated": "IMD forecast, 17 Nov"
    },
    "AQI": {
      "usAqi": "84 AQI",
      "category": "Moderate",
      "pm25": "27.4 µg/m³",
      "pm10": "54.2 µg/m³",
      "location": "Raichur, Karnataka",
      "lastUpdated": "Live Demo Snapshot"
    },
    "Pressure": {
      "pressure": "1002 hPa (16 Nov)",
      "trend": "Not reported since 16 Nov",
      "location": "11.7°N, 86.0°E",
      "lastUpdated": "16 Nov, 11:30 IST"
    }
  },
  "cyclone-track.json": {
    "name": "Akvan",
    "category": "Cyclonic storm",
    "asOf": "17 Nov 2026, 02:30 IST",
    "source": "IMD national bulletin of 17 Nov 2026 (02:30 IST position) and IMD forecasts as reported by news agencies",
    "nameOrigin": "Name contributed by Iran for the North Indian Ocean list",
    "imdAlert": "Orange alert for Andhra Pradesh and adjoining south Odisha coasts (17 Nov)",
    "current": {
      "time": "17 Nov, 02:30 IST",
      "lat": 12.2,
      "lng": 85.7,
      "category": "Cyclonic storm",
      "windRange": "62–88 km/h",
      "motion": "NNW, after nearly stalling for 9 hours",
      "bearingDeg": 337.5,
      "distances": "610 km E of Chennai · 670 km SSE of Visakhapatnam · 660 km SE of Machilipatnam (IMD, 16 Nov 20:30 IST)"
    },
    "observed": [
      {
        "time": "16 Nov, 11:30 IST",
        "lat": 11.7,
        "lng": 86,
        "category": "Deep depression",
        "wind": "55 km/h",
        "gust": "70 km/h",
        "motion": "NNW at 17 km/h"
      },
      {
        "time": "17 Nov, 02:30 IST",
        "lat": 12.2,
        "lng": 85.7,
        "category": "Cyclonic storm"
      }
    ],
    "pathNote": "Points after 02:30 IST on 17 Nov are schematic. IMD gives the direction, timing and landfall window, not these exact positions.",
    "path": [
      { "time": "17 Nov, evening", "lat": 13.4, "lng": 85.2, "category": "Severe cyclonic storm" },
      { "time": "19 Nov, late", "lat": 15.2, "lng": 82.5, "category": "Very severe cyclonic storm", "wind": "115–125 km/h", "gust": "140 km/h" }
    ],
    "landfall": {
      "window": "Between Nellore and Tuni, Andhra Pradesh and Yanam coasts",
      "time": "Around noon, Friday 20 Nov 2026",
      "wind": "120–130 km/h",
      "gust": "145 km/h",
      "point": { "lat": 16.2, "lng": 81.1 },
      "coastline": [
        [14.4, 80.15], [15.2, 80.25], [15.83, 80.35], [15.9, 80.47],
        [16.19, 81.13], [16.42, 81.7], [16.6, 82], [16.99, 82.25], [17.36, 82.55]
      ]
    },
    "surge": {
      "height": "1–1.5 m above the tide",
      "districts": "Prakasam, Bapatla, Krishna, West Godavari, Konaseema, Kakinada",
      "polygon": [
        [15.83, 80.35], [15.9, 80.47], [16.19, 81.13], [16.42, 81.7],
        [16.6, 82], [16.99, 82.25], [16.85, 82.02], [16.65, 81.85],
        [16.3, 81.4], [16.1, 80.95], [15.85, 80.25], [15.8, 80.1]
      ]
    },
    "pattern": {
      "summary": "Strong convection west and north-west of the centre",
      "environment": "Sea surface 29–30 °C; wind shear 20–25 knots (JTWC, 16 Nov)"
    },
    "pressure": "1002 hPa at 11:30 IST on 16 Nov (deep depression stage)"
  }
};

let profileDraft = null;
const mockCache = {};

async function loginOrRegister(payload) {
  const session = USE_MOCK
    ? { name: payload.name, phone: payload.phone, mode: "registered", createdAt: new Date().toISOString() }
    : await requestApi("/auth/session", { method: "POST", body: JSON.stringify(payload) });
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.setItem("darshak.session", JSON.stringify(session));
  }
  if (!USE_MOCK && typeof localStorage !== "undefined") {
    try { localStorage.setItem("darshak.session", JSON.stringify({ name: session.name, mode: session.mode, userKey: getProfileUserKeyFromSession(session) })); } catch (_) {}
  }
  return session;
}

function getProfileUserKeyFromSession(session) {
  const raw = (session && (session.email || session.phone || session.sub || session.userKey)) || "default";
  return String(raw).trim().toLowerCase() || "default";
}

async function loginWithGoogle(googleUser) {
  const payload = {
    name: googleUser.name || "Google User",
    email: googleUser.email || "",
    picture: googleUser.picture || "",
    sub: googleUser.sub || "",
    mode: "google",
    createdAt: new Date().toISOString()
  };
  const session = USE_MOCK
    ? payload
    : await requestApi("/auth/google", { method: "POST", body: JSON.stringify(payload) });
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.setItem("darshak.session", JSON.stringify(session));
  }
  if (!USE_MOCK && typeof localStorage !== "undefined") {
    try { localStorage.setItem("darshak.session", JSON.stringify(session)); } catch (_) {}
  }
  const currentProfile = await getProfile();
  const resolvedName = currentProfile.name && currentProfile.name !== "DARSHAK User" && currentProfile.name !== "DARSHak User" && currentProfile.name !== "Google User"
    ? currentProfile.name
    : (session.name || currentProfile.name);
  const resolvedEmail = currentProfile.email || session.email || "";
  const resolvedPicture = session.picture || currentProfile.picture || "";
  if (resolvedName !== currentProfile.name || resolvedEmail !== currentProfile.email || resolvedPicture !== (currentProfile.picture || "")) {
    await saveProfile({
      ...currentProfile,
      name: resolvedName,
      email: resolvedEmail,
      picture: resolvedPicture
    });
  }
  return session;
}

async function continueAsGuest() {
  const session = USE_MOCK
    ? { name: "Guest", phone: null, mode: "guest", createdAt: new Date().toISOString() }
    : await requestApi("/auth/guest", { method: "POST", body: JSON.stringify({}) });
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.setItem("darshak.session", JSON.stringify(session));
  }
  return session;
}

function getSession() {
  if (typeof sessionStorage !== "undefined") {
    try {
      const s = JSON.parse(sessionStorage.getItem("darshak.session"));
      if (s) return s;
    } catch (_) {}
  }
  if (!USE_MOCK && typeof localStorage !== "undefined") {
    try {
      const persisted = JSON.parse(localStorage.getItem("darshak.session"));
      if (persisted) return persisted;
    } catch (_) {}
  }
  return null;
}

function clearSession() {
  profileDraft = null;
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.removeItem("darshak.session");
    sessionStorage.removeItem("darshak.profile.details");
  }
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.removeItem("darshak.session");
      localStorage.removeItem("darshak.profile.details");
      localStorage.removeItem("darshak.location");
    } catch (_) {}
  }
}

function getSavedLocation() {
  if (!USE_MOCK) return null;
  if (typeof localStorage === "undefined") return null;
  try {
    const saved = JSON.parse(localStorage.getItem("darshak.location"));
    if (saved && saved.name && Number.isFinite(Number(saved.lat)) && Number.isFinite(Number(saved.lng))) {
      return { name: saved.name, lat: Number(saved.lat), lng: Number(saved.lng) };
    }
  } catch (_) {}
  return null;
}

function getLocations() {
  return Object.entries(LOCATIONS).map(([name, coordinates]) => ({ name, ...coordinates }));
}

async function fetchJsonCached(url, cacheName) {
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const cache = await window.caches.open("darshak-geo-v1");
      const cached = await cache.match(url);
      if (cached && cached.ok) return cached.json();
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${cacheName} is unavailable (${response.status}).`);
      cache.put(url, response.clone()).catch(() => {});
      return response.json();
    } catch (error) {
      if (error && error.message && error.message.includes("unavailable")) throw error;
    }
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${cacheName} is unavailable (${response.status}).`);
  return response.json();
}

async function getIndiaBoundaries() {
  if (!indiaBoundariesPromise) {
    const load = (typeof window !== "undefined" && window.location.protocol !== "file:")
      ? fetchJsonCached(LOCAL_INDIA_BOUNDARIES_URL, "India boundaries").catch(() => fetchJsonCached(INDIA_BOUNDARIES_URL, "India boundaries"))
      : fetchJsonCached(INDIA_BOUNDARIES_URL, "India boundaries");
    indiaBoundariesPromise = load.catch(error => {
      indiaBoundariesPromise = null;
      throw error;
    });
  }
  return indiaBoundariesPromise;
}

async function getIndiaOutline() {
  if (!indiaOutlinePromise) {
    const load = (typeof window !== "undefined" && window.location.protocol !== "file:")
      ? fetchJsonCached(LOCAL_INDIA_OUTLINE_URL, "India outline").catch(() => fetchJsonCached(INDIA_OUTLINE_URL, "India outline"))
      : fetchJsonCached(INDIA_OUTLINE_URL, "India outline");
    indiaOutlinePromise = load.catch(error => {
      indiaOutlinePromise = null;
      throw error;
    });
  }
  return indiaOutlinePromise;
}

function getActiveSimulation() {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem("darshak.active_simulation");
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function setActiveSimulation(simResult) {
  if (typeof sessionStorage === "undefined" || !simResult) return;
  try {
    sessionStorage.setItem("darshak.active_simulation", JSON.stringify(simResult));
  } catch (_) {}
}

function clearActiveSimulation() {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.removeItem("darshak.active_simulation");
}

async function searchIndianLocation(query) {
  const normalized = String(query || "").trim();
  if (!normalized) return null;
  const localMatch = getLocations().find(location =>
    location.name.toLowerCase() === normalized.toLowerCase() ||
    location.name.split(",")[0].toLowerCase() === normalized.toLowerCase()
  );
  if (localMatch) return localMatch;
  if (!USE_MOCK) return requestApi(`/locations/search?q=${encodeURIComponent(normalized)}`);
  const cacheKey = normalized.toLowerCase();
  if (geocodeCache[cacheKey]) return geocodeCache[cacheKey];

  const wait = Math.max(0, 1100 - (Date.now() - lastGeocodeAt));
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  lastGeocodeAt = Date.now();
  let response;
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.search = new URLSearchParams({
      q: normalized,
      format: "jsonv2",
      countrycodes: "in",
      addressdetails: "1",
      limit: "1"
    });
    response = await fetch(url.toString());
  } catch (_) {
    throw new Error("Place search is unavailable. Check your connection and try again.");
  }
  if (!response.ok) throw new Error(`Place search failed (${response.status}).`);
  const results = await response.json();
  if (!results.length) return null;

  const result = results[0];
  const address = result.address || {};
  const name = address.city || address.town || address.village ||
    address.municipality || address.county || normalized;
  const state = address.state || address.state_district;
  const location = {
    name: state ? `${name}, ${state}` : name,
    lat: Number(result.lat),
    lng: Number(result.lon)
  };
  geocodeCache[cacheKey] = location;
  return location;
}

const reverseGeocodeCache = {};

function findNearestLocalPlace(lat, lng) {
  let best = null;
  let bestDist = Infinity;
  for (const loc of getLocations()) {
    const d = Math.hypot(Number(lat) - loc.lat, Number(lng) - loc.lng);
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
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return null;
  const cacheKey = `${nLat.toFixed(2)}_${nLng.toFixed(2)}`;
  if (reverseGeocodeCache[cacheKey]) return reverseGeocodeCache[cacheKey];

  if (!USE_MOCK) {
    try {
      const res = await requestApi(`/locations/reverse?lat=${encodeURIComponent(nLat)}&lng=${encodeURIComponent(nLng)}`);
      if (res && res.name) {
        reverseGeocodeCache[cacheKey] = res;
        return res;
      }
    } catch (_) {}
  }

  const canFetchOnline =
    typeof fetch === "function" &&
    (typeof window === "undefined" || !window.location || window.location.protocol !== "file:");
  if (canFetchOnline) {
    try {
      const url = new URL("https://nominatim.openstreetmap.org/reverse");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("lat", String(nLat));
      url.searchParams.set("lon", String(nLng));
      url.searchParams.set("addressdetails", "1");
      const resp = await fetch(url.toString());
      if (resp.ok) {
        const data = await resp.json();
        const addr = (data && data.address) || {};
        const place = addr.city || addr.town || addr.village || addr.suburb || addr.municipality || addr.county || addr.state_district;
        const state = addr.state || addr.state_district;
        const name = (place && state && place !== state) ? `${place}, ${state}` : (place || state);
        if (name) {
          const out = { name, lat: nLat, lng: nLng };
          reverseGeocodeCache[cacheKey] = out;
          return out;
        }
      }
    } catch (_) {}
  }

  const fallback = { name: findNearestLocalPlace(nLat, nLng), lat: nLat, lng: nLng };
  reverseGeocodeCache[cacheKey] = fallback;
  return fallback;
}

async function requestApi(path, options) {
  if (!BASE_URL) throw new Error("Connect a backend by setting DARSHAK_API_BASE_URL before disabling mock data.");
  let response;
  try {
    response = await fetch(`${BASE_URL.replace(/\/$/, "")}${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options && options.headers) }
    });
  } catch (error) {
    throw new Error("We couldn't connect to the service. Please check your connection and try again.");
  }
  if (!response.ok) throw new Error(`The service returned an error (${response.status}). Please try again later.`);
  return response.status === 204 ? null : response.json();
}

async function getMockFile(filename) {
  if (mockCache[filename]) return mockCache[filename];
  if (typeof window !== "undefined" && window.location.protocol === "file:") {
    mockCache[filename] = mockFallback[filename];
    return mockCache[filename];
  }
  try {
    const response = await fetch(`data/mock/${filename}`);
    if (!response.ok) throw new Error(`Could not load ${filename} (${response.status}).`);
    mockCache[filename] = await response.json();
    return mockCache[filename];
  } catch (error) {
    throw new Error("We couldn't load the demo data. Please check that the project files are available and try again.");
  }
}

async function apiGet(path, filename, select) {
  const result = USE_MOCK ? await getMockFile(filename) : await requestApi(path);
  return select ? select(result) : result;
}

async function getActiveAlert() {
  return apiGet("/alerts/active", "alerts.json", data => data.active ? data : null);
}

async function getSafetyScore(lat, lng) {
  if (!USE_MOCK) return requestApi(`/risk/score?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`);
  const zones = await getRiskZones("Risk Zones");
  return zones.zones.find(zone => Math.abs(zone.lat - lat) < 3 && Math.abs(zone.lng - lng) < 4) || null;
}

async function getWeather(lat, lng) {
  return apiGet(`/weather?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`, "weather.json");
}

async function getNews() {
  return apiGet("/news", "news.json", data => data.items);
}

async function getRiskZones(type) {
  if (!USE_MOCK) return requestApi(`/risk/zones?type=${encodeURIComponent(type)}`);
  const data = await getMockFile("risk-zones.json");
  return { ...data, type };
}

async function getLiveData(type, lat = 16.216, lng = 77.356) {
  if (!USE_MOCK) return requestApi(`/map/live-data?layer=${encodeURIComponent(type)}&lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`);
  const data = await getMockFile("live-data.json");
  return data[type] || null;
}

async function getCycloneTrack() {
  return apiGet("/cyclone/track", "cyclone-track.json");
}

function getProfileUserKey() {
  return getProfileUserKeyFromSession(getSession());
}

async function getProfile() {
  if (!USE_MOCK) {
    // Clear any legacy local browser profile details so sensitive fields reside only in cloud
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.removeItem("darshak.profile.details");
        localStorage.removeItem("darshak.location");
      } catch (_) {}
    }
    if (typeof sessionStorage !== "undefined") {
      try { sessionStorage.removeItem("darshak.profile.details"); } catch (_) {}
    }
    const userKey = getProfileUserKey();
    const remote = await requestApi(`/profile?userKey=${encodeURIComponent(userKey)}&_t=${Date.now()}`);
    const merged = remote && typeof remote === "object" ? { ...remote } : {};
    const session = getSession();
    if (session && session.mode === "google") {
      merged.name = merged.name && merged.name !== "DARSHAK User" && merged.name !== "DARSHak User"
        ? merged.name
        : (session.name || merged.name);
      merged.email = merged.email || session.email || "";
      merged.picture = session.picture || merged.picture || "";
    } else if (session && session.mode === "registered") {
      merged.name = merged.name || session.name;
      merged.phone = merged.phone || session.phone;
    }
    return merged;
  }
  const session = getSession();
  if (profileDraft) return structuredClone(profileDraft);
  let savedLocation = getSavedLocation();
  const profile = structuredClone(await getMockFile("profile.json"));
  let savedProfile = null;
  if (typeof sessionStorage !== "undefined") {
    try { savedProfile = JSON.parse(sessionStorage.getItem("darshak.profile.details")); } catch (_) {}
  }
  if (savedProfile) Object.assign(profile, savedProfile);
  if (session && session.mode === "registered") {
    profile.name = session.name || profile.name;
    profile.phone = session.phone || profile.phone;
  } else if (session && session.mode === "google") {
    profile.name = session.name || profile.name;
    profile.email = session.email || profile.email;
    profile.picture = session.picture || profile.picture || "";
  }
  if (savedLocation) {
    profile.location = savedLocation.name;
    profile.lat = savedLocation.lat;
    profile.lng = savedLocation.lng;
  }
  profileDraft = structuredClone(profile);
  return structuredClone(profileDraft);
}

async function saveProfile(data) {
  if (!USE_MOCK) {
    const userKey = getProfileUserKey();
    const payload = { ...data, userKey, updatedAt: new Date().toISOString() };
    const saved = await requestApi(`/profile?userKey=${encodeURIComponent(userKey)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
    if (typeof localStorage !== "undefined") {
      try { localStorage.removeItem("darshak.profile.details"); } catch (_) {}
    }
    if (typeof sessionStorage !== "undefined") {
      try { sessionStorage.removeItem("darshak.profile.details"); } catch (_) {}
    }
    if (typeof localStorage !== "undefined") {
      try { localStorage.removeItem("darshak.location"); } catch (_) {}
    }
    return saved;
  }
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.setItem("darshak.profile.details", JSON.stringify(data));
  }
  if (typeof localStorage !== "undefined" && data.location && Number.isFinite(Number(data.lat)) && Number.isFinite(Number(data.lng))) {
    localStorage.setItem("darshak.location", JSON.stringify({
      name: data.location,
      lat: data.lat,
      lng: data.lng
    }));
  }
  profileDraft = structuredClone(data);
  return structuredClone(profileDraft);
}

async function sendSupportMessage(message, senderName = "") {
  if (!USE_MOCK) {
    const session = getSession();
    return requestApi("/profile/message", {
      method: "POST",
      body: JSON.stringify({
        message,
        sender_name: senderName || (session && session.name) || "",
        email: (session && session.email) || "",
        userKey: getProfileUserKey()
      })
    });
  }
  return { status: "received", mode: "demo" };
}

async function getSimulationPresets() {
  if (!USE_MOCK) return requestApi("/api/v1/simulation/presets");
  return {
    presets: [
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
        river_gauge_above_danger_m: -2.5,
        distance_to_coast_km: 360.0,
        settlement_type: "urban",
        drainage_condition: "good"
      }
    ]
  };
}

function buildMockSimulationTrajectory(simInput, combined, dominant, hazardScores) {
  const lat0 = Number(simInput.latitude ?? 16.216);
  const lng0 = Number(simInput.longitude ?? 77.3566);
  const wind = Number(simInput.wind_speed_kmh || 0);
  const pres = Number(simInput.pressure_hpa || 1008);
  const rain = Number(simInput.rainfall_24h_mm || 0);
  const gauge = Number(simInput.river_gauge_above_danger_m || 0);
  const targetName = simInput.location_name || "Target Area";
  if (dominant === "cyclone" || (hazardScores.cyclone_risk || 0) >= 40) {
    const dLng = lng0 >= 78.5 ? -1.15 : 0.75;
    return {
      hazard: "cyclone",
      color: "#ff3b5c",
      model_basis: "Engine Coriolis Steering & Wind-Shear Track (48h)",
      direction: lng0 >= 78.5 ? "WNW/NNW Landfall Track" : "NNE/NE Coastal Track",
      cone_radius_km: Math.round(70 + wind * 0.65),
      summary: `48h forecast storm track passes over ${targetName} at ${Math.round(wind)} km/h.`,
      waypoints: [
        { step: "T+0h", lat: +(lat0 - 1.3).toFixed(3), lng: +(lng0 - dLng * 1.4).toFixed(3), label: "Offshore Formation", detail: `${Math.round(wind * 0.78)} km/h` },
        { step: "T+12h", lat: +(lat0 - 0.65).toFixed(3), lng: +(lng0 - dLng * 0.7).toFixed(3), label: "Intensifying Vortex", detail: `${Math.round(wind * 0.9)} km/h` },
        { step: "T+24h", lat: +lat0.toFixed(3), lng: +lng0.toFixed(3), label: `Peak Impact · ${targetName}`, detail: `${Math.round(wind)} km/h · ${Math.round(pres)} hPa` },
        { step: "T+36h", lat: +(lat0 + 0.85).toFixed(3), lng: +(lng0 + dLng * 0.85).toFixed(3), label: "Inland Squall Track", detail: `${Math.round(wind * 0.65)} km/h` },
        { step: "T+48h", lat: +(lat0 + 1.5).toFixed(3), lng: +(lng0 + dLng * 1.5).toFixed(3), label: "Remnant Low", detail: `${Math.round(wind * 0.4)} km/h` }
      ]
    };
  }
  if (dominant === "flood" || (hazardScores.flood_risk || 0) >= 35) {
    const dLng = lng0 >= 76.5 ? 0.95 : -0.75;
    return {
      hazard: "flood",
      color: "#38bdf8",
      model_basis: "Engine Hydrological Crest & Basin Runoff Routing (36h)",
      direction: lng0 >= 76.5 ? "Downstream East/SE Basin" : "Downstream West Coast",
      cone_radius_km: Math.round(45 + rain * 0.25),
      summary: `Flood wave routes downstream along ${targetName} (${Math.round(rain)} mm rain, ${gauge >= 0 ? "+" : ""}${gauge.toFixed(1)} m).`,
      waypoints: [
        { step: "T+0h", lat: +(lat0 + 0.2).toFixed(3), lng: +(lng0 - dLng * 0.6).toFixed(3), label: "Upstream Catchment", detail: `${Math.round(rain)} mm inflow` },
        { step: "T+6h", lat: +lat0.toFixed(3), lng: +lng0.toFixed(3), label: `Primary Gauge · ${targetName}`, detail: `${gauge >= 0 ? "+" : ""}${gauge.toFixed(1)} m stage` },
        { step: "T+18h", lat: +(lat0 - 0.25).toFixed(3), lng: +(lng0 + dLng * 0.8).toFixed(3), label: "Downstream Floodplain", detail: "Peak Crest Arrival" },
        { step: "T+36h", lat: +(lat0 - 0.48).toFixed(3), lng: +(lng0 + dLng * 1.5).toFixed(3), label: "Delta Outflow", detail: "Recession Watch" }
      ]
    };
  }
  return {
    hazard: dominant,
    color: dominant === "landslide" ? "#f97316" : (dominant === "heatwave" ? "#ef4444" : "#22c55e"),
    model_basis: "Engine Hazard Propagation Trajectory (24h)",
    direction: "Regional Corridor",
    cone_radius_km: 40,
    summary: `Projected ${dominant} zone centered on ${targetName} (${Math.round(combined)}% risk).`,
    waypoints: [
      { step: "T+0h", lat: +lat0.toFixed(3), lng: +lng0.toFixed(3), label: targetName, detail: "Primary Corridor" },
      { step: "T+24h", lat: +(lat0 + 0.35).toFixed(3), lng: +(lng0 + 0.45).toFixed(3), label: "Downstream Expansion", detail: "Watch Perimeter" }
    ]
  };
}

async function runDisasterSimulation(simInput) {
  if (!USE_MOCK) {
    return requestApi("/api/v1/simulation/simulate", {
      method: "POST",
      body: JSON.stringify(simInput)
    });
  }
  const rain = Number(simInput.rainfall_24h_mm || 0);
  const wind = Number(simInput.wind_speed_kmh || 0);
  const gauge = Number(simInput.river_gauge_above_danger_m || 0);
  const temp = Number(simInput.temperature_c || 30);
  const floodRisk = Math.min(100, Math.max(0, (rain / 2.5) + (gauge * 20)));
  const cycloneRisk = Math.min(100, Math.max(0, (wind / 1.5)));
  const heatwaveRisk = temp >= 40 ? Math.min(100, (temp - 35) * 8) : 5;
  const landslideRisk = rain >= 100 ? Math.min(100, rain * 0.25) : 4;
  const dominant = cycloneRisk >= floodRisk ? (cycloneRisk >= heatwaveRisk ? "cyclone" : "heatwave") : (floodRisk >= heatwaveRisk ? "flood" : "heatwave");
  const ranked = [cycloneRisk, floodRisk, heatwaveRisk, landslideRisk].sort((a, b) => b - a);
  const combined = Math.min(100, ranked[0] * 0.75 + ranked[1] * 0.25);
  const safety = Math.max(0, Math.min(100, 100 - combined));
  const level = combined >= 75 ? "Critical" : (combined >= 50 ? "High" : (combined >= 25 ? "Moderate" : "Low"));
  return {
    scenario_name: simInput.scenario_name || "Custom Simulation",
    location: { name: simInput.location_name || "Target Area", latitude: simInput.latitude, longitude: simInput.longitude },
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
    expected_path: buildMockSimulationTrajectory(simInput, combined, dominant, {
      cyclone_risk: cycloneRisk,
      flood_risk: floodRisk,
      heatwave_risk: heatwaveRisk,
      landslide_risk: landslideRisk
    }),
        automated_notification_triggered: level === "High" || level === "Critical",
    authority_approval_required: false
  };
}

async function getGovtAlerts() {
  if (!USE_MOCK) return requestApi("/govt/alerts");
  return {
    source: "Government of India (NDMA SACHET & PIB India — Demo Snapshot)",
    fetched_at: new Date().toISOString(),
    sachet_alerts: [
      {
        disaster_type: "Coastal Weather Watch",
        area: "Coastal Districts, India",
        severity: "ALERT",
        severity_level: "Likely",
        severity_color: "orange",
        authority: "NDMA SACHET (Demo)",
        effective_from: "Active Demo Window",
        url: "https://sachet.ndma.gov.in/"
      }
    ],
    pib_releases: [
      { title: "NDMA & IMD Coordinated Early Warning Dissemination Bulletin", link: "https://pib.gov.in/", source: "PIB India (Demo)" }
    ]
  };
}

async function getFloodAnalysis() {
  if (!USE_MOCK) return requestApi("/flood/analysis");
  return {
    source: "Open-Meteo GloFAS & Precipitation (Demo Snapshot)",
    updated_at: new Date().toISOString(),
    summary: { total_basins: 4, sensitive_basins: 2, safe_basins: 2, max_flood_risk: 78 },
    zones: [
      { name: "Assam · Brahmaputra Basin", lat: 26.40, lng: 92.40, flood_risk_score: 78, safety_score: 22, level: "Highly Sensitive", color: "#dc2626", river_discharge_m3s: 19200, danger_discharge_m3s: 18000, rainfall_24h_mm: 95, condition: "Heavy rain" },
      { name: "Bihar · Kosi River Basin", lat: 25.90, lng: 86.80, flood_risk_score: 58, safety_score: 42, level: "High", color: "#f97316", river_discharge_m3s: 3100, danger_discharge_m3s: 3500, rainfall_24h_mm: 64, condition: "Moderate rain" },
      { name: "Karnataka · Krishna (Raichur)", lat: 16.22, lng: 77.36, flood_risk_score: 14, safety_score: 86, level: "Safe", color: "#16a34a", river_discharge_m3s: 210, danger_discharge_m3s: 1500, rainfall_24h_mm: 2, condition: "Clear sky" },
      { name: "Delhi · Yamuna Floodplain", lat: 28.61, lng: 77.23, flood_risk_score: 18, safety_score: 82, level: "Safe", color: "#16a34a", river_discharge_m3s: 180, danger_discharge_m3s: 950, rainfall_24h_mm: 0, condition: "Mainly clear" }
    ]
  };
}

async function getLandslideAnalysis() {
  if (!USE_MOCK) return requestApi("/landslide/analysis");
  return {
    source: "GSI Susceptibility + Live Precipitation (Demo Snapshot)",
    updated_at: new Date().toISOString(),
    summary: { total_zones: 4, sensitive_zones: 2, safe_zones: 2, max_landslide_risk: 81 },
    zones: [
      { name: "Uttarakhand · Chamoli / Joshimath", lat: 30.55, lng: 79.56, landslide_risk_score: 81, safety_score: 19, level: "Highly Sensitive", color: "#dc2626", slope_deg: 32, rainfall_24h_mm: 88, humidity_pct: 91, condition: "Heavy rain" },
      { name: "Kerala · Wayanad Ghats", lat: 11.68, lng: 76.13, landslide_risk_score: 62, safety_score: 38, level: "High", color: "#f97316", slope_deg: 23, rainfall_24h_mm: 68, humidity_pct: 89, condition: "Moderate rain" },
      { name: "Karnataka · Raichur Plains (Safe)", lat: 16.22, lng: 77.36, landslide_risk_score: 6, safety_score: 94, level: "Safe", color: "#16a34a", slope_deg: 3, rainfall_24h_mm: 0, humidity_pct: 52, condition: "Clear sky" },
      { name: "UP · Lucknow Plains (Safe)", lat: 26.85, lng: 80.95, landslide_risk_score: 5, safety_score: 95, level: "Safe", color: "#16a34a", slope_deg: 2, rainfall_24h_mm: 0, humidity_pct: 49, condition: "Clear sky" }
    ]
  };
}

async function getAqiAnalysis() {
  if (!USE_MOCK) return requestApi("/aqi/analysis");
  return {
    source: "Open-Meteo Air Quality & CAMS (Demo Snapshot)",
    updated_at: new Date().toISOString(),
    summary: { total_stations: 4, unhealthy_or_sensitive: 1, good_stations: 1, avg_aqi: 88, max_aqi: 162, most_polluted_city: "New Delhi, NCR" },
    stations: [
      { name: "New Delhi, NCR", lat: 28.61, lng: 77.21, us_aqi: 162, category: "Unhealthy", color: "#dc2626", pm2_5: 76.2, pm10: 138.0, no2: 42.1, ozone: 54.0 },
      { name: "Mumbai, Maharashtra", lat: 19.08, lng: 72.88, us_aqi: 88, category: "Moderate", color: "#eab308", pm2_5: 29.5, pm10: 58.2, no2: 24.4, ozone: 48.0 },
      { name: "Raichur, Karnataka", lat: 16.22, lng: 77.36, us_aqi: 62, category: "Moderate", color: "#eab308", pm2_5: 17.4, pm10: 38.0, no2: 12.1, ozone: 42.0 },
      { name: "Kochi, Kerala", lat: 9.93, lng: 76.27, us_aqi: 38, category: "Good", color: "#16a34a", pm2_5: 9.2, pm10: 19.5, no2: 8.0, ozone: 35.0 }
    ]
  };
}

async function getEarthquakeAnalysis() {
  if (!USE_MOCK) return requestApi("/earthquake/analysis");
  return {
    source: "USGS India Seismic Catalog (Demo Snapshot)",
    updated_at: new Date().toISOString(),
    catalog_stats: { total_events_365d: 120, recent_30d_events: 8, max_magnitude_365d: 5.4 },
    scientific_note: "Connect live backend or Netlify site for live USGS rolling 365-day earthquake verification.",
    backtest: {
      windows_evaluated: 110, warnings_issued: 18, true_positives: 11, false_alarms: 7, missed_events: 5, true_negatives: 87,
      precision_pct: 61.1, recall_hit_rate_pct: 68.8, overall_accuracy_pct: 89.1,
      recent_verifications: []
    },
    regions: [
      { name: "Assam & Arunachal (Zone V)", lat: 26.8, lng: 93.2, bis_zone: 5, events_30d: 3, max_mag_30d: 4.3, events_365d: 32, max_mag_365d: 5.4, hazard_score: 76, m45_prob_30d_pct: 64.6, level: "Highly Sensitive", color: "#dc2626" },
      { name: "Deccan Shield · Raichur (Zone II)", lat: 16.2, lng: 77.4, bis_zone: 2, events_30d: 0, max_mag_30d: 0, events_365d: 0, max_mag_365d: 0, hazard_score: 5, m45_prob_30d_pct: 4.3, level: "Safe", color: "#16a34a" }
    ],
    recent_earthquakes: []
  };
}

if (typeof module !== "undefined") {
  module.exports = {
    USE_MOCK,
    loginOrRegister, loginWithGoogle, continueAsGuest, getSession, clearSession,
    getSavedLocation, getLocations, getIndiaBoundaries, getIndiaOutline, searchIndianLocation, reverseGeocodeLocation,
    getActiveAlert, getSafetyScore, getWeather, getNews, getRiskZones,
    getLiveData, getCycloneTrack, getProfile, getProfileUserKey, saveProfile, sendSupportMessage,
    getActiveSimulation, setActiveSimulation, clearActiveSimulation,
    getSimulationPresets, runDisasterSimulation,
    getGovtAlerts, getFloodAnalysis, getLandslideAnalysis, getAqiAnalysis, getEarthquakeAnalysis
  };
}
