(() => {
  const layerDefinitions = [
    { name: "Risk Zones", label: "General Live Map", icon: "shield-alert" },
    { name: "Flood", label: "Flood & Precipitation", icon: "waves" },
    { name: "Landslide", label: "Landslide", icon: "mountain" },
    { name: "Earthquake", label: "Earthquake & Tectonics", icon: "activity" },
    { name: "Cyclone", label: "Cyclone", icon: "tornado" },
    { name: "AQI", label: "AQI", icon: "wind" },
    { name: "Pressure", label: "Pressure", icon: "gauge" }
  ];
  const severityColors = {
    Safe: "#22c55e",
    Low: "#22c55e",
    Moderate: "#facc15",
    High: "#fb923c",
    "Highly Sensitive": "#ef4444",
    Critical: "#ef4444"
  };
  const nonMetricKeys = ["lastUpdated", "timeline", "note"];
  let map;
  let activeOverlay;
  let currentLayer = "Risk Zones";
  let activeLat = 16.216;
  let activeLng = 77.356;
  let zones = [];
  let track = null;
  let floodData = null;
  let landslideData = null;
  let earthquakeData = null;
  let aqiData = null;
  let alertsData = null;
  let activeSim = typeof getActiveSimulation === "function" ? getActiveSimulation() : null;
  let searchMarker;
  let clickMarker;
  let indiaStateLayer;
  let indiaOutlineLayer;
  let cityLabelsLayer = null;
  let tectonicLayer = null;
  let tectonicVisible = false;
  let tectonicInControl = false;
  let satelliteMode = true;
  let grayBaseLayer = null;
  let grayLabelsLayer = null;
  let satelliteBaseLayer = null;
  let satelliteLabelsLayer = null;
  let mapLayerControl;
  let locationWasSearched = false;
  const layerCache = {};
  const liveDataCache = {};

  function showMapError(message) {
    const error = document.getElementById("map-error");
    error.textContent = message;
    error.hidden = false;
  }

  function escapeLocalHtml(value) {
    if (typeof escapeHtml === "function") return escapeHtml(value);
    return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }

  function refreshIcons() {
    if (window.darshakRefreshIcons) window.darshakRefreshIcons();
    else if (window.lucide) window.lucide.createIcons();
  }

  function redGreenColor(score) {
    const s = Number(score) || 0;
    if (s < 25) return "#16a34a";
    if (s < 50) return "#eab308";
    if (s < 75) return "#f97316";
    return "#dc2626";
  }

  function createHeatLayer(weights, redGreenScale = false) {
    if (!L.heatLayer) return null;
    return L.heatLayer(weights, {
      radius: 36, blur: 26, maxZoom: 8, minOpacity: 0.22,
      gradient: redGreenScale
        ? { 0.15: "#22c55e", 0.4: "#facc15", 0.68: "#fb923c", 1.0: "#ef4444" }
        : { 0.2: "#22c55e", 0.45: "#facc15", 0.68: "#fb923c", 1: "#ef4444" }
    });
  }

  function scoreInfoChipHtml(infoObj) {
    const encoded = escapeLocalHtml(JSON.stringify(infoObj));
    return `<button type="button" class="score-info-chip" data-safety-info="${encoded}" title="See SafetyScore formula & calculation" aria-label="SafetyScore formula">i</button>`;
  }

  function pointToSegmentKm(lat, lng, aLat, aLng, bLat, bLng) {
    const steps = 6;
    let best = haversineKm(lat, lng, aLat, aLng);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const pLat = aLat + (bLat - aLat) * t;
      const pLng = aLng + (bLng - aLng) * t;
      best = Math.min(best, haversineKm(lat, lng, pLat, pLng));
    }
    return best;
  }

  function computeSpatialSimulatedScore(lat, lng, baseScoreObj, placeLabel) {
    if (!activeSim) return null;
    const eyeLat = Number((activeSim.location && activeSim.location.latitude) ?? 16.216);
    const eyeLng = Number((activeSim.location && activeSim.location.longitude) ?? 77.3566);
    let effDistKm = haversineKm(lat, lng, eyeLat, eyeLng);
    const wps = activeSim.expected_path && Array.isArray(activeSim.expected_path.waypoints)
      ? activeSim.expected_path.waypoints
      : [];
    for (let i = 0; i < wps.length - 1; i++) {
      const dSeg = pointToSegmentKm(lat, lng, wps[i].lat, wps[i].lng, wps[i + 1].lat, wps[i + 1].lng);
      effDistKm = Math.min(effDistKm, dSeg * 1.08);
    }
    const hazard = String((activeSim.expected_path && activeSim.expected_path.hazard) || activeSim.dominant_hazard || "cyclone");
    const scaleKm = hazard === "cyclone" ? 260 : (hazard === "heatwave" ? 240 : (hazard === "flood" ? 165 : 85));
    const impact = Math.max(0.05, Math.exp(-Math.pow(effDistKm / scaleKm, 1.65)));
    const baseScore = baseScoreObj && Number.isFinite(Number(baseScoreObj.score)) ? Number(baseScoreObj.score) : 88;
    const baseRisk = Math.max(0, 100 - baseScore);
    const simPeak = Number(activeSim.combined_risk_score ?? (100 - Number(activeSim.safety_score || 50)));
    const localRisk = Math.min(100, Math.max(baseRisk, simPeak * impact));
    const simScore = Math.round(Math.max(0, Math.min(100, 100 - localRisk)));
    const level = localRisk >= 75 ? "Critical" : (localRisk >= 50 ? "High" : (localRisk >= 25 ? "Moderate" : "Low"));
    return {
      isSimulated: true,
      score: simScore,
      level,
      distKm: Math.round(effDistKm),
      impactFactor: impact,
      baselineRisk: baseRisk,
      hazardScores: activeSim.hazard_scores || {},
      location: placeLabel || `${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E`
    };
  }

  function buildSafetyFormulaPayload(scoreData, fallbackPlace) {
    if (!scoreData) return {};
    if (scoreData.isSimulated) {
      return {
        mode: "simulated-point",
        location: scoreData.location || fallbackPlace || "Selected Point",
        score: scoreData.score,
        level: scoreData.level,
        distKm: scoreData.distKm,
        impactFactor: scoreData.impactFactor,
        baselineRisk: scoreData.baselineRisk,
        hazardScores: scoreData.hazardScores
      };
    }
    const lw = scoreData.live_weather || {};
    return {
      mode: "live",
      location: scoreData.name || fallbackPlace || "Selected Location",
      score: scoreData.score,
      level: scoreData.level,
      rainfallMm: parseFloat(lw.daily_rain_mm ?? lw.rainfall) || 0,
      windKmh: parseFloat(lw.raw_wind_kmh ?? lw.windSpeed) || 12,
      pressureHpa: parseFloat(lw.raw_pressure_hpa ?? lw.pressure) || 1012,
      condition: lw.condition || "Clear"
    };
  }

  function addZonePopups(group) {
    zones.forEach(zone => {
      const simEval = activeSim ? computeSpatialSimulatedScore(zone.lat, zone.lng, zone, zone.name) : null;
      const dispScore = simEval ? simEval.score : zone.score;
      const dispLevel = simEval ? simEval.level : zone.level;
      const color = severityColors[dispLevel] || severityColors.Moderate;
      const infoPayload = simEval
        ? buildSafetyFormulaPayload(simEval, zone.name)
        : buildSafetyFormulaPayload(zone, zone.name);
      const chip = scoreInfoChipHtml(infoPayload);
      const simNote = simEval ? `<br><span>Simulated impact (~${simEval.distKm} km from track)</span>` : "";
      L.circleMarker([zone.lat, zone.lng], {
        radius: dispLevel === "Critical" ? 9 : 7,
        color: "#fff", weight: 2, fillColor: color, fillOpacity: 0.93
      }).bindTooltip(
        `<strong>${escapeLocalHtml(zone.name)}</strong><br>${simEval ? "Simulated " : ""}SafetyScore: <b>${escapeLocalHtml(dispScore)}/100</b> (${escapeLocalHtml(dispLevel)})`,
        { sticky: true, direction: "top", className: "glass-stat-tooltip" }
      ).bindPopup(`<div class="zone-popup"><strong>${escapeLocalHtml(zone.name)}</strong><span>${simEval ? "Simulated " : ""}SafetyScore: <b>${escapeLocalHtml(dispScore)} / 100</b> ${chip}</span><br><span>Risk level: ${escapeLocalHtml(dispLevel)}</span>${simNote}</div>`).addTo(group);
    });
  }

  function addSimulatedTrajectory(group) {
    if (!activeSim || !activeSim.expected_path || !Array.isArray(activeSim.expected_path.waypoints) || !activeSim.expected_path.waypoints.length) return;
    const traj = activeSim.expected_path;
    const col = traj.color || "#38bdf8";
    const coords = traj.waypoints.map(w => [w.lat, w.lng]);

    // Corridor / forecast cone buffer around predicted path
    traj.waypoints.forEach((wp, idx) => {
      const growFactor = 0.65 + (idx / Math.max(1, traj.waypoints.length - 1)) * 0.55;
      L.circle([wp.lat, wp.lng], {
        radius: Number(traj.cone_radius_km || 50) * 1000 * growFactor,
        color: col,
        weight: 1.2,
        opacity: 0.45,
        dashArray: "4 5",
        fillColor: col,
        fillOpacity: 0.08,
        interactive: false
      }).addTo(group);
    });

    // Outer glow + luminous dashed trajectory line
    L.polyline(coords, { color: "#ffffff", weight: 5, opacity: 0.42, interactive: false }).addTo(group);
    L.polyline(coords, {
      color: col,
      weight: 3.4,
      opacity: 0.95,
      dashArray: "8 6"
    }).bindPopup(
      `<div class="zone-popup"><strong>Expected Path (${escapeLocalHtml(String(traj.hazard || "").toUpperCase())})</strong>` +
      `<span>${escapeLocalHtml(traj.direction || "")}</span><br>` +
      `<span>${escapeLocalHtml(traj.summary || "")}</span></div>`
    ).addTo(group);

    // Step waypoint pins along the predicted track
    traj.waypoints.forEach(wp => {
      L.marker([wp.lat, wp.lng], {
        icon: L.divIcon({
          className: "aqi-badge-wrap",
          iconSize: [58, 22],
          iconAnchor: [29, 11],
          html: `<span class="aqi-badge-pin" style="background:${escapeLocalHtml(col)};">${escapeLocalHtml(wp.step)}</span>`
        })
      }).bindTooltip(
        `<strong>${escapeLocalHtml(wp.step)} · ${escapeLocalHtml(wp.label)}</strong><br>${escapeLocalHtml(wp.detail)}`,
        { sticky: true, direction: "top", className: "glass-stat-tooltip" }
      ).bindPopup(
        `<div class="zone-popup"><strong>${escapeLocalHtml(wp.step)} · ${escapeLocalHtml(wp.label)}</strong><span>${escapeLocalHtml(wp.detail)}</span></div>`
      ).addTo(group);
    });
  }

  function addCyclone(group, detailed) {
    const simHasCyclone = Boolean(activeSim && activeSim.inputs && Number(activeSim.inputs.wind_speed_kmh) >= 60);
    const liveHasCyclone = Boolean(track && track.active && track.current);
    if (!simHasCyclone && !liveHasCyclone) {
      if (detailed) {
        const oceanStations = [
          { name: "Bay of Bengal Buoy (North)", lat: 18.4, lng: 88.2 },
          { name: "Odisha Coastal Watch", lat: 20.2, lng: 86.8 },
          { name: "Andhra Coastal Watch", lat: 16.8, lng: 82.25 },
          { name: "Port Blair / Andaman Sea", lat: 11.62, lng: 92.73 },
          { name: "Arabian Sea ? Konkan Watch", lat: 17.5, lng: 71.8 },
          { name: "Gujarat Coast Watch", lat: 21.1, lng: 69.2 }
        ];
        oceanStations.forEach(st => {
          const match = zones.find(z => Math.hypot(z.lat - st.lat, z.lng - st.lng) < 2.5);
          const lw = (match && match.live_weather) || {};
          const windTxt = lw.windSpeed || "14 km/h";
          const presTxt = lw.pressure || "1012 hPa";
          const buoyTooltip = `<strong>${escapeLocalHtml(st.name)}</strong><br>Wind: ${escapeLocalHtml(windTxt)} · Pressure: ${escapeLocalHtml(presTxt)}<br><span style="color:#22c55e;">Normal Maritime Watch</span>`;
          L.circle([st.lat, st.lng], {
            radius: 135000,
            color: "#38bdf8",
            weight: 1.8,
            opacity: 0.78,
            dashArray: "6 5",
            fillColor: "#0ea5e9",
            fillOpacity: 0.12
          }).bindTooltip(buoyTooltip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
            .bindPopup(
              `<div class="zone-popup"><strong>${escapeLocalHtml(st.name)}</strong><span>Wind: ${escapeLocalHtml(windTxt)} · Pressure: ${escapeLocalHtml(presTxt)}</span><br><span>No active cyclonic storm</span></div>`
            ).addTo(group);
          L.circleMarker([st.lat, st.lng], {
            radius: 6, color: "#ffffff", weight: 2, fillColor: "#38bdf8", fillOpacity: 0.95
          }).bindTooltip(buoyTooltip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
            .bindPopup(
              `<div class="zone-popup"><strong>${escapeLocalHtml(st.name)}</strong><span>Wind: ${escapeLocalHtml(windTxt)} · Pressure: ${escapeLocalHtml(presTxt)}</span><br><span>No active cyclonic storm</span></div>`
            ).addTo(group);
        });
      }
      return;
    }

    if (liveHasCyclone && track.landfall && typeof addCycloneTrack === "function") {
      addCycloneTrack(group, track);
      addCycloneMarker(group, track);
    }

    const eyeCoord = liveHasCyclone
      ? [track.current.lat, track.current.lng]
      : [activeSim.location.latitude, activeSim.location.longitude];

    if (detailed) {
      L.circle(eyeCoord, {
        radius: 175000, color: "#e68a39", weight: 1.3, opacity: 0.5, dashArray: "4 6",
        fillColor: "#f1a24b", fillOpacity: 0.04, interactive: false
      }).addTo(group);
      L.circle(eyeCoord, {
        radius: 95000, color: "#df4851", weight: 1.5, opacity: 0.6, dashArray: "3 4",
        fillColor: "#df4851", fillOpacity: 0.06, interactive: false
      }).addTo(group);
    }

    if (window.DarshakCyclone && window.DarshakCyclone.createLeafletCycloneLayer) {
      window.DarshakCyclone.createLeafletCycloneLayer(eyeCoord, {
        latRadius: 4.7, lngRadius: 4.9, pane: "cyclonePane",
        particleCount: detailed ? 74 : 54, speed: detailed ? 1.08 : 0.95
      }).addTo(group);
    }

    if (simHasCyclone && !liveHasCyclone) {
      L.marker(eyeCoord, {
        icon: L.divIcon({
          className: "cyclone-eye-hotspot-wrap",
          iconSize: [28, 28],
          iconAnchor: [14, 14],
          html: '<div class="cyclone-eye-hotspot"><span></span></div>'
        })
      }).bindTooltip(
        `<strong>Simulated Cyclone (${escapeLocalHtml(activeSim.location.name)})</strong><br>Wind: ${escapeLocalHtml(activeSim.inputs.wind_speed_kmh)} km/h · Pressure: ${escapeLocalHtml(activeSim.inputs.pressure_hpa)} hPa`,
        { sticky: true, direction: "top", className: "glass-stat-tooltip" }
      ).bindPopup(`<div class="zone-popup"><strong>Simulated Cyclone (${escapeLocalHtml(activeSim.location.name)})</strong><span>${escapeLocalHtml(activeSim.inputs.wind_speed_kmh)} km/h · ${escapeLocalHtml(activeSim.inputs.pressure_hpa)} hPa</span></div>`).addTo(group);
    }
  }

  function addRainfall(group) {
    const plotted = [];
    const hasNearby = (lat, lng) => plotted.some(p => Math.hypot(p[0] - lat, p[1] - lng) < 1.15);

    zones.forEach(zone => {
      const lw = zone.live_weather || {};
      const rain24 = Number(lw.daily_rain_mm || 0);
      const rainNow = Number(lw.raw_rain_mm || 0);
      const cond = String(lw.condition || "");
      const isRaining = rain24 >= 0.5 || rainNow >= 0.1 || /rain|drizzle|shower|snow|thunderstorm/i.test(cond);
      if (!isRaining) return;

      plotted.push([zone.lat, zone.lng]);
      const heavy = rain24 >= 35 || rainNow >= 5;
      const rainTip = `<strong>${escapeLocalHtml(zone.name)} · Precipitation Watch</strong><br>${escapeLocalHtml(cond || "Active Rain")} · 24h Rain: <b>${escapeLocalHtml(lw.rainfall || `${rain24} mm`)}</b><br>SafetyScore: <b>${escapeLocalHtml(zone.score ?? 85)}/100</b> (${escapeLocalHtml(zone.level || "Low")})`;
      const icon = L.divIcon({
        className: "weather-effect-icon",
        html: `<div class="rain-effect ${heavy ? "heavy-rain" : ""}"><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple-dot"></span><div class="rain-cloud"><span class="cloud-core"></span><span class="rain-drops"><i></i><i></i><i></i><i></i><i></i></span></div></div>`
      });
      L.marker([zone.lat, zone.lng], { icon })
        .bindTooltip(rainTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(`<div class="zone-popup">${rainTip}</div>`)
        .addTo(group);
    });

    if (floodData && Array.isArray(floodData.zones)) {
      floodData.zones.forEach(fz => {
        const rain24 = Number(fz.rainfall_24h_mm || 0);
        const cond = String(fz.condition || "");
        const isRaining = rain24 >= 0.5 || /rain|drizzle|shower|snow|thunderstorm/i.test(cond);
        if (!isRaining || !Number.isFinite(fz.lat) || !Number.isFinite(fz.lng) || hasNearby(fz.lat, fz.lng)) return;
        plotted.push([fz.lat, fz.lng]);
        const heavy = rain24 >= 35;
        const fzRainTip = `<strong>${escapeLocalHtml(fz.name)} · Precipitation Watch</strong><br>${escapeLocalHtml(cond || "Active Rain")} · 24h Rain: <b>${escapeLocalHtml(rain24)} mm</b><br>Flood Risk: <b>${escapeLocalHtml(fz.flood_risk_score ?? 0)}%</b> (${escapeLocalHtml(fz.level || "Safe")})`;
        const icon = L.divIcon({
          className: "weather-effect-icon",
          html: `<div class="rain-effect ${heavy ? "heavy-rain" : ""}"><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple-dot"></span><div class="rain-cloud"><span class="cloud-core"></span><span class="rain-drops"><i></i><i></i><i></i><i></i><i></i></span></div></div>`
        });
        L.marker([fz.lat, fz.lng], { icon })
          .bindTooltip(fzRainTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
          .bindPopup(`<div class="zone-popup">${fzRainTip}</div>`)
          .addTo(group);
      });
    }

    if (activeSim && activeSim.inputs && Number(activeSim.inputs.rainfall_24h_mm) >= 5) {
      const heavy = Number(activeSim.inputs.rainfall_24h_mm) >= 50;
      const simRainTip = `<strong>Simulated Rainfall (${escapeLocalHtml(activeSim.location.name)})</strong><br>24h Rain: <b>${escapeLocalHtml(activeSim.inputs.rainfall_24h_mm)} mm</b>`;
      const icon = L.divIcon({
        className: "weather-effect-icon",
        html: `<div class="rain-effect ${heavy ? "heavy-rain" : ""}"><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple-dot"></span><div class="rain-cloud"><span class="cloud-core"></span><span class="rain-drops"><i></i><i></i><i></i><i></i><i></i></span></div></div>`
      });
      L.marker([activeSim.location.latitude, activeSim.location.longitude], { icon })
        .bindTooltip(simRainTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(`<div class="zone-popup">${simRainTip}</div>`)
        .addTo(group);
    }
  }

  const ALERT_AREA_CENTERS = [
    { key: "jammu", lat: 34.08, lng: 74.79, label: "Jammu & Kashmir" },
    { key: "kashmir", lat: 34.12, lng: 74.82, label: "Kashmir" },
    { key: "bandipora", lat: 34.42, lng: 74.64, label: "Bandipora / Kupwara (J&K)" },
    { key: "baramulla", lat: 34.2, lng: 74.34, label: "Baramulla / Kishtwar (J&K)" },
    { key: "doda", lat: 33.15, lng: 75.55, label: "Doda / Ramban (J&K)" },
    { key: "ladakh", lat: 34.15, lng: 77.58, label: "Ladakh" },
    { key: "himachal", lat: 31.8, lng: 77.2, label: "Himachal Pradesh" },
    { key: "uttarakhand", lat: 30.25, lng: 79.1, label: "Uttarakhand" },
    { key: "punjab", lat: 31.1, lng: 75.3, label: "Punjab" },
    { key: "delhi", lat: 28.61, lng: 77.21, label: "Delhi-NCR" },
    { key: "rajasthan", lat: 26.91, lng: 75.79, label: "Rajasthan" },
    { key: "gujarat", lat: 22.3, lng: 70.8, label: "Gujarat" },
    { key: "maharashtra", lat: 19.08, lng: 72.88, label: "Maharashtra" },
    { key: "odisha", lat: 20.3, lng: 85.82, label: "Odisha" },
    { key: "west bengal", lat: 22.57, lng: 88.36, label: "West Bengal" },
    { key: "assam", lat: 26.14, lng: 91.74, label: "Assam" },
    { key: "arunachal", lat: 27.1, lng: 93.62, label: "Arunachal Pradesh" },
    { key: "tamil nadu", lat: 13.08, lng: 80.27, label: "Tamil Nadu" },
    { key: "andhra", lat: 16.5, lng: 80.64, label: "Andhra Pradesh" },
    { key: "kerala", lat: 10.1, lng: 76.35, label: "Kerala" },
    { key: "karnataka", lat: 14.8, lng: 75.8, label: "Karnataka" },
    { key: "andaman", lat: 11.62, lng: 92.73, label: "Andaman & Nicobar" }
  ];

  function addUnifiedHazardSignals(group) {
    // 1) High / Very High AQI badges on General Hazard Map
    const aqiStations = ((aqiData && aqiData.stations) || [])
      .filter(st => Number(st.us_aqi || 0) >= 150)
      .sort((a, b) => Number(b.us_aqi || 0) - Number(a.us_aqi || 0));
    const placedAqi = [];
    aqiStations.forEach(st => {
      const val = Number(st.us_aqi || 0);
      const tooClose = placedAqi.some(p => Math.hypot(p[0] - st.lat, p[1] - st.lng) < 2.2);
      if (val < 200 && tooClose) return;
      if (val < 200 && placedAqi.length >= 6) return;
      placedAqi.push([st.lat, st.lng]);
      const c = st.color || aqiColorClient(val);
      const latOff = st.lat - 0.38;
      const lngOff = st.lng + 0.42;
      L.marker([latOff, lngOff], {
        icon: L.divIcon({
          className: "aqi-badge-wrap",
          iconSize: [58, 22],
          iconAnchor: [29, 11],
          html: `<span class="aqi-badge-pin" style="background:${escapeLocalHtml(c)};">AQI ${escapeLocalHtml(val)}</span>`
        })
      }).bindTooltip(
        `<strong>Air Quality Alert · ${escapeLocalHtml(st.name)}</strong><br>US AQI: <b>${escapeLocalHtml(val)}</b> (${escapeLocalHtml(st.category)})<br>PM2.5: ${escapeLocalHtml(st.pm2_5)} µg/m³`,
        { sticky: true, direction: "top", className: "glass-stat-tooltip" }
      ).bindPopup(
        `<div class="zone-popup"><strong>AQI Alert · ${escapeLocalHtml(st.name)}</strong><span>US AQI: <b>${escapeLocalHtml(val)}</b> (${escapeLocalHtml(st.category)})</span><br><span>PM2.5: ${escapeLocalHtml(st.pm2_5)} µg/m³ · PM10: ${escapeLocalHtml(st.pm10)} µg/m³</span></div>`
      ).addTo(group);
    });

    // 2) Active Flood / Landslide hotspots (score >= 45)
    ((floodData && floodData.zones) || []).filter(z => Number(z.flood_risk_score || 0) >= 45).forEach(z => {
      const c = z.color || redGreenColor(z.flood_risk_score);
      L.circle([z.lat, z.lng], {
        radius: 68000, color: c, fillColor: c, weight: 2, fillOpacity: 0.24
      }).bindTooltip(
        `<strong>Flood Alert · ${escapeLocalHtml(z.name)}</strong><br>Risk: <b>${escapeLocalHtml(z.flood_risk_score)}%</b> (${escapeLocalHtml(z.level)})`,
        { sticky: true, direction: "top", className: "glass-stat-tooltip" }
      ).addTo(group);
    });
    ((landslideData && landslideData.zones) || []).filter(z => Number(z.landslide_risk_score || 0) >= 45).forEach(z => {
      const c = z.color || redGreenColor(z.landslide_risk_score);
      L.circle([z.lat, z.lng], {
        radius: 56000, color: c, fillColor: c, weight: 2, dashArray: "4 4", fillOpacity: 0.22
      }).bindTooltip(
        `<strong>Landslide Alert · ${escapeLocalHtml(z.name)}</strong><br>Risk: <b>${escapeLocalHtml(z.landslide_risk_score)}%</b> (${escapeLocalHtml(z.level)})`,
        { sticky: true, direction: "top", className: "glass-stat-tooltip" }
      ).addTo(group);
    });

    // 3) Significant recent earthquakes (M >= 4.5)
    ((earthquakeData && earthquakeData.recent_earthquakes) || []).filter(q => Number(q.mag || 0) >= 4.5).slice(0, 6).forEach(q => {
      if (!Number.isFinite(q.lat) || !Number.isFinite(q.lng)) return;
      L.circleMarker([q.lat, q.lng], {
        radius: 7, color: "#fff", weight: 2, fillColor: q.mag >= 5.0 ? "#dc2626" : "#f97316", fillOpacity: 0.92
      }).bindTooltip(
        `<strong>Earthquake M ${escapeLocalHtml(q.mag)}</strong><br>${escapeLocalHtml(q.place)}`,
        { sticky: true, direction: "top", className: "glass-stat-tooltip" }
      ).addTo(group);
    });

    // 4) Live IMD / NDMA SACHET official alert badges mapped onto India
    const sachet = (alertsData && alertsData.sachet_alerts) || [];
    const seenRegions = new Set();
    sachet.forEach((al, idx) => {
      const areaLow = String(al.area || "").toLowerCase();
      const hit = ALERT_AREA_CENTERS.find(entry => areaLow.includes(entry.key));
      if (!hit || seenRegions.has(hit.key)) return;
      seenRegions.add(hit.key);
      const sev = String(al.severity || "ALERT").toUpperCase();
      const badgeColor = /RED|HIGH|EXTREME|SEVERE/.test(sev) ? "#dc2626" : (/MEDIUM|ORANGE|MODERATE/.test(sev) ? "#ea580c" : "#d97706");
      const latJ = hit.lat + (idx % 2 === 0 ? 0.35 : -0.35);
      const lngJ = hit.lng - 0.45;
      L.marker([latJ, lngJ], {
        icon: L.divIcon({
          className: "aqi-badge-wrap",
          iconSize: [108, 22],
          iconAnchor: [54, 11],
          html: `<span class="aqi-badge-pin" style="background:${badgeColor};">⚠ ${escapeLocalHtml(al.disaster_type || "Alert")}</span>`
        })
      }).bindTooltip(
        `<strong>${escapeLocalHtml(al.authority || "IMD / NDMA")} · ${escapeLocalHtml(al.disaster_type || "Alert")} (${escapeLocalHtml(sev)})</strong><br>${escapeLocalHtml(al.area || hit.label)}`,
        { sticky: true, direction: "top", className: "glass-stat-tooltip" }
      ).bindPopup(
        `<div class="zone-popup"><strong>${escapeLocalHtml(al.disaster_type || "Official Alert")} (${escapeLocalHtml(sev)})</strong><span>${escapeLocalHtml(al.area || hit.label)}</span><br><span>${escapeLocalHtml(al.message || "Follow official NDMA / IMD guidance.")}</span></div>`
      ).addTo(group);
    });
  }

  function addWind(group) {
    zones.forEach((zone, index) => {
      const lw = zone.live_weather || {};
      const windKmh = Number(lw.raw_wind_kmh || 0);
      const angle = Number(lw.wind_direction_deg || 0);
      const icon = L.divIcon({
        className: "weather-effect-icon",
        html: `<div class="wind-flow wind-${index % 6}" style="transform:rotate(${angle}deg)"><i></i><i></i><i></i></div>`
      });
      L.marker([zone.lat, zone.lng], { icon }).bindPopup(
        `<div class="zone-popup"><strong>${escapeLocalHtml(zone.name)}</strong><span>Wind: ${escapeLocalHtml(lw.windSpeed || `${windKmh} km/h`)} (${escapeLocalHtml(lw.wind_direction || "N/A")})</span><br><span>Gusts: ${escapeLocalHtml(lw.wind_gusts_kmh || 0)} km/h</span></div>`
      ).addTo(group);

      if (windKmh >= 62) {
        L.circle([zone.lat, zone.lng], {
          radius: 130000, color: "#3486dc", fillColor: "#559bed", fillOpacity: 0.14, weight: 2, dashArray: "6 5"
        }).addTo(group);
      }
    });

    if (activeSim && activeSim.inputs && Number(activeSim.inputs.wind_speed_kmh) >= 45) {
      L.circle([activeSim.location.latitude, activeSim.location.longitude], {
        radius: 140000, color: "#3486dc", fillColor: "#559bed", fillOpacity: 0.16, weight: 2, dashArray: "6 5"
      }).addTo(group).bindPopup(`<strong>Simulated Wind Field</strong><br>${escapeLocalHtml(activeSim.inputs.wind_speed_kmh)} km/h`);
    }
  }

  function addPressure(group) {
    zones.forEach(zone => {
      const lw = zone.live_weather || {};
      const pVal = Number(lw.raw_pressure_hpa || 1012);
      const isLow = pVal < 1002;
      const pTxt = lw.pressure || `${pVal} hPa`;
      const pTooltip = `<strong>${escapeLocalHtml(zone.name)}</strong><br>Surface Pressure: <b>${escapeLocalHtml(pTxt)}</b>${isLow ? " (Low Pressure)" : ""}<br>Wind: ${escapeLocalHtml(lw.windSpeed || "N/A")} · Condition: ${escapeLocalHtml(lw.condition || "Clear")}`;
      L.marker([zone.lat, zone.lng], {
        icon: L.divIcon({
          className: "isobar-label-wrap",
          iconSize: [78, 22],
          iconAnchor: [39, 11],
          html: `<span class="isobar-label ${isLow ? "is-low" : ""}">${escapeLocalHtml(pTxt)}</span>`
        })
      }).bindTooltip(pTooltip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(`<div class="zone-popup"><strong>${escapeLocalHtml(zone.name)}</strong><span>Surface Pressure: <b>${escapeLocalHtml(pTxt)}</b></span><br><span>Wind: ${escapeLocalHtml(lw.windSpeed || "N/A")} · ${escapeLocalHtml(lw.condition || "Clear")}</span></div>`).addTo(group);
    });

    if (activeSim && activeSim.inputs) {
      const simP = Number(activeSim.inputs.pressure_hpa || 1000);
      L.circle([activeSim.location.latitude, activeSim.location.longitude], {
        radius: 110000, color: "#7b4ec4", fillColor: "#9c74da", fillOpacity: 0.14, weight: 2
      }).bindTooltip(`<strong>Simulated Low Pressure</strong><br>${simP} hPa`, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .addTo(group).bindPopup(`<strong>Simulated Low Pressure</strong><br>${simP} hPa`);
    }
  }

  function addFloodRegion(group) {
    addRainfall(group);
    if (track && track.active && track.surge && typeof addSurgeZone === "function") {
      addSurgeZone(group, track);
    }
    const list = (floodData && floodData.zones) || [];
    const weights = list.map(z => [z.lat, z.lng, Math.min(1, Number(z.flood_risk_score || 0) / 100)]);
    const heat = createHeatLayer(weights, true);
    if (heat) heat.addTo(group);

    list.forEach(z => {
      const c = z.color || redGreenColor(z.flood_risk_score);
      const riskVal = Number(z.flood_risk_score || 0);
      const floodTip = `<strong>${escapeLocalHtml(z.name)}</strong><br>Flood Risk: <b>${escapeLocalHtml(z.flood_risk_score)}%</b> (${escapeLocalHtml(z.level)})<br>Discharge: ${escapeLocalHtml(z.river_discharge_m3s)} m³/s · Rain: ${escapeLocalHtml(z.rainfall_24h_mm)} mm`;
      const floodPopup =
        `<div class="zone-popup"><strong>${escapeLocalHtml(z.name)}</strong>` +
        `<span>Flood Risk: <b>${escapeLocalHtml(z.flood_risk_score)}% (${escapeLocalHtml(z.level)})</b></span><br>` +
        `<span>River Discharge: ${escapeLocalHtml(z.river_discharge_m3s)} m³/s (Danger ~${escapeLocalHtml(z.danger_discharge_m3s)})</span><br>` +
        `<span>24h Rainfall: ${escapeLocalHtml(z.rainfall_24h_mm)} mm</span></div>`;

      L.circle([z.lat, z.lng], {
        radius: 70000 + riskVal * 550,
        color: "#ffffff",
        opacity: 0.55,
        fillColor: c,
        weight: 1.5,
        fillOpacity: 0.24,
        interactive: false
      }).addTo(group);

      L.circle([z.lat, z.lng], {
        radius: 52000 + riskVal * 380,
        color: c,
        fillColor: c,
        weight: 2.4,
        fillOpacity: 0.22
      }).bindTooltip(floodTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(floodPopup).addTo(group);

      L.marker([z.lat, z.lng], {
        icon: L.divIcon({
          className: "aqi-badge-wrap",
          iconSize: [58, 22],
          iconAnchor: [29, 11],
          html: `<span class="aqi-badge-pin" style="background:${escapeLocalHtml(c)};">${Math.round(riskVal)}% Flood</span>`
        })
      }).bindTooltip(floodTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(floodPopup).addTo(group);
    });

    if (activeSim && activeSim.inputs && (Number(activeSim.inputs.rainfall_24h_mm) >= 100 || Number(activeSim.inputs.river_gauge_above_danger_m) >= 1.0)) {
      L.circle([activeSim.location.latitude, activeSim.location.longitude], {
        radius: 115000, className: "flood-watch-poly",
        color: "#dc2626", fillColor: "#dc2626", weight: 2, fillOpacity: 0.35
      }).bindTooltip(`<strong>Simulated Flood Zone (${escapeLocalHtml(activeSim.location.name)})</strong><br>Rain: ${escapeLocalHtml(activeSim.inputs.rainfall_24h_mm)} mm`, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .addTo(group).bindPopup(`<strong>Simulated Flood Zone (${escapeLocalHtml(activeSim.location.name)})</strong><br>Rain: ${escapeLocalHtml(activeSim.inputs.rainfall_24h_mm)} mm`);
    }
  }

  function addLandslideRegion(group) {
    const list = (landslideData && landslideData.zones) || [];
    const weights = list.map(z => [z.lat, z.lng, Math.min(1, Number(z.landslide_risk_score || 0) / 100)]);
    const heat = createHeatLayer(weights, true);
    if (heat) heat.addTo(group);

    list.forEach(z => {
      const c = z.color || redGreenColor(z.landslide_risk_score);
      const lsScore = Math.round(Number(z.landslide_risk_score || 0));
      const lsTip = `<strong>${escapeLocalHtml(z.name)}</strong><br>Landslide Risk: <b>${escapeLocalHtml(z.landslide_risk_score)}%</b> (${escapeLocalHtml(z.level)})<br>Slope: ${escapeLocalHtml(z.slope_deg)}° · Humidity: ${escapeLocalHtml(z.humidity_pct)}% · Rain: ${escapeLocalHtml(z.rainfall_24h_mm)} mm`;
      const lsPopup =
        `<div class="zone-popup"><strong>${escapeLocalHtml(z.name)}</strong>` +
        `<span>Landslide Risk: <b>${escapeLocalHtml(z.landslide_risk_score)}% (${escapeLocalHtml(z.level)})</b></span><br>` +
        `<span>Slope Proxy: ${escapeLocalHtml(z.slope_deg)}° · Humidity: ${escapeLocalHtml(z.humidity_pct)}%</span><br>` +
        `<span>24h Rainfall: ${escapeLocalHtml(z.rainfall_24h_mm)} mm</span></div>`;

      L.circle([z.lat, z.lng], {
        radius: 62000 + Number(z.landslide_risk_score || 0) * 520,
        color: c, fillColor: c, weight: 2, fillOpacity: 0.28
      }).bindTooltip(lsTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(lsPopup).addTo(group);

      L.marker([z.lat, z.lng], {
        icon: L.divIcon({
          className: "aqi-badge-wrap",
          iconSize: [58, 22],
          iconAnchor: [29, 11],
          html: `<span class="aqi-badge-pin" style="background:${escapeLocalHtml(c)};">${lsScore}% Risk</span>`
        })
      }).bindTooltip(lsTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(lsPopup).addTo(group);
    });
  }

  const TECTONIC_FAULTS = [
    {
      name: "Main Himalayan Thrust (Indian–Eurasian Plate)",
      rate: "~45–50 mm/yr continental collision",
      color: "#dc2626",
      weight: 3.2,
      dash: null,
      coords: [[35.2, 73.5], [34.1, 74.8], [32.6, 76.2], [31.0, 77.8], [29.9, 79.8], [28.3, 83.2], [27.4, 86.5], [27.1, 89.2], [27.6, 92.8], [28.6, 95.8]]
    },
    {
      name: "Indo-Burman & Andaman–Sumatra Trench (Indian–Burma Plate)",
      rate: "Active oblique subduction trench",
      color: "#b91c1c",
      weight: 3,
      dash: "8 5",
      coords: [[27.6, 95.8], [25.2, 94.6], [22.5, 93.4], [18.5, 93.0], [14.2, 92.6], [11.5, 92.2], [8.2, 93.1], [6.2, 94.5]]
    },
    {
      name: "Sulaiman–Kirthar Plate Margin (Western Transform)",
      rate: "Left-lateral transform plate boundary",
      color: "#ea580c",
      weight: 2.6,
      dash: "6 5",
      coords: [[35.2, 73.5], [33.5, 70.8], [31.0, 69.5], [28.2, 67.5], [25.2, 66.8]]
    },
    {
      name: "Kutch Rift & Allah Bund Active Fault (Zone V)",
      rate: "Intracratonic compressive fault",
      color: "#f97316",
      weight: 2.4,
      dash: "4 4",
      coords: [[23.9, 68.8], [23.6, 70.4], [23.2, 71.4]]
    },
    {
      name: "Narmada–Son Lineament Fault Zone",
      rate: "Central Indian paleo-rift fault",
      color: "#d97706",
      weight: 2,
      dash: "5 6",
      coords: [[21.8, 72.8], [22.5, 76.2], [23.2, 79.8], [24.1, 82.6]]
    }
  ];

  const BIS_ZONE_BANDS = [
    { name: "BIS Seismic Zone V · Himalayan West (J&K/HP/UK)", zone: "Zone V (Very High)", color: "#dc2626", center: [32.3, 77.2], radius: 240000 },
    { name: "BIS Seismic Zone V · Northeast India (Assam/Arunachal)", zone: "Zone V (Very High)", color: "#dc2626", center: [26.8, 93.2], radius: 260000 },
    { name: "BIS Seismic Zone V · Andaman & Nicobar Arc", zone: "Zone V (Very High)", color: "#dc2626", center: [11.6, 92.7], radius: 230000 },
    { name: "BIS Seismic Zone V · Kutch Rift (Gujarat)", zone: "Zone V (Very High)", color: "#dc2626", center: [23.4, 70.2], radius: 145000 },
    { name: "BIS Seismic Zone IV · Delhi–NCR & Gangetic Foothills", zone: "Zone IV (High)", color: "#f97316", center: [28.4, 78.6], radius: 220000 },
    { name: "BIS Seismic Zone IV · Bihar–Nepal Border", zone: "Zone IV (High)", color: "#f97316", center: [26.4, 86.2], radius: 190000 },
    { name: "BIS Seismic Zone IV · Koyna–Konkan", zone: "Zone IV (High)", color: "#f97316", center: [17.4, 73.8], radius: 110000 },
    { name: "BIS Seismic Zone III · West Coast & Narmada", zone: "Zone III (Moderate)", color: "#eab308", center: [21.5, 75.5], radius: 220000 }
  ];

  function inferBisZoneClient(lat, lon) {
    if ((lat >= 24.5 && lat <= 29.5 && lon >= 89.5 && lon <= 97.5)
      || (lat >= 6.5 && lat <= 14.5 && lon >= 91.5 && lon <= 94.5)
      || (lat >= 22.8 && lat <= 24.6 && lon >= 68.5 && lon <= 71.5)
      || (lat >= 30.0 && lat <= 35.5 && lon >= 73.5 && lon <= 80.5)) {
      return { zone: 5, label: "Zone V (Very High Damage Risk)" };
    }
    if ((lat >= 26.0 && lat <= 32.5 && lon >= 74.5 && lon <= 89.5)
      || (lat >= 16.8 && lat <= 18.2 && lon >= 73.2 && lon <= 74.5)) {
      return { zone: 4, label: "Zone IV (High Damage Risk)" };
    }
    if ((lat >= 18.5 && lat <= 23.0 && lon >= 71.5 && lon <= 76.5)
      || (lat >= 11.0 && lat <= 17.5 && lon >= 79.0 && lon <= 83.5)) {
      return { zone: 3, label: "Zone III (Moderate Damage Risk)" };
    }
    return { zone: 2, label: "Zone II (Low Seismic Risk · Stable Shield)" };
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const toRad = d => (d * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function nearestTectonicFault(lat, lng) {
    let best = { name: "Indian Craton Interior", distKm: 999 };
    TECTONIC_FAULTS.forEach(fault => {
      fault.coords.forEach(([fLat, fLng]) => {
        const d = haversineKm(lat, lng, fLat, fLng);
        if (d < best.distKm) best = { name: fault.name, distKm: Math.round(d) };
      });
    });
    return best;
  }

  function buildTectonicOverlay() {
    if (tectonicLayer) return tectonicLayer;
    const group = L.layerGroup();

    BIS_ZONE_BANDS.forEach(band => {
      L.circle(band.center, {
        radius: band.radius,
        color: band.color,
        weight: 1.3,
        opacity: 0.55,
        fillColor: band.color,
        fillOpacity: 0.10,
        dashArray: "4 4"
      }).bindTooltip(`<strong>${escapeLocalHtml(band.name)}</strong><br>${escapeLocalHtml(band.zone)}`, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(`<div class="zone-popup"><strong>${escapeLocalHtml(band.name)}</strong><span>${escapeLocalHtml(band.zone)}</span></div>`).addTo(group);
    });

    TECTONIC_FAULTS.forEach(fault => {
      L.polyline(fault.coords, {
        color: fault.color,
        weight: fault.weight,
        opacity: 0.9,
        dashArray: fault.dash || undefined
      }).bindTooltip(`<strong>${escapeLocalHtml(fault.name)}</strong><br>${escapeLocalHtml(fault.rate)}`, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(
          `<div class="zone-popup"><strong>${escapeLocalHtml(fault.name)}</strong><span>${escapeLocalHtml(fault.rate)}</span></div>`
        ).addTo(group);

      const mid = fault.coords[Math.floor(fault.coords.length / 2)];
      L.marker(mid, {
        icon: L.divIcon({
          className: "tectonic-label-wrap",
          iconSize: [140, 20],
          iconAnchor: [70, 10],
          html: `<span class="tectonic-label">${escapeLocalHtml(fault.name.split("(")[0].trim())}</span>`
        }),
        interactive: false
      }).addTo(group);
    });

    tectonicLayer = group;
    return tectonicLayer;
  }

  function setSatelliteMode(enabled, skipBaseSwap = false) {
    satelliteMode = Boolean(enabled);
    const mapContainer = document.getElementById("risk-map");
    if (mapContainer) mapContainer.classList.toggle("is-satellite-active", satelliteMode);
    if (map && grayBaseLayer && satelliteBaseLayer && !skipBaseSwap) {
      if (satelliteMode) {
        if (map.hasLayer(grayBaseLayer)) map.removeLayer(grayBaseLayer);
        if (!map.hasLayer(satelliteBaseLayer)) satelliteBaseLayer.addTo(map);
      } else {
        if (map.hasLayer(satelliteBaseLayer)) map.removeLayer(satelliteBaseLayer);
        if (!map.hasLayer(grayBaseLayer)) grayBaseLayer.addTo(map);
      }
    }
    if (map && grayLabelsLayer && satelliteLabelsLayer) {
      if (map.hasLayer(grayLabelsLayer)) map.removeLayer(grayLabelsLayer);
      if (map.hasLayer(satelliteLabelsLayer)) map.removeLayer(satelliteLabelsLayer);
    }
    if (indiaStateLayer && typeof indiaStateLayer.setStyle === "function") {
      indiaStateLayer.setStyle({
        color: satelliteMode ? "rgba(226, 232, 240, 0.52)" : "#7c9bac",
        fillOpacity: satelliteMode ? 0.01 : 0.12
      });
    }
    if (indiaOutlineLayer && typeof indiaOutlineLayer.setStyle === "function") {
      indiaOutlineLayer.setStyle({
        color: satelliteMode ? "#ffffff" : "#174765",
        fillOpacity: satelliteMode ? 0.0 : 0.08
      });
    }
    const satBtn = document.getElementById("toggle-satellite-btn");
    if (satBtn) {
      satBtn.classList.toggle("is-active", satelliteMode);
      satBtn.setAttribute("aria-pressed", String(satelliteMode));
    }
    document.querySelectorAll("[data-bubble-satellite]").forEach(el => {
      el.classList.toggle("is-active", satelliteMode);
      el.setAttribute("aria-pressed", String(satelliteMode));
    });
  }

  function setTectonicVisible(visible) {
    tectonicVisible = Boolean(visible);
    const layer = buildTectonicOverlay();
    if (map && typeof map.addLayer === "function" && typeof map.removeLayer === "function") {
      if (tectonicVisible) layer.addTo(map);
      else map.removeLayer(layer);
    }
    const btn = document.getElementById("toggle-tectonic-btn");
    if (btn) {
      btn.classList.toggle("is-active", tectonicVisible);
      btn.setAttribute("aria-pressed", String(tectonicVisible));
    }
    document.querySelectorAll("[data-bubble-tectonic]").forEach(el => {
      el.classList.toggle("is-active", tectonicVisible);
      el.setAttribute("aria-pressed", String(tectonicVisible));
    });
  }

  function aqiColorClient(usAqi) {
    const v = Number(usAqi || 0);
    if (v <= 50) return "#16a34a";
    if (v <= 100) return "#eab308";
    if (v <= 150) return "#f97316";
    if (v <= 200) return "#dc2626";
    if (v <= 300) return "#9333ea";
    return "#7f1d1d";
  }

  function addAqiRegion(group) {
    const stations = (aqiData && aqiData.stations) || [];
    const weights = stations.map(s => [s.lat, s.lng, Math.min(1, Number(s.us_aqi || 0) / 220)]);
    const heat = createHeatLayer(weights, true);
    if (heat) heat.addTo(group);

    stations.forEach(s => {
      const c = s.color || aqiColorClient(s.us_aqi);
      const aqiTip = `<strong>${escapeLocalHtml(s.name)}</strong><br>US AQI: <b>${escapeLocalHtml(s.us_aqi)}</b> (${escapeLocalHtml(s.category)})<br>PM2.5: ${escapeLocalHtml(s.pm2_5)} µg/m³ · PM10: ${escapeLocalHtml(s.pm10)} µg/m³`;
      const aqiPopup =
        `<div class="zone-popup"><strong>${escapeLocalHtml(s.name)}</strong>` +
        `<span>US AQI: <b>${escapeLocalHtml(s.us_aqi)} (${escapeLocalHtml(s.category)})</b></span><br>` +
        `<span>PM2.5: ${escapeLocalHtml(s.pm2_5)} µg/m³ · PM10: ${escapeLocalHtml(s.pm10)} µg/m³</span><br>` +
        `<span>NO₂: ${escapeLocalHtml(s.no2)} · O₃: ${escapeLocalHtml(s.ozone)}</span></div>`;

      L.circle([s.lat, s.lng], {
        radius: 58000 + Math.min(200, Number(s.us_aqi || 0)) * 280,
        color: c,
        fillColor: c,
        weight: 1.8,
        fillOpacity: 0.25
      }).bindTooltip(aqiTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(aqiPopup).addTo(group);

      L.marker([s.lat, s.lng], {
        icon: L.divIcon({
          className: "aqi-badge-wrap",
          iconSize: [52, 22],
          iconAnchor: [26, 11],
          html: `<span class="aqi-badge-pin" style="background:${escapeLocalHtml(c)};">AQI ${escapeLocalHtml(s.us_aqi)}</span>`
        })
      }).bindTooltip(aqiTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(aqiPopup).addTo(group);
    });
  }

  function addEarthquakeRegion(group) {
    const regs = (earthquakeData && earthquakeData.regions) || [];
    const quakes = (earthquakeData && earthquakeData.recent_earthquakes) || [];

    regs.forEach(r => {
      const c = r.color || redGreenColor(r.hazard_score);
      const eqRegTip = `<strong>${escapeLocalHtml(r.name)}</strong><br>30d M≥4.5 Prob: <b>${escapeLocalHtml(r.m45_prob_30d_pct)}%</b> (${escapeLocalHtml(r.level || "Moderate")})<br>BIS Zone ${escapeLocalHtml(r.bis_zone)} · 30d Quakes: ${escapeLocalHtml(r.events_30d)} · 365d Max: M ${escapeLocalHtml(r.max_mag_365d)}`;
      const eqRegPopup =
        `<div class="zone-popup"><strong>${escapeLocalHtml(r.name)}</strong>` +
        `<span>30d M≥4.5 Probability: <b>${escapeLocalHtml(r.m45_prob_30d_pct)}%</b></span><br>` +
        `<span>30d Quakes (M≥3.5): ${escapeLocalHtml(r.events_30d)} · 365d Max: M ${escapeLocalHtml(r.max_mag_365d)}</span></div>`;

      L.circle([r.lat, r.lng], {
        radius: 135000,
        color: c, fillColor: c, weight: 2, dashArray: "5 4", fillOpacity: 0.18
      }).bindTooltip(eqRegTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(eqRegPopup).addTo(group);

      L.marker([r.lat, r.lng], {
        icon: L.divIcon({
          className: "aqi-badge-wrap",
          iconSize: [68, 22],
          iconAnchor: [34, 11],
          html: `<span class="aqi-badge-pin" style="background:${escapeLocalHtml(c)};">Prob ${escapeLocalHtml(r.m45_prob_30d_pct)}%</span>`
        })
      }).bindTooltip(eqRegTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(eqRegPopup).addTo(group);
    });

    quakes.forEach(q => {
      const c = q.mag >= 5.0 ? "#dc2626" : (q.mag >= 4.2 ? "#f97316" : "#eab308");
      const qTip = `<strong>M ${escapeLocalHtml(q.mag)} Earthquake</strong><br>${escapeLocalHtml(q.place)}<br>Depth: ${escapeLocalHtml(q.depth_km)} km`;
      L.circleMarker([q.lat, q.lng], {
        radius: Math.max(5, (Number(q.mag) - 2.5) * 4),
        color: "#fff", weight: 1.8, fillColor: c, fillOpacity: 0.92
      }).bindTooltip(qTip, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
        .bindPopup(
          `<div class="zone-popup"><strong>M ${escapeLocalHtml(q.mag)} Earthquake</strong>` +
          `<span>${escapeLocalHtml(q.place)}</span><br>` +
          `<span>Depth: ${escapeLocalHtml(q.depth_km)} km · ${escapeLocalHtml(q.time_iso)}</span></div>`
        ).addTo(group);
    });
  }

  function buildLayer(name) {
    if (layerCache[name]) return layerCache[name];
    const group = L.layerGroup();
    const weights = zones.map(zone => [zone.lat, zone.lng, zone.weight]);

    if (name === "Flood") {
      addFloodRegion(group);
    } else if (name === "Landslide") {
      addLandslideRegion(group);
    } else if (name === "Earthquake") {
      addEarthquakeRegion(group);
    } else if (name === "Cyclone") {
      const heat = createHeatLayer(weights);
      if (heat) heat.addTo(group);
      addCyclone(group, true);

    } else if (name === "AQI") {
      addAqiRegion(group);
    } else if (name === "Pressure") {
      const heat = createHeatLayer(weights);
      if (heat) heat.addTo(group);
      addPressure(group);
    } else {
      const heat = createHeatLayer(weights);
      if (heat) heat.addTo(group);
    }

    if (name === "Risk Zones") {
      addRainfall(group);
      addUnifiedHazardSignals(group);
      addZonePopups(group);
      addCyclone(group, false);
    }
    if (activeSim && (name === "Risk Zones" || name === "Cyclone" || name === "Flood" || name === "Landslide")) {
      addSimulatedTrajectory(group);
    }
    layerCache[name] = group;
    return group;
  }

  function updateLegendAndHeading(name) {
    const legend = document.getElementById("map-legend");
    const eyebrow = document.getElementById("map-mode-eyebrow");
    const heading = document.getElementById("map-page-heading");
    const def = layerDefinitions.find(l => l.name === name);
    if (heading && def) heading.textContent = def.label;
    if (eyebrow) {
      eyebrow.textContent = name === "Earthquake"
        ? "HISTORICAL CATALOG STUDY, PROBABILITY FORECAST & ACCURACY AUDIT"
        : "CURRENT LIVE API TELEMETRY ONLY";
    }
    if (legend) {
      if (name === "AQI") {
        legend.innerHTML = `
          <span><i class="legend-dot rg-safe"></i>Good (0–50)</span>
          <span><i class="legend-dot rg-mod"></i>Moderate (51–100)</span>
          <span><i class="legend-dot rg-high"></i>Sensitive (101–150)</span>
          <span><i class="legend-dot rg-crit"></i>Unhealthy (151+)</span>`;
      } else if (name === "Flood" || name === "Landslide" || name === "Earthquake") {
        legend.innerHTML = `
          <span><i class="legend-dot rg-safe"></i>Safe (Green)</span>
          <span><i class="legend-dot rg-mod"></i>Moderate</span>
          <span><i class="legend-dot rg-high"></i>Sensitive</span>
          <span><i class="legend-dot rg-crit"></i>Highly Sensitive (Red)</span>`;
      } else {
        legend.innerHTML = `
          <span><i class="legend-dot low"></i>Safe / Low</span>
          <span><i class="legend-dot moderate"></i>Moderate</span>
          <span><i class="legend-dot high"></i>High</span>
          <span><i class="legend-dot critical"></i>Critical</span>`;
      }
    }
  }

  function renderHazardAnalysisPanel(name) {
    const panel = document.getElementById("hazard-analysis-panel");
    if (!panel) return;

    if (name === "Flood" && floodData) {
      const s = floodData.summary || {};
      panel.hidden = false;
      panel.innerHTML = `
        <div class="section-title">
          <div><p class="eyebrow">HYDROLOGICAL FLOOD &amp; LIVE PRECIPITATION · RED–GREEN RISK SCALE</p><h2>Indian River Basins, Rainfall &amp; Flood Risk</h2></div>
          <span class="updated-pill"><i data-lucide="waves"></i> ${escapeLocalHtml(floodData.source || "Open-Meteo GloFAS")}</span>
        </div>
        <div class="hazard-kpi-grid">
          <div class="hazard-kpi"><span>Basins Monitored</span><strong>${escapeLocalHtml(s.total_basins)}</strong></div>
          <div class="hazard-kpi"><span>Sensitive / High Risk</span><strong style="color:#dc2626;">${escapeLocalHtml(s.sensitive_basins)}</strong></div>
          <div class="hazard-kpi"><span>Safe Basins</span><strong style="color:#16a34a;">${escapeLocalHtml(s.safe_basins)}</strong></div>
          <div class="hazard-kpi"><span>Peak Basin Risk</span><strong>${escapeLocalHtml(s.max_flood_risk)}%</strong></div>
        </div>
        <div class="hazard-zone-grid">
          ${(floodData.zones || []).map(z => `
            <article class="hazard-zone-card" style="border-left: 4px solid ${escapeLocalHtml(z.color)};">
              <div class="hz-top">
                <strong>${escapeLocalHtml(z.name)}</strong>
                <span class="hz-pill" style="background:${escapeLocalHtml(z.color)};">${escapeLocalHtml(z.flood_risk_score)}% · ${escapeLocalHtml(z.level)}</span>
              </div>
              <div class="hz-meta">
                <span>Discharge: <b>${escapeLocalHtml(z.river_discharge_m3s)} m³/s</b> (Ref: ${escapeLocalHtml(z.danger_discharge_m3s)} m³/s)</span>
                <span>24h Rain: <b>${escapeLocalHtml(z.rainfall_24h_mm)} mm</b> · ${escapeLocalHtml(z.condition)}</span>
              </div>
            </article>
          `).join("")}
        </div>`;
      refreshIcons();
      return;
    }

    if (name === "Landslide" && landslideData) {
      const s = landslideData.summary || {};
      panel.hidden = false;
      panel.innerHTML = `
        <div class="section-title">
          <div><p class="eyebrow">SLOPE &amp; PRECIPITATION TRIGGER · RED–GREEN RISK SCALE</p><h2>India Landslide Susceptibility Analysis</h2></div>
          <span class="updated-pill"><i data-lucide="mountain"></i> ${escapeLocalHtml(landslideData.source || "GSI + Open-Meteo")}</span>
        </div>
        <div class="hazard-kpi-grid">
          <div class="hazard-kpi"><span>Terrain Zones</span><strong>${escapeLocalHtml(s.total_zones)}</strong></div>
          <div class="hazard-kpi"><span>Sensitive Slopes</span><strong style="color:#dc2626;">${escapeLocalHtml(s.sensitive_zones)}</strong></div>
          <div class="hazard-kpi"><span>Safe Plains</span><strong style="color:#16a34a;">${escapeLocalHtml(s.safe_zones)}</strong></div>
          <div class="hazard-kpi"><span>Peak Susceptibility</span><strong>${escapeLocalHtml(s.max_landslide_risk)}%</strong></div>
        </div>
        <div class="hazard-zone-grid">
          ${(landslideData.zones || []).map(z => `
            <article class="hazard-zone-card" style="border-left: 4px solid ${escapeLocalHtml(z.color)};">
              <div class="hz-top">
                <strong>${escapeLocalHtml(z.name)}</strong>
                <span class="hz-pill" style="background:${escapeLocalHtml(z.color)};">${escapeLocalHtml(z.landslide_risk_score)}% · ${escapeLocalHtml(z.level)}</span>
              </div>
              <div class="hz-meta">
                <span>Slope: <b>${escapeLocalHtml(z.slope_deg)}°</b> · Humidity: <b>${escapeLocalHtml(z.humidity_pct)}%</b></span>
                <span>24h Rain: <b>${escapeLocalHtml(z.rainfall_24h_mm)} mm</b> · ${escapeLocalHtml(z.condition)}</span>
              </div>
            </article>
          `).join("")}
        </div>`;
      refreshIcons();
      return;
    }

    if (name === "Earthquake" && earthquakeData) {
      const cs = earthquakeData.catalog_stats || {};
      const bt = earthquakeData.backtest || {};
      panel.hidden = false;
      panel.innerHTML = `
        <div class="section-title">
          <div><p class="eyebrow">USGS SEISMIC CATALOG STUDY &amp; HINDCAST ACCURACY</p><h2>Earthquake Hazard Forecast &amp; Past Warning Verification</h2></div>
          <span class="updated-pill"><i data-lucide="activity"></i> ${escapeLocalHtml(cs.total_events_365d)} Quakes Studied (1 Yr)</span>
        </div>
        <p class="eq-science-note">${escapeLocalHtml(earthquakeData.scientific_note || "")}</p>
        <div class="hazard-kpi-grid eq-kpis">
          <div class="hazard-kpi"><span>365-Day Catalog Events</span><strong>${escapeLocalHtml(cs.total_events_365d)}</strong></div>
          <div class="hazard-kpi"><span>Past 30-Day Quakes</span><strong>${escapeLocalHtml(cs.recent_30d_events)} (Max M ${escapeLocalHtml(cs.max_magnitude_365d)})</strong></div>
          <div class="hazard-kpi"><span>Warning Hit Rate (Recall)</span><strong style="color:#0284c7;">${escapeLocalHtml(bt.recall_hit_rate_pct)}%</strong></div>
          <div class="hazard-kpi"><span>Warning Precision</span><strong>${escapeLocalHtml(bt.precision_pct)}% (${escapeLocalHtml(bt.true_positives)} TP / ${escapeLocalHtml(bt.false_alarms)} FP)</strong></div>
          <div class="hazard-kpi"><span>Overall Rolling Accuracy</span><strong style="color:#16a34a;">${escapeLocalHtml(bt.overall_accuracy_pct)}%</strong></div>
        </div>
        <h3 class="eq-subhead">30-Day M≥4.5 Regional Seismic Forecast (BIS Zonation + USGS Clustering)</h3>
        <div class="hazard-zone-grid">
          ${(earthquakeData.regions || []).map(r => `
            <article class="hazard-zone-card" style="border-left: 4px solid ${escapeLocalHtml(r.color)};">
              <div class="hz-top">
                <strong>${escapeLocalHtml(r.name)}</strong>
                <span class="hz-pill" style="background:${escapeLocalHtml(r.color)};">Prob ${escapeLocalHtml(r.m45_prob_30d_pct)}% · ${escapeLocalHtml(r.level)}</span>
              </div>
              <div class="hz-meta">
                <span>BIS Zone ${escapeLocalHtml(r.bis_zone)} · Last 30d: <b>${escapeLocalHtml(r.events_30d)}</b> events (Max M ${escapeLocalHtml(r.max_mag_30d)})</span>
                <span>365d Total: <b>${escapeLocalHtml(r.events_365d)}</b> events (Max M ${escapeLocalHtml(r.max_mag_365d)})</span>
              </div>
            </article>
          `).join("")}
        </div>
        ${Array.isArray(bt.recent_verifications) && bt.recent_verifications.length ? `
          <h3 class="eq-subhead">Retrospective Verification: Were Past 30-Day Warnings Accurate?</h3>
          <div class="eq-table-wrap">
            <table class="eq-verify-table">
              <thead><tr><th>Window Date</th><th>Seismic Region</th><th>Issued Warning</th><th>Prior 30d M≥3.5</th><th>Actual Max Mag Next 30d</th><th>Verification</th></tr></thead>
              <tbody>
                ${bt.recent_verifications.map(v => {
                  const ok = v.outcome === "Accurate Warning" || v.outcome === "Correct Quiet Window";
                  return `<tr>
                    <td>${escapeLocalHtml(v.date)}</td>
                    <td>${escapeLocalHtml(v.region)}</td>
                    <td>${escapeLocalHtml(v.issued_warning)}</td>
                    <td>${escapeLocalHtml(v.prior_30d_events)}</td>
                    <td>M ${escapeLocalHtml(v.actual_max_mag_next_30d)}</td>
                    <td><span class="eq-outcome ${ok ? "is-ok" : "is-miss"}">${escapeLocalHtml(v.outcome)}</span></td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>` : ""}`;
      refreshIcons();
      return;
    }

    if (name === "AQI" && aqiData) {
      const s = aqiData.summary || {};
      panel.hidden = false;
      panel.innerHTML = `
        <div class="section-title">
          <div><p class="eyebrow">LIVE AIR QUALITY SURVEILLANCE · ALL INDIA</p><h2>National Air Quality Index (US AQI &amp; Particulates)</h2></div>
          <span class="updated-pill"><i data-lucide="wind"></i> ${escapeLocalHtml(aqiData.source || "Open-Meteo Air Quality")}</span>
        </div>
        <div class="hazard-kpi-grid">
          <div class="hazard-kpi"><span>Cities Monitored</span><strong>${escapeLocalHtml(s.total_stations)}</strong></div>
          <div class="hazard-kpi"><span>Mean National AQI</span><strong>${escapeLocalHtml(s.avg_aqi)}</strong></div>
          <div class="hazard-kpi"><span>Peak City AQI</span><strong style="color:#dc2626;">${escapeLocalHtml(s.max_aqi)} (${escapeLocalHtml(s.most_polluted_city)})</strong></div>
          <div class="hazard-kpi"><span>Clean Air Cities (≤50)</span><strong style="color:#16a34a;">${escapeLocalHtml(s.good_stations)}</strong></div>
        </div>
        <div class="hazard-zone-grid">
          ${(aqiData.stations || []).slice(0, 16).map(st => `
            <article class="hazard-zone-card" style="border-left: 4px solid ${escapeLocalHtml(st.color)};">
              <div class="hz-top">
                <strong>${escapeLocalHtml(st.name)}</strong>
                <span class="hz-pill" style="background:${escapeLocalHtml(st.color)};">AQI ${escapeLocalHtml(st.us_aqi)} · ${escapeLocalHtml(st.category)}</span>
              </div>
              <div class="hz-meta">
                <span>PM2.5: <b>${escapeLocalHtml(st.pm2_5)} µg/m³</b> · PM10: <b>${escapeLocalHtml(st.pm10)} µg/m³</b></span>
                <span>NO₂: <b>${escapeLocalHtml(st.no2)}</b> · O₃: <b>${escapeLocalHtml(st.ozone)}</b></span>
              </div>
            </article>
          `).join("")}
        </div>`;
      refreshIcons();
      return;
    }

    panel.hidden = true;
    panel.innerHTML = "";
  }

  async function ensureLayerData(name) {
    if (name === "Risk Zones") {
      const jobs = [];
      if (!floodData && typeof getFloodAnalysis === "function") jobs.push(getFloodAnalysis().then(d => { floodData = d; }).catch(() => {}));
      if (!aqiData && typeof getAqiAnalysis === "function") jobs.push(getAqiAnalysis().then(d => { aqiData = d; }).catch(() => {}));
      if (!landslideData && typeof getLandslideAnalysis === "function") jobs.push(getLandslideAnalysis().then(d => { landslideData = d; }).catch(() => {}));
      if (!earthquakeData && typeof getEarthquakeAnalysis === "function") jobs.push(getEarthquakeAnalysis().then(d => { earthquakeData = d; }).catch(() => {}));
      if (!alertsData && typeof getGovtAlerts === "function") jobs.push(getGovtAlerts().then(d => { alertsData = d; }).catch(() => {}));
      if (jobs.length) {
        await Promise.allSettled(jobs);
        delete layerCache["Risk Zones"];
      }
      return;
    }
    if (name === "Flood" && !floodData && typeof getFloodAnalysis === "function") {
      try { floodData = await getFloodAnalysis(); delete layerCache["Flood"]; } catch (e) { showMapError(e.message); }
    } else if (name === "Landslide" && !landslideData && typeof getLandslideAnalysis === "function") {
      try { landslideData = await getLandslideAnalysis(); delete layerCache["Landslide"]; } catch (e) { showMapError(e.message); }
    } else if (name === "AQI" && !aqiData && typeof getAqiAnalysis === "function") {
      try { aqiData = await getAqiAnalysis(); delete layerCache["AQI"]; } catch (e) { showMapError(e.message); }
    } else if (name === "Earthquake" && !earthquakeData && typeof getEarthquakeAnalysis === "function") {
      try { earthquakeData = await getEarthquakeAnalysis(); delete layerCache["Earthquake"]; } catch (e) { showMapError(e.message); }
    }
  }

  const TECTONIC_ALLOWED_LAYERS = new Set(["Earthquake"]);

  async function updateActiveLayer(name) {
    const normalized = name === "Rainfall" ? "Flood" : name;
    const resolvedName = layerDefinitions.some(l => l.name === normalized) ? normalized : "Risk Zones";
    currentLayer = resolvedName;

    document.querySelectorAll(".layer-nav-item, .h-layer-pill, .bubble-pill[data-layer]").forEach(button => {
      const active = button.dataset.layer === resolvedName;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll(".layers-menu button").forEach(button => {
      button.classList.toggle("is-active", button.dataset.layer === resolvedName);
    });
    document.querySelectorAll(".h-nav-pill, .nav-item[data-vnav]").forEach(pill => {
      const target = pill.dataset.hnav || pill.dataset.vnav;
      const on = (resolvedName === "Flood" && target === "flood")
        || (resolvedName === "Landslide" && target === "landslide")
        || (resolvedName === "Earthquake" && target === "earthquake")
        || ((resolvedName === "Risk Zones" || resolvedName === "Cyclone" || resolvedName === "AQI" || resolvedName === "Pressure") && target === "map");
      pill.classList.toggle("is-active", on);
    });

    const def = layerDefinitions.find(layer => layer.name === resolvedName);
    const displayLabel = def ? def.label : resolvedName;
    const labelEl = document.getElementById("map-layer-label");
    labelEl.innerHTML = `<i data-lucide="${def ? def.icon : "map"}"></i><span>${escapeLocalHtml(displayLabel)}</span>`;
    labelEl.classList.remove("is-popping");
    void labelEl.offsetWidth;
    labelEl.classList.add("is-popping");
    document.getElementById("live-layer-name").textContent = displayLabel;
    const dockCopy = document.getElementById("map-dock-layer-copy");
    if (dockCopy) dockCopy.textContent = displayLabel;

    updateLegendAndHeading(resolvedName);
    refreshIcons();

    await ensureLayerData(resolvedName);
    if (currentLayer !== resolvedName) return;
    if (activeOverlay) map.removeLayer(activeOverlay);
    activeOverlay = buildLayer(resolvedName).addTo(map);
    const tectonicAllowed = TECTONIC_ALLOWED_LAYERS.has(resolvedName);
    const toolbarTectonicBtn = document.getElementById("toggle-tectonic-btn");
    if (toolbarTectonicBtn) toolbarTectonicBtn.hidden = !tectonicAllowed;
    document.querySelectorAll("[data-bubble-tectonic], [data-tectonic-sep]").forEach(el => {
      el.hidden = !tectonicAllowed;
    });
    if (mapLayerControl) {
      const tecOverlay = buildTectonicOverlay();
      if (tectonicAllowed && !tectonicInControl && typeof mapLayerControl.addOverlay === "function") {
        mapLayerControl.addOverlay(tecOverlay, "Seismic & Tectonic Plates");
        tectonicInControl = true;
      } else if (!tectonicAllowed && tectonicInControl && typeof mapLayerControl.removeLayer === "function") {
        mapLayerControl.removeLayer(tecOverlay);
        tectonicInControl = false;
      }
    }
    if (!tectonicAllowed) setTectonicVisible(false);
    else setTectonicVisible(true);
    if (window.history && window.history.replaceState) {
      const nextUrl = new URL(window.location.href);
      if (resolvedName === "Risk Zones") nextUrl.searchParams.delete("layer");
      else nextUrl.searchParams.set("layer", resolvedName);
      window.history.replaceState({}, "", nextUrl.toString());
    }
    updateLiveData(resolvedName);
    renderHazardAnalysisPanel(resolvedName);
  }

  function renderLiveData(data) {
    const container = document.getElementById("live-data-content");
    const extra = document.getElementById("live-extra");
    if (!data || !Object.keys(data).length) {
      document.getElementById("live-updated").textContent = "—";
      container.innerHTML = '<p class="no-data">No data available for this layer.</p>';
      if (extra) extra.innerHTML = "";
      return;
    }
    document.getElementById("live-updated").textContent = data.lastUpdated || "—";
    const icons = {
      windSpeed: "wind", pressure: "gauge", location: "map-pin", rainfall: "cloud-rain",
      intensity: "cloud-drizzle", affectedArea: "waves", alertLevel: "triangle-alert",
      gusts: "wind", direction: "compass", trend: "activity", status: "tornado",
      motion: "navigation", pattern: "cloud-lightning", landfall: "flag",
      highestRiskZone: "mountain", riskScore: "gauge", sensitiveZones: "triangle-alert",
      events30d: "activity", maxMag365d: "zap", backtestHitRate: "check-circle-2", warningPrecision: "target", usAqi: "gauge", category: "wind", pm25: "cloud", pm10: "cloud-fog"
    };
    const labels = {
      windSpeed: "Wind Speed", pressure: "Pressure", location: "Location", rainfall: "Rainfall",
      intensity: "Intensity", affectedArea: "Affected Area", alertLevel: "Alert Level",
      gusts: "Wind Gusts", direction: "Direction", trend: "Pressure Trend", status: "Status",
      motion: "Motion", pattern: "Pattern", landfall: "Landfall",
      highestRiskZone: "Peak Susceptible Zone", riskScore: "Peak Score", sensitiveZones: "Sensitive Slopes",
      events30d: "Quakes (Last 30d)", maxMag365d: "Max Mag (365d)", backtestHitRate: "Warning Hit Rate", warningPrecision: "Precision", usAqi: "US AQI", category: "Air Quality", pm25: "PM2.5", pm10: "PM10"
    };
    container.innerHTML = Object.entries(data)
      .filter(([key]) => !nonMetricKeys.includes(key))
      .map(([key, value], idx) => `
      <div class="live-metric animate-in" style="--stagger:${idx}"><i><i data-lucide="${icons[key] || "activity"}"></i></i>
        <div><span>${escapeLocalHtml(labels[key] || key)}</span><strong>${escapeLocalHtml(value)}</strong></div>
      </div>`).join("");

    if (extra) {
      const parts = [];
      if (Array.isArray(data.timeline) && data.timeline.length) {
        parts.push(`<ul class="forecast-timeline">${data.timeline.map(step => `<li><strong>${escapeLocalHtml(step.time)}</strong><span>${escapeLocalHtml(step.text)}</span></li>`).join("")}</ul>`);
      }
      if (data.note) parts.push(`<p class="track-note">${escapeLocalHtml(data.note)}</p>`);
      extra.innerHTML = parts.join("");
    }
    refreshIcons();
  }

  async function updateLiveData(name) {
    const cacheKey = `${name}_${activeLat.toFixed(2)}_${activeLng.toFixed(2)}`;
    if (liveDataCache[cacheKey]) {
      renderLiveData(liveDataCache[cacheKey]);
      return;
    }
    const container = document.getElementById("live-data-content");
    const extra = document.getElementById("live-extra");
    container.innerHTML = '<p class="no-data">Loading live API data…</p>';
    if (extra) extra.innerHTML = "";
    try {
      const data = await getLiveData(name, activeLat, activeLng);
      liveDataCache[cacheKey] = data;
      if (currentLayer === name) renderLiveData(data);
    } catch (error) {
      container.innerHTML = `<p class="no-data">${escapeLocalHtml(error.message)}</p>`;
    }
  }

  function populateLayerMenu() {
    const menu = document.getElementById("layers-menu");
    const toggle = document.getElementById("layers-toggle");
    const bubble = document.getElementById("map-floating-bubble");

    if (menu) {
      menu.innerHTML = layerDefinitions.map(layer => `<button type="button" data-layer="${escapeLocalHtml(layer.name)}" class="${layer.name === currentLayer ? "is-active" : ""}"><i data-lucide="${layer.icon}"></i>${escapeLocalHtml(layer.label)}</button>`).join("");
    }
    if (bubble) {
      bubble.innerHTML =
        layerDefinitions.map(layer =>
          `<button type="button" class="bubble-pill ${layer.name === currentLayer ? "is-active" : ""}" data-layer="${escapeLocalHtml(layer.name)}" aria-pressed="${layer.name === currentLayer}"><i data-lucide="${layer.icon}"></i><span>${escapeLocalHtml(layer.label === "General Live Map" ? "Hazard Map" : layer.label)}</span></button>`
        ).join("") +
        `<span class="bubble-sep" aria-hidden="true"></span>` +
        `<button type="button" class="bubble-pill is-satellite ${satelliteMode ? "is-active" : ""}" data-bubble-satellite="true" aria-pressed="${satelliteMode}"><i data-lucide="satellite"></i><span>Satellite</span></button>` +
        `<span class="bubble-sep" data-tectonic-sep="true" ${TECTONIC_ALLOWED_LAYERS.has(currentLayer) ? "" : "hidden"} aria-hidden="true"></span>` +
        `<button type="button" class="bubble-pill is-tectonic ${tectonicVisible ? "is-active" : ""}" data-bubble-tectonic="true" ${TECTONIC_ALLOWED_LAYERS.has(currentLayer) ? "" : "hidden"} aria-pressed="${tectonicVisible}"><i data-lucide="layers"></i><span>Seismic Plates</span></button>`;
      bubble.addEventListener("click", event => {
        const layerBtn = event.target.closest("button[data-layer]");
        if (layerBtn) {
          updateActiveLayer(layerBtn.dataset.layer);
          return;
        }
        if (event.target.closest("[data-bubble-satellite]")) {
          setSatelliteMode(!satelliteMode);
          return;
        }
        if (event.target.closest("[data-bubble-tectonic]")) {
          setTectonicVisible(!tectonicVisible);
        }
      });
    }

    if (menu && toggle) {
      const setMenuOpen = open => {
        menu.hidden = false;
        menu.classList.toggle("is-open", open);
        menu.setAttribute("aria-hidden", String(!open));
        toggle.setAttribute("aria-expanded", String(open));
      };

      setMenuOpen(false);
      menu.addEventListener("click", event => {
        const button = event.target.closest("button[data-layer]");
        if (button) {
          updateActiveLayer(button.dataset.layer);
          setMenuOpen(false);
        }
      });
      toggle.addEventListener("click", () => {
        setMenuOpen(!menu.classList.contains("is-open"));
      });
      document.addEventListener("click", event => {
        if (!event.target.closest(".layers-menu-wrap")) setMenuOpen(false);
      });
    }
    document.querySelectorAll(".layer-nav-item").forEach(button => button.addEventListener("click", () => updateActiveLayer(button.dataset.layer)));
    refreshIcons();
  }

  async function searchLocation(query) {
    locationWasSearched = true;
    const error = document.getElementById("map-error");
    error.textContent = `Searching India for “${query}”…`;
    error.hidden = false;
    try {
      const coordMatch = String(query || "").trim().match(/^([-+]?\d*\.?\d+)[,\s]+([-+]?\d*\.?\d+)$/);
      let location = null;
      if (coordMatch) {
        const cLat = parseFloat(coordMatch[1]);
        const cLng = parseFloat(coordMatch[2]);
        let revName = `Area (${cLat.toFixed(2)}, ${cLng.toFixed(2)})`;
        if (typeof reverseGeocodeLocation === "function") {
          try {
            const rev = await reverseGeocodeLocation(cLat, cLng);
            if (rev && rev.name) revName = rev.name;
          } catch (_) {}
        }
        location = { name: revName, lat: cLat, lng: cLng };
      } else if (typeof searchIndianLocation === "function") {
        location = await searchIndianLocation(query);
      } else if (typeof findKnownPlace === "function") {
        const known = findKnownPlace(query);
        if (known) location = { name: query, lat: known[0], lng: known[1] };
      }

      if (!location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) {
        error.textContent = `No Indian place found for “${query}”. Try a city, district, state, or lat, lng.`;
        return;
      }
      error.hidden = true;
      activeLat = location.lat;
      activeLng = location.lng;
      updateLiveData(currentLayer);
      const point = [location.lat, location.lng];
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        map.setView(point, Math.max(map.getZoom(), 8));
      } else {
        map.flyTo(point, Math.max(map.getZoom(), 8), { duration: 1.0 });
      }
      if (!searchMarker) {
        searchMarker = L.marker(point).addTo(map);
      } else {
        searchMarker.setLatLng(point);
      }
      let scoreText = "";
      let liveScore = null;
      try {
        liveScore = await getSafetyScore(location.lat, location.lng);
      } catch (_) {}
      const simEval = activeSim ? computeSpatialSimulatedScore(location.lat, location.lng, liveScore, location.name) : null;
      if (simEval) {
        const chip = scoreInfoChipHtml(buildSafetyFormulaPayload(simEval, location.name));
        scoreText = `<br><span>Simulated SafetyScore: <b>${escapeLocalHtml(simEval.score)}/100</b> (${escapeLocalHtml(simEval.level)} risk) ${chip}</span><br><span>~${simEval.distKm} km from simulated disaster path</span>`;
      } else if (liveScore) {
        const chip = scoreInfoChipHtml(buildSafetyFormulaPayload(liveScore, location.name));
        scoreText = `<br><span>SafetyScore: <b>${escapeLocalHtml(liveScore.score)}/100</b> (${escapeLocalHtml(liveScore.level)} risk) ${chip}</span>`;
      }
      searchMarker.bindPopup(`<div class="zone-popup"><strong>${escapeLocalHtml(location.name)}</strong>${scoreText}<br><span>${location.lat.toFixed(3)}, ${location.lng.toFixed(3)}</span></div>`).openPopup();
    } catch (error) {
      showMapError(error.message);
    }
  }

  async function addIndiaBoundaries() {
    if (typeof getIndiaBoundaries !== "function" || typeof getIndiaOutline !== "function") return;
    const [boundaries, outline] = await Promise.all([getIndiaBoundaries(), getIndiaOutline()]);
    indiaStateLayer = L.geoJSON(boundaries, {
      pane: "indiaBoundaries",
      style: feature => {
        const name = String((feature.properties && (feature.properties.shapeName || feature.properties.NAME_1)) || "").toLowerCase();
        const northernTerritory = name.includes("jammu") || name.includes("ladakh");
        return {
          color: satelliteMode ? (northernTerritory ? "rgba(255, 255, 255, 0.92)" : "rgba(226, 232, 240, 0.52)") : (northernTerritory ? "#355d78" : "#7c9bac"),
          weight: northernTerritory ? 1.7 : 0.85,
          opacity: 0.92,
          fillColor: "#e5f0f3",
          fillOpacity: satelliteMode ? 0.01 : 0.12
        };
      },
      onEachFeature: (feature, layer) => {
        const name = feature.properties && (feature.properties.shapeName || feature.properties.NAME_1);
        if (name) layer.bindTooltip(escapeLocalHtml(name), { sticky: true, className: "state-tooltip" });
      }
    }).addTo(map);
    if (mapLayerControl) mapLayerControl.addOverlay(indiaStateLayer, "States & Union Territories");
    const outlineLayer = L.geoJSON(outline, {
      pane: "indiaBoundaryOutline",
      style: {
        color: satelliteMode ? "#ffffff" : "#174765",
        weight: 2.6,
        opacity: 0.98,
        fillColor: "#b9d1da",
        fillOpacity: satelliteMode ? 0.0 : 0.08
      }
    }).addTo(map);
    indiaOutlineLayer = outlineLayer;
    if (!locationWasSearched && !track) {
      map.fitBounds(outlineLayer.getBounds(), {
        paddingTopLeft: [28, 62],
        paddingBottomRight: [28, 178],
        maxZoom: 4.8
      });
    }
  }

  const INDIA_CITY_LABELS = [
    // Tier 1: National major metros & hubs visible across all-India zoom
    { name: "New Delhi", lat: 28.6139, lng: 77.2090, tier: 1 },
    { name: "Mumbai", lat: 19.0760, lng: 72.8777, tier: 1 },
    { name: "Bengaluru", lat: 12.9716, lng: 77.5946, tier: 1 },
    { name: "Chennai", lat: 13.0827, lng: 80.2707, tier: 1 },
    { name: "Kolkata", lat: 22.5726, lng: 88.3639, tier: 1 },
    { name: "Hyderabad", lat: 17.3850, lng: 78.4867, tier: 1 },
    { name: "Ahmedabad", lat: 23.0225, lng: 72.5714, tier: 1 },
    { name: "Jaipur", lat: 26.9124, lng: 75.7873, tier: 1 },
    { name: "Lucknow", lat: 26.8467, lng: 80.9462, tier: 1 },
    { name: "Patna", lat: 25.5941, lng: 85.1376, tier: 1 },
    { name: "Bhopal", lat: 23.2599, lng: 77.4126, tier: 1 },
    { name: "Bhubaneswar", lat: 20.2961, lng: 85.8245, tier: 1 },
    { name: "Guwahati", lat: 26.1445, lng: 91.7362, tier: 1 },
    { name: "Srinagar", lat: 34.0837, lng: 74.7973, tier: 1 },
    { name: "Leh", lat: 34.1526, lng: 77.5771, tier: 1 },
    { name: "Kochi", lat: 9.9312, lng: 76.2673, tier: 1 },
    { name: "Visakhapatnam", lat: 17.6868, lng: 83.2185, tier: 1 },
    // Tier 2: State capitals & major regional cities (appear on moderate zoom >= 5.25)
    { name: "Chandigarh", lat: 30.7333, lng: 76.7794, tier: 2 },
    { name: "Shimla", lat: 31.1048, lng: 77.1734, tier: 2 },
    { name: "Dehradun", lat: 30.3165, lng: 78.0322, tier: 2 },
    { name: "Amritsar", lat: 31.6340, lng: 74.8723, tier: 2 },
    { name: "Jammu", lat: 32.7266, lng: 74.8570, tier: 2 },
    { name: "Jodhpur", lat: 26.2389, lng: 73.0243, tier: 2 },
    { name: "Udaipur", lat: 24.5854, lng: 73.7125, tier: 2 },
    { name: "Surat", lat: 21.1702, lng: 72.8311, tier: 2 },
    { name: "Rajkot", lat: 22.3039, lng: 70.8022, tier: 2 },
    { name: "Pune", lat: 18.5204, lng: 73.8567, tier: 2 },
    { name: "Nagpur", lat: 21.1458, lng: 79.0882, tier: 2 },
    { name: "Raipur", lat: 21.2514, lng: 81.6296, tier: 2 },
    { name: "Ranchi", lat: 23.3441, lng: 85.3096, tier: 2 },
    { name: "Indore", lat: 22.7196, lng: 75.8577, tier: 2 },
    { name: "Varanasi", lat: 25.3176, lng: 82.9739, tier: 2 },
    { name: "Kanpur", lat: 26.4499, lng: 80.3319, tier: 2 },
    { name: "Vijayawada", lat: 16.5062, lng: 80.6480, tier: 2 },
    { name: "Coimbatore", lat: 11.0168, lng: 76.9558, tier: 2 },
    { name: "Madurai", lat: 9.9252, lng: 78.1198, tier: 2 },
    { name: "Thiruvananthapuram", lat: 8.5241, lng: 76.9366, tier: 2 },
    { name: "Panaji", lat: 15.4909, lng: 73.8278, tier: 2 },
    { name: "Itanagar", lat: 27.0844, lng: 93.6053, tier: 2 },
    { name: "Imphal", lat: 24.8170, lng: 93.9368, tier: 2 },
    { name: "Shillong", lat: 25.5788, lng: 91.8933, tier: 2 },
    { name: "Agartala", lat: 23.8315, lng: 91.2868, tier: 2 },
    { name: "Gangtok", lat: 27.3314, lng: 88.6138, tier: 2 },
    { name: "Port Blair", lat: 11.6234, lng: 92.7265, tier: 2 },
    // Tier 3: State hubs & district centers (appear when zooming into a state >= 6.4)
    { name: "Raichur", lat: 16.2160, lng: 77.3566, tier: 3 },
    { name: "Mysuru", lat: 12.2958, lng: 76.6394, tier: 3 },
    { name: "Mangaluru", lat: 12.9141, lng: 74.8560, tier: 3 },
    { name: "Hubballi", lat: 15.3647, lng: 75.1240, tier: 3 },
    { name: "Belagavi", lat: 15.8497, lng: 74.4977, tier: 3 },
    { name: "Warangal", lat: 17.9689, lng: 79.5941, tier: 3 },
    { name: "Tirupati", lat: 13.6288, lng: 79.4192, tier: 3 },
    { name: "Kurnool", lat: 15.8281, lng: 78.0373, tier: 3 },
    { name: "Nashik", lat: 19.9975, lng: 73.7898, tier: 3 },
    { name: "Aurangabad", lat: 19.8762, lng: 75.3433, tier: 3 },
    { name: "Kolhapur", lat: 16.7050, lng: 74.2433, tier: 3 },
    { name: "Vadodara", lat: 22.3072, lng: 73.1812, tier: 3 },
    { name: "Bhuj", lat: 23.2420, lng: 69.6669, tier: 3 },
    { name: "Bikaner", lat: 28.0229, lng: 73.3119, tier: 3 },
    { name: "Kota", lat: 25.2138, lng: 75.8648, tier: 3 },
    { name: "Jaisalmer", lat: 26.9157, lng: 70.9083, tier: 3 },
    { name: "Agra", lat: 27.1767, lng: 78.0081, tier: 3 },
    { name: "Prayagraj", lat: 25.4358, lng: 81.8463, tier: 3 },
    { name: "Gorakhpur", lat: 26.7606, lng: 83.3732, tier: 3 },
    { name: "Gwalior", lat: 26.2183, lng: 78.1828, tier: 3 },
    { name: "Jabalpur", lat: 23.1815, lng: 79.9864, tier: 3 },
    { name: "Gaya", lat: 24.7914, lng: 85.0002, tier: 3 },
    { name: "Muzaffarpur", lat: 26.1197, lng: 85.3910, tier: 3 },
    { name: "Siliguri", lat: 26.7271, lng: 88.3953, tier: 3 },
    { name: "Darjeeling", lat: 27.0410, lng: 88.2663, tier: 3 },
    { name: "Cuttack", lat: 20.4625, lng: 85.8830, tier: 3 },
    { name: "Rourkela", lat: 22.2604, lng: 84.8536, tier: 3 },
    { name: "Puri", lat: 19.8135, lng: 85.8312, tier: 3 },
    { name: "Dibrugarh", lat: 27.4728, lng: 94.9120, tier: 3 },
    { name: "Silchar", lat: 24.8333, lng: 92.7789, tier: 3 },
    { name: "Kargil", lat: 34.5539, lng: 76.1349, tier: 3 },
    { name: "Anantnag", lat: 33.7311, lng: 75.1487, tier: 3 },
    { name: "Dharamshala", lat: 32.2190, lng: 76.3234, tier: 3 },
    { name: "Nainital", lat: 29.3919, lng: 79.4542, tier: 3 },
    { name: "Kozhikode", lat: 11.2588, lng: 75.7804, tier: 3 },
    { name: "Tiruchirappalli", lat: 10.7905, lng: 78.7047, tier: 3 },
    { name: "Salem", lat: 11.6643, lng: 78.1460, tier: 3 },
    { name: "Puducherry", lat: 11.9416, lng: 79.8083, tier: 3 }
  ];

  function renderCityLabels() {
    if (!map || !cityLabelsLayer || typeof map.latLngToContainerPoint !== "function") return;
    cityLabelsLayer.clearLayers();
    const zoom = map.getZoom();
    const maxTier = zoom >= 6.4 ? 3 : (zoom >= 5.2 ? 2 : 1);
    const bounds = map.getBounds ? map.getBounds().pad(0.15) : null;
    const placed = [];

    for (const city of INDIA_CITY_LABELS) {
      if (city.tier > maxTier) continue;
      if (bounds && !bounds.contains([city.lat, city.lng])) continue;
      const pt = map.latLngToContainerPoint([city.lat, city.lng]);
      const minDx = zoom < 5.0 ? 74 : 84;
      const minDy = 20;
      if (placed.some(p => Math.abs(p.x - pt.x) < minDx && Math.abs(p.y - pt.y) < minDy)) continue;
      placed.push(pt);

      L.marker([city.lat, city.lng], {
        pane: "cityLabelsPane",
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "city-map-label-wrap",
          iconSize: [0, 0],
          iconAnchor: [-4, 7],
          html: `<span class="city-map-label tier-${city.tier}"><i class="city-dot"></i>${escapeLocalHtml(city.name)}</span>`
        })
      }).addTo(cityLabelsLayer);
    }
  }

  async function addSavedLocationPathway() {
    try {
      const profile = await getProfile();
      if (profile.lat == null || profile.lng == null) return;
      const lat = Number(profile.lat);
      const lng = Number(profile.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      activeLat = lat;
      activeLng = lng;
      L.marker([lat, lng], {
        icon: L.divIcon({ className: "saved-location-icon", html: '<div class="saved-location-marker"><i data-lucide="map-pin"></i></div>' })
      }).bindTooltip(
        `<strong>Saved Location</strong><br>${escapeLocalHtml(profile.location || "Saved Point")} (${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E)`,
        { sticky: true, direction: "top", className: "glass-stat-tooltip" }
      ).bindPopup(`<strong>Your saved location</strong><br>${escapeLocalHtml(profile.location || "Saved Point")}<br>${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`).addTo(map);

      const liveCyclone = Boolean(track && track.active && track.current);
      const simCyclone = Boolean(activeSim && activeSim.inputs && Number(activeSim.inputs.wind_speed_kmh) >= 60);
      if (liveCyclone || simCyclone) {
        const disaster = liveCyclone
          ? [track.current.lat, track.current.lng]
          : [activeSim.location.latitude, activeSim.location.longitude];
        L.polyline([[lat, lng], disaster], {
          className: "saved-pathway", color: "#2874e8", weight: 2, opacity: 0.78, dashArray: "9 8"
        }).bindPopup("Geographic distance to active cyclone center").addTo(map);
      }
      refreshIcons();
    } catch (_) {}
  }

  async function initializeMap() {
    if (!window.L) {
      showMapError("The map service could not load. Check your internet connection and try again.");
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const rawLayer = params.get("layer") || "Risk Zones";
    const initialLayer = rawLayer === "Rainfall" ? "Flood" : rawLayer;
    if (layerDefinitions.some(l => l.name === initialLayer)) currentLayer = initialLayer;

    const mapEl = document.getElementById("risk-map");
    map = L.map(mapEl, {
      zoomControl: false,
      preferCanvas: true,
      minZoom: 2.5,
      maxZoom: 18,
      zoomSnap: 0.25,
      maxBounds: [[-4, 52], [50, 112]],
      maxBoundsViscosity: 0.45
    }).setView([22.5, 80.5], 4.5);

    grayBaseLayer = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16,
      attribution: "Tiles &copy; Esri — Sources: Esri, HERE, Garmin, FAO, NOAA, USGS, EPA, NPS"
    });
    grayLabelsLayer = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16,
      attribution: "Labels &copy; Esri"
    });
    satelliteBaseLayer = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 18,
      attribution: "Satellite &copy; Esri, Maxar, Earthstar Geographics, GIS User Community"
    }).addTo(map);
    satelliteLabelsLayer = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 18,
      attribution: "Labels &copy; Esri"
    });
    if (mapEl) mapEl.classList.add("is-satellite-active");

    map.attributionControl.addAttribution('India boundaries &copy; <a href="https://www.geoboundaries.org/">geoBoundaries</a> / DataMeet (CC BY 2.5 IN)');
    map.attributionControl.addAttribution('Place search &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');

    map.createPane("indiaBoundaries");
    map.getPane("indiaBoundaries").style.zIndex = 390;
    map.createPane("indiaBoundaryOutline");
    map.getPane("indiaBoundaryOutline").style.zIndex = 391;
    map.createPane("cityLabelsPane");
    map.getPane("cityLabelsPane").style.zIndex = 415;
    map.getPane("cityLabelsPane").style.pointerEvents = "none";
    cityLabelsLayer = L.layerGroup().addTo(map);
    map.createPane("cyclonePane");
    map.getPane("cyclonePane").style.zIndex = 430;
    map.getPane("cyclonePane").style.pointerEvents = "none";
    map.createPane("cycloneTrackPane");
    map.getPane("cycloneTrackPane").style.zIndex = 440;

    mapLayerControl = L.control.layers({
      "Street Map (Gray)": grayBaseLayer,
      "Satellite Imagery": satelliteBaseLayer
    }, {
      "City Labels": cityLabelsLayer
    }, {
      position: "topright",
      collapsed: true
    }).addTo(map);

    if (typeof map.on === "function") {
      map.on("baselayerchange", ev => {
        const isSat = ev && ev.layer === satelliteBaseLayer;
        setSatelliteMode(isSat, true);
      });
      map.on("zoomend moveend", renderCityLabels);
    }
    L.control.zoom({ position: "topright" }).addTo(map);
    renderCityLabels();

    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }));
      ro.observe(mapEl);
    } else {
      window.setTimeout(() => map.invalidateSize(), 100);
    }

    addIndiaBoundaries().catch(() => {});
    populateLayerMenu();

    const [zoneTask, trackTask] = await Promise.allSettled([getRiskZones("Risk Zones"), getCycloneTrack()]);
    if (zoneTask.status === "fulfilled") zones = zoneTask.value.zones || [];
    else showMapError(zoneTask.reason.message);

    if (trackTask.status === "fulfilled" && trackTask.value && trackTask.value.active && trackTask.value.current) {
      track = trackTask.value;
      if (typeof cycloneBounds === "function") {
        map.fitBounds(cycloneBounds(track), { padding: [40, 40], maxZoom: 6.5 });
      }
    }

    await addSavedLocationPathway();
    const tectonicBtn = document.getElementById("toggle-tectonic-btn");
    if (tectonicBtn) {
      tectonicBtn.addEventListener("click", () => setTectonicVisible(!tectonicVisible));
    }
    const satelliteBtn = document.getElementById("toggle-satellite-btn");
    if (satelliteBtn) {
      satelliteBtn.addEventListener("click", () => setSatelliteMode(!satelliteMode));
    }
    const dockEl = document.getElementById("map-floating-dock");
    const dockToggleBtn = document.getElementById("map-dock-toggle");
    const dockScroll = dockEl ? dockEl.querySelector(".map-dock-scroll") : null;
    if (dockEl && dockToggleBtn) {
      const MIN_DOCK_VH = 28;
      const MAX_DOCK_VH = 68;
      let dockVh = MIN_DOCK_VH;
      let lastScrollTop = 0;

      function applyDockHeight(vh) {
        dockVh = Math.max(MIN_DOCK_VH, Math.min(MAX_DOCK_VH, vh));
        if (dockScroll) {
          dockScroll.style.maxHeight = `${dockVh.toFixed(1)}vh`;
        }
        dockEl.classList.toggle("is-expanded", dockVh > MIN_DOCK_VH + 2);
      }

      dockToggleBtn.addEventListener("click", () => {
        const collapsed = dockEl.classList.toggle("is-collapsed");
        if (collapsed) applyDockHeight(MIN_DOCK_VH);
        dockToggleBtn.setAttribute("aria-expanded", String(!collapsed));
        dockToggleBtn.innerHTML = collapsed
          ? '<i data-lucide="chevron-up"></i> <span>Show Telemetry</span>'
          : '<i data-lucide="chevron-down"></i> <span>Minimize</span>';
        refreshIcons();
      });

      if (dockScroll) {
        dockEl.addEventListener("wheel", ev => {
          if (dockEl.classList.contains("is-collapsed")) return;
          ev.stopPropagation();
          if (ev.deltaY > 0) {
            applyDockHeight(dockVh + Math.max(4, Math.min(12, ev.deltaY * 0.08)));
          } else if (ev.deltaY < 0) {
            if (dockScroll.scrollTop <= 48 || ev.deltaY <= -28) {
              applyDockHeight(dockVh - Math.max(4, Math.min(12, Math.abs(ev.deltaY) * 0.08)));
            }
          }
        }, { passive: true });

        dockScroll.addEventListener("scroll", () => {
          if (dockEl.classList.contains("is-collapsed")) return;
          const st = dockScroll.scrollTop;
          if (st > lastScrollTop && st > 8) {
            applyDockHeight(Math.max(dockVh, Math.min(MAX_DOCK_VH, MIN_DOCK_VH + st * 0.14)));
          } else if (st < lastScrollTop && st <= 24) {
            applyDockHeight(MIN_DOCK_VH + (st / 24) * 6);
          }
          lastScrollTop = st;
        }, { passive: true });
      }
    }
    const headerEl = document.querySelector(".topbar") || document.getElementById("app-header");
    function syncMapToolbarOffsets() {
      if (!document.documentElement) return;
      const rect = headerEl ? headerEl.getBoundingClientRect() : null;
      const topOffset = rect && rect.bottom > 0 ? Math.round(rect.bottom + 10) : 76;
      document.documentElement.style.setProperty("--map-controls-top", `${topOffset}px`);
    }
    syncMapToolbarOffsets();
    if ("ResizeObserver" in window && headerEl) {
      new ResizeObserver(() => syncMapToolbarOffsets()).observe(headerEl);
    }
    window.addEventListener("resize", syncMapToolbarOffsets);

    window.setTimeout(() => { map.invalidateSize({ animate: false }); syncMapToolbarOffsets(); }, 60);
    setSatelliteMode(true, true);
    if (typeof map.on === "function") {
      map.on("click", async e => {
        if (!e || !e.latlng) return;
        const cLat = Number(e.latlng.lat);
        const cLng = Number(e.latlng.lng);
        if (!Number.isFinite(cLat) || !Number.isFinite(cLng)) return;
        activeLat = cLat;
        activeLng = cLng;
        updateLiveData(currentLayer);
        if (!clickMarker) {
          clickMarker = L.marker([cLat, cLng]).addTo(map);
        } else {
          clickMarker.setLatLng([cLat, cLng]);
        }
        let clickedPlace = `${cLat.toFixed(2)}°N, ${cLng.toFixed(2)}°E`;
        if (typeof reverseGeocodeLocation === "function") {
          try {
            const rev = await reverseGeocodeLocation(cLat, cLng);
            if (rev && rev.name) clickedPlace = rev.name;
          } catch (_) {}
        }
        let scoreLine = "";
        let s = null;
        try {
          s = await getSafetyScore(cLat, cLng);
        } catch (_) {}
        const simEval = activeSim ? computeSpatialSimulatedScore(cLat, cLng, s, clickedPlace) : null;
        if (simEval) {
          const chip = scoreInfoChipHtml(buildSafetyFormulaPayload(simEval, clickedPlace));
          scoreLine = `<br><span>Simulated SafetyScore: <b>${escapeLocalHtml(simEval.score)}/100</b> (${escapeLocalHtml(simEval.level)}) ${chip}</span><br><span>~${simEval.distKm} km from simulated disaster track</span>`;
        } else if (s) {
          const chip = scoreInfoChipHtml(buildSafetyFormulaPayload(s, clickedPlace));
          scoreLine = `<br><span>Live SafetyScore: <b>${escapeLocalHtml(s.score)}/100</b> (${escapeLocalHtml(s.level)}) ${chip}</span>`;
        }
        if (TECTONIC_ALLOWED_LAYERS.has(currentLayer)) {
          setTectonicVisible(true);
          const bis = inferBisZoneClient(cLat, cLng);
          const nearFault = nearestTectonicFault(cLat, cLng);
          clickMarker.bindPopup(
            `<div class="zone-popup"><strong>${escapeLocalHtml(clickedPlace)} · Seismic &amp; Tectonic (${cLat.toFixed(2)}°N, ${cLng.toFixed(2)}°E)</strong>` +
            `<span>BIS Seismic: <b>${escapeLocalHtml(bis.label)}</b></span><br>` +
            `<span>Nearest Plate Fault: ${escapeLocalHtml(nearFault.name)} (~${nearFault.distKm} km)</span>${scoreLine}</div>`
          ).openPopup();
        } else {
          clickMarker.bindPopup(
            `<div class="zone-popup"><strong>${escapeLocalHtml(clickedPlace)} (${cLat.toFixed(2)}°N, ${cLng.toFixed(2)}°E)</strong>` +
            `<span>Active Layer: ${escapeLocalHtml(currentLayer)}</span>${scoreLine}</div>`
          ).openPopup();
        }
      });
    }
    await updateActiveLayer(currentLayer);

    const resetBtn = document.getElementById("map-reset-realtime-btn");
    if (activeSim && resetBtn) {
      resetBtn.style.display = "inline-flex";
      document.querySelectorAll(".simulated-badge").forEach(badge => {
        badge.innerHTML = '<span style="background:#7c3aed;"></span> Simulated Mode';
      });
      resetBtn.addEventListener("click", () => {
        if (typeof clearActiveSimulation === "function") clearActiveSimulation();
        window.location.href = "index.html";
      });
    }

    window.addEventListener("darshak:search", event => searchLocation(event.detail.query));
    window.addEventListener("aegis:search", event => searchLocation(event.detail.query));

    const requestedLocation = params.get("location");
    if (requestedLocation) {
      const search = document.getElementById("location-search");
      if (search) search.value = requestedLocation;
      searchLocation(requestedLocation);
    }

    const mapEvalForm = document.getElementById("map-eval-form");
    if (mapEvalForm) {
      mapEvalForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const input = document.getElementById("map-eval-input").value.trim();
        if (!input) return;
        await searchLocation(input);
      });
    }
    refreshIcons();
  }

  initializeMap();
})();
