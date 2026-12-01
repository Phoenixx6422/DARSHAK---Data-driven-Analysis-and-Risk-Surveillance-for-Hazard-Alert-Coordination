# DARSHak API Integration

DARSHak is a static frontend. It must never connect directly to PostgreSQL. The frontend calls REST APIs through `js/api.js`; the backend connects to PostgreSQL.

## Mock and API modes

`js/api.js` uses mock mode by default. Set the following before it loads to enable API mode:

```html
<script>
  window.DARSHAK_USE_MOCK = false;
  window.DARSHAK_API_BASE_URL = "https://your-backend.example/api";
</script>
```

In API mode, `js/api.js` must receive JSON in the shapes described below. Mock mode continues to use `data/mock/*.json` and in-code fallbacks.

## Authentication and session

- `POST /auth/session`
- Payload: `{ "name": "Full Name", "phone": "9876543210" }`
- Response: `{ "name": "Full Name", "phone": "9876543210", "mode": "registered" }`
- `POST /auth/guest`
- Payload: `{}` or no body
- Response: `{ "name": "Guest", "phone": null, "mode": "guest" }`

Frontend session state is temporary (`sessionStorage`). Phone numbers must not be persisted in `localStorage`.

## Profile

- `GET /profile`
- `PUT /profile`
- Payload:

```json
{
  "name": "Name",
  "email": "name@example.com",
  "phone": "+91 98765 43210",
  "location": "Agra, Uttar Pradesh",
  "lat": 27.1767,
  "lng": 78.0081,
  "familyContacts": [],
  "emergencyContact": "Emergency contact: +91 112",
  "bloodGroup": "B+",
  "otherInfo": "",
  "preferences": { "smsAlerts": true, "emailAlerts": true, "appAlerts": true }
}
```

The frontend stores location name and coordinates together. `searchIndianLocation(query)` uses the configured backend in API mode. In demo mode it resolves known mock locations first, then performs a user-initiated India-only search through OpenStreetMap Nominatim.

## Alerts and weather

- `GET /alerts/active`
- `GET /weather?lat={lat}&lng={lng}`
- `GET /news`
- `GET /risk/score?lat={lat}&lng={lng}`
- `GET /risk/zones?type={type}`
- `GET /map/live-data?layer={layer}`

Mock shapes are currently provided by `alerts.json`, `weather.json`, `news.json`, `risk-zones.json`, and `live-data.json`.

Example active alert:

```json
{
  "active": true,
  "title": "Demonstration Cyclone Alert",
  "description": "Simulated heavy rainfall risk",
  "location": "Eastern Coast",
  "level": "High",
  "updated": "3 hours ago"
}
```

Example map layer data:

```json
{
  "windSpeed": "120 km/h",
  "pressure": "980 hPa",
  "location": "15.2°N, 88.4°E",
  "lastUpdated": "3 hours ago"
}
```

## Map boundary and weather animation data

The prototype uses a state GeoJSON source for the India boundary/outline and mock positions for rain, wind and cyclone effects. It does not scrape or claim live IMD data. Recommended future endpoints:

- `GET /map/boundaries/india`
- `GET /map/layers/{layer}`
- `GET /disasters/{id}/track`

The cyclone track and saved-location line are graphical demo relationships, not official forecast tracks or evacuation routes.

The map uses Esri's World Light Gray Canvas tiles. State and Union Territory boundaries come from geoBoundaries' simplified India ADM1 GeoJSON (DataMeet India source, CC BY 2.5 IN); the national outline uses ADM0 data from DataMeet India / Election Commission of India (CC BY 2.5 IN). Place lookup uses OpenStreetMap Nominatim; requests are made only when a user submits a search.

For production, the backend can replace the geocoder and boundary data with approved services through:

- `GET /locations/search?q={place}` → `{ "name": "Agra, Uttar Pradesh", "lat": 27.1767, "lng": 78.0081 }`
- `GET /map/boundaries/india` → GeoJSON `FeatureCollection` of Indian states and Union Territories

## Current mock features

- Login and guest session
- Profile and location preferences
- Safety score
- Weather values
- Cyclone/rain/wind/flood visualizations
- News and active alerts
- India state-boundary GeoJSON loading
