# Darshac · Disaster Awareness, Risk & Safety Hub

A static, desktop-first frontend prototype for a pre-disaster monitoring dashboard. It uses plain HTML, CSS, and vanilla JavaScript; there is no build step or package install.

## Run locally

- Open `index.html` directly in a modern browser, or
- Open the project folder in VS Code and use Live Server.

The Leaflet maps, Esri tiles, India boundary data, remote icons, and place search require an internet connection. The project includes local mock JSON files. When opened with `file://`, the frontend uses a small in-code fallback because browsers commonly block `fetch()` requests to local files. For the complete map and profile flow, serve the project with VS Code Live Server; it will read JSON files from `data/mock/`.

## Pages and features

- **Login:** sign in to a temporary demo profile, create a demo profile with an email address, or continue as a guest. This is not production authentication.
- **Home:** current alert status, local safety score and weather, India mini map, and recent news.
- **Map:** interactive risk zones with clickable SafetyScore popups, cyclone track, selectable hazard layers, and layer-specific data.
- **News:** disaster updates with a type filter.
- **Profile:** initially blank required fields for guest users; editable details and synchronized India-only location preview.

The authority-facing workflow is monitor-only. Alerts are displayed automatically; the prototype has no approval or classification controls. Low and moderate conditions provide risk information and advisory context, while high/critical alerts are highlighted. Estimates are model-based and uncertain; follow official guidance.

Disaster, risk, and weather examples are simulated. The guest profile starts blank rather than showing fabricated personal details. Profile edits and login phone numbers remain only in temporary `sessionStorage`; only the user-selected map location is saved in `localStorage`. Do not enter real personal information: real storage must be handled securely by a backend over HTTPS.

The full map uses the Esri World Light Gray Canvas basemap, with India state and national outlines from geoBoundaries/DataMeet (CC BY 2.5 IN). Place searches use OpenStreetMap Nominatim in demo mode and are restricted to India.

## Folder structure

```text
login.html
index.html
map.html
news.html
profile.html
css/
  styles.css
js/
  api.js
  login.js
  layout.js
  home.js
  map.js
  news.js
  profile.js
data/
  mock/
    alerts.json
    live-data.json
    news.json
    profile.json
    risk-zones.json
    weather.json
```

## Connect a real API

`js/api.js` is the data access boundary. It exposes `getActiveAlert()`, `getSafetyScore(lat, lng)`, `getWeather(lat, lng)`, `getNews()`, `getRiskZones(type)`, `getLiveData(type)`, `getProfile()`, and `saveProfile(data)`.

1. Configure your backend base URL before `js/api.js` loads, for example with a small script in each page: `window.DARSHAK_API_BASE_URL = "https://your-backend.example/api";`.
2. Set `window.DARSHAK_USE_MOCK = false;` before `js/api.js` loads.
3. Implement the REST routes used in that file and return the same data shapes as the mock JSON. Profile saving uses `PUT /profile`; the other route paths are defined alongside each API method.
4. Serve the frontend and backend over HTTPS in production. Keep secrets and personal-data persistence on the backend; do not put credentials in the frontend.

The example URL above is a placeholder, not a live service. No API keys are required for this prototype.
