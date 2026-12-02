(() => {
  const layerDefinitions = [
    { name: "Risk Zones", icon: "shield-alert" },
    { name: "Cyclone", icon: "tornado" },
    { name: "Rainfall", icon: "cloud-rain" },
    { name: "Flood", icon: "waves" },
    { name: "Wind", icon: "wind" },
    { name: "Pressure", icon: "gauge" }
  ];
  const severityColors = { Low: "#42b77b", Moderate: "#e7c63f", High: "#f18a35", Critical: "#df4b4d" };
  const nonMetricKeys = ["lastUpdated", "timeline", "note"];
  let map;
  let activeOverlay;
  let currentLayer = "Risk Zones";
  let activeLat = 16.216;
  let activeLng = 77.356;
  let zones = [];
  let track = null;
  let activeSim = typeof getActiveSimulation === "function" ? getActiveSimulation() : null;
  let searchMarker;
  let indiaStateLayer;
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

  function createHeatLayer(weights) {
    if (!L.heatLayer) return null;
    return L.heatLayer(weights, {
      radius: 40, blur: 30, maxZoom: 8, minOpacity: 0.32,
      gradient: { 0.2: "#44b779", 0.45: "#e8c841", 0.68: "#f18b37", 1: "#df4849" }
    });
  }

  function addZonePopups(group) {
    zones.forEach(zone => {
      const color = severityColors[zone.level] || severityColors.Moderate;
      L.circleMarker([zone.lat, zone.lng], {
        radius: zone.level === "Critical" ? 9 : 7,
        color: "#fff", weight: 2, fillColor: color, fillOpacity: 0.93
      }).bindPopup(`<div class="zone-popup"><strong>${escapeLocalHtml(zone.name)}</strong><span>SafetyScore: ${escapeLocalHtml(zone.score)} / 100</span><br><span>Risk level: ${escapeLocalHtml(zone.level)}</span></div>`).addTo(group);
    });
  }

  function addCyclone(group, detailed) {
    const simHasCyclone = Boolean(activeSim && activeSim.inputs && Number(activeSim.inputs.wind_speed_kmh) >= 60);
    const liveHasCyclone = Boolean(track && track.active && track.current);
    if (!simHasCyclone && !liveHasCyclone) return;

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
        latRadius: 4.7,
        lngRadius: 4.9,
        pane: "cyclonePane",
        particleCount: detailed ? 74 : 54,
        speed: detailed ? 1.08 : 0.95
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
      }).bindPopup(`<div class="zone-popup"><strong>Simulated Cyclone (${escapeLocalHtml(activeSim.location.name)})</strong><span>${escapeLocalHtml(activeSim.inputs.wind_speed_kmh)} km/h · ${escapeLocalHtml(activeSim.inputs.pressure_hpa)} hPa</span></div>`).addTo(group);
    }
  }

  function addRainfall(group) {
    // Only plot live rain clouds on zones actually experiencing precipitation
    zones.forEach((zone, index) => {
      const lw = zone.live_weather || {};
      const rain24 = Number(lw.daily_rain_mm || 0);
      const rainNow = Number(lw.raw_rain_mm || 0);
      const cond = String(lw.condition || "");
      const isRaining = rain24 >= 0.5 || rainNow >= 0.1 || /rain|drizzle|shower|thunderstorm/i.test(cond);
      if (!isRaining) return;

      const heavy = rain24 >= 35 || rainNow >= 5;
      const icon = L.divIcon({
        className: "weather-effect-icon",
        html: `<div class="rain-effect ${heavy ? "heavy-rain" : ""}"><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple-dot"></span><div class="rain-cloud"><span class="cloud-core"></span><span class="rain-drops"><i></i><i></i><i></i><i></i><i></i></span></div></div>`
      });
      L.marker([zone.lat, zone.lng], { icon, interactive: false }).addTo(group);
    });

    if (activeSim && activeSim.inputs && Number(activeSim.inputs.rainfall_24h_mm) >= 5) {
      const heavy = Number(activeSim.inputs.rainfall_24h_mm) >= 50;
      const icon = L.divIcon({
        className: "weather-effect-icon",
        html: `<div class="rain-effect ${heavy ? "heavy-rain" : ""}"><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple"></span><span class="radar-ripple-dot"></span><div class="rain-cloud"><span class="cloud-core"></span><span class="rain-drops"><i></i><i></i><i></i><i></i><i></i></span></div></div>`
      });
      L.marker([activeSim.location.latitude, activeSim.location.longitude], { icon, interactive: false }).addTo(group);
    }
  }

  function addWind(group) {
    // Draw live Open-Meteo wind direction vectors for monitored zones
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
    // Plot live surface pressure pills at real monitored Open-Meteo stations
    zones.forEach(zone => {
      const lw = zone.live_weather || {};
      const pVal = Number(lw.raw_pressure_hpa || 1012);
      const isLow = pVal < 1002;
      L.marker([zone.lat, zone.lng], {
        icon: L.divIcon({
          className: "isobar-label-wrap",
          iconSize: [78, 22],
          iconAnchor: [39, 11],
          html: `<span class="isobar-label ${isLow ? "is-low" : ""}">${escapeLocalHtml(lw.pressure || `${pVal} hPa`)}</span>`
        })
      }).bindPopup(`<div class="zone-popup"><strong>${escapeLocalHtml(zone.name)}</strong><span>Surface Pressure: ${escapeLocalHtml(lw.pressure || `${pVal} hPa`)}</span></div>`).addTo(group);
    });

    if (activeSim && activeSim.inputs) {
      const simP = Number(activeSim.inputs.pressure_hpa || 1000);
      L.circle([activeSim.location.latitude, activeSim.location.longitude], {
        radius: 110000, color: "#7b4ec4", fillColor: "#9c74da", fillOpacity: 0.14, weight: 2
      }).addTo(group).bindPopup(`<strong>Simulated Low Pressure</strong><br>${simP} hPa`);
    }
  }

  function addFloodRegion(group) {
    if (track && track.active && track.surge && typeof addSurgeZone === "function") {
      addSurgeZone(group, track);
    }
    // Only render flood watch circles where live 24h rain >= 35mm or flood risk is High/Critical
    zones.forEach(zone => {
      const lw = zone.live_weather || {};
      const rain24 = Number(lw.daily_rain_mm || 0);
      const isFloodRisk = rain24 >= 35 || (zone.dominant_hazard === "flood" && zone.score < 50);
      if (!isFloodRisk) return;
      L.circle([zone.lat, zone.lng], {
        radius: 95000,
        className: "flood-watch-poly",
        color: "#2777da", fillColor: "#4b9ce7", weight: 2, fillOpacity: 0.34
      }).addTo(group).bindPopup(`<div class="zone-popup"><strong>Flood Watch: ${escapeLocalHtml(zone.name)}</strong><span>24h Rainfall: ${rain24.toFixed(1)} mm</span><br><span>SafetyScore: ${zone.score}/100</span></div>`);
    });

    if (activeSim && activeSim.inputs && (Number(activeSim.inputs.rainfall_24h_mm) >= 100 || Number(activeSim.inputs.river_gauge_above_danger_m) >= 1.0)) {
      L.circle([activeSim.location.latitude, activeSim.location.longitude], {
        radius: 115000,
        className: "flood-watch-poly",
        color: "#2777da", fillColor: "#4b9ce7", weight: 2, fillOpacity: 0.38
      }).addTo(group).bindPopup(`<strong>Simulated Flood Zone (${escapeLocalHtml(activeSim.location.name)})</strong><br>Rain: ${escapeLocalHtml(activeSim.inputs.rainfall_24h_mm)} mm | Gauge: ${escapeLocalHtml(activeSim.inputs.river_gauge_above_danger_m)} m`);
    }
  }

  function buildLayer(name) {
    if (layerCache[name]) return layerCache[name];
    const group = L.layerGroup();
    const weights = zones.map(zone => {
      const weight = name === "Rainfall" ? Math.min(1, zone.weight * 1.15) : zone.weight;
      return [zone.lat, zone.lng, weight];
    });

    if (name === "Flood") {
      addFloodRegion(group);
    } else if (name === "Cyclone") {
      const heat = createHeatLayer(weights);
      if (heat) heat.addTo(group);
      addCyclone(group, true);
    } else if (name === "Rainfall") {
      const heat = createHeatLayer(weights);
      if (heat) heat.addTo(group);
      addRainfall(group);
    } else if (name === "Wind") {
      const heat = createHeatLayer(weights);
      if (heat) heat.addTo(group);
      addWind(group);
    } else if (name === "Pressure") {
      const heat = createHeatLayer(weights);
      if (heat) heat.addTo(group);
      addPressure(group);
    } else {
      const heat = createHeatLayer(weights);
      if (heat) heat.addTo(group);
    }
    if (name === "Risk Zones" || name === "Rainfall") addZonePopups(group);
    if (name === "Risk Zones") addCyclone(group, false);
    layerCache[name] = group;
    return group;
  }

  function updateActiveLayer(name) {
    currentLayer = name;
    document.querySelectorAll(".layer-nav-item").forEach(button => {
      const active = button.dataset.layer === name;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll(".layers-menu button").forEach(button => {
      button.classList.toggle("is-active", button.dataset.layer === name);
    });
    const labelEl = document.getElementById("map-layer-label");
    const layerDef = layerDefinitions.find(layer => layer.name === name);
    labelEl.innerHTML = `<i data-lucide="${layerDef ? layerDef.icon : "map"}"></i><span>${escapeLocalHtml(name)}</span>`;
    labelEl.classList.remove("is-popping");
    void labelEl.offsetWidth;
    labelEl.classList.add("is-popping");
    document.getElementById("live-layer-name").textContent = name;
    refreshIcons();
    if (activeOverlay) map.removeLayer(activeOverlay);
    activeOverlay = buildLayer(name).addTo(map);
    updateLiveData(name);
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
      motion: "navigation", pattern: "cloud-lightning", landfall: "flag"
    };
    const labels = {
      windSpeed: "Wind Speed", pressure: "Pressure", location: "Location", rainfall: "Rainfall",
      intensity: "Intensity", affectedArea: "Affected Area", alertLevel: "Alert Level",
      gusts: "Wind Gusts", direction: "Direction", trend: "Pressure Trend", status: "Status",
      motion: "Motion", pattern: "Pattern", landfall: "Landfall"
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
    menu.innerHTML = layerDefinitions.map(layer => `<button type="button" data-layer="${escapeLocalHtml(layer.name)}" class="${layer.name === currentLayer ? "is-active" : ""}"><i data-lucide="${layer.icon}"></i>${escapeLocalHtml(layer.name)}</button>`).join("");

    function setMenuOpen(open) {
      menu.hidden = false;
      menu.classList.toggle("is-open", open);
      menu.setAttribute("aria-hidden", String(!open));
      toggle.setAttribute("aria-expanded", String(open));
    }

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
        location = {
          name: `Coordinates (${parseFloat(coordMatch[1]).toFixed(2)}, ${parseFloat(coordMatch[2]).toFixed(2)})`,
          lat: parseFloat(coordMatch[1]),
          lng: parseFloat(coordMatch[2])
        };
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
      try {
        const score = await getSafetyScore(location.lat, location.lng);
        if (score) {
          scoreText = `<br><span>SafetyScore: ${escapeLocalHtml(score.score)}/100 (${escapeLocalHtml(score.level)} risk)</span>`;
        }
      } catch (_) {}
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
          color: northernTerritory ? "#355d78" : "#7c9bac",
          weight: northernTerritory ? 1.7 : 0.8,
          opacity: 0.92,
          fillColor: "#e5f0f3",
          fillOpacity: 0.12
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
      style: { color: "#174765", weight: 2.8, opacity: 0.98, fillColor: "#b9d1da", fillOpacity: 0.08 }
    }).addTo(map);
    if (!locationWasSearched && !track) map.fitBounds(outlineLayer.getBounds(), { padding: [20, 20], maxZoom: 5 });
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
      }).bindPopup(`<strong>Your saved location</strong><br>${escapeLocalHtml(profile.location || "Saved Point")}<br>${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`).addTo(map);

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
    const mapEl = document.getElementById("risk-map");
    map = L.map(mapEl, {
      zoomControl: false,
      preferCanvas: true,
      minZoom: 3,
      zoomSnap: 0.25,
      maxBounds: [[6, 67], [38, 99]],
      maxBoundsViscosity: 1
    }).setView([18.5, 82.3], 4.5);

    const grayBase = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16,
      attribution: "Tiles &copy; Esri — Sources: Esri, HERE, Garmin, FAO, NOAA, USGS, EPA, NPS"
    }).addTo(map);
    const grayLabels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16,
      attribution: "Labels &copy; Esri"
    }).addTo(map);

    map.attributionControl.addAttribution('India boundaries &copy; <a href="https://www.geoboundaries.org/">geoBoundaries</a> / DataMeet (CC BY 2.5 IN)');
    map.attributionControl.addAttribution('Place search &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');

    map.createPane("indiaBoundaries");
    map.getPane("indiaBoundaries").style.zIndex = 390;
    map.createPane("indiaBoundaryOutline");
    map.getPane("indiaBoundaryOutline").style.zIndex = 391;
    map.createPane("cyclonePane");
    map.getPane("cyclonePane").style.zIndex = 430;
    map.getPane("cyclonePane").style.pointerEvents = "none";
    map.createPane("cycloneTrackPane");
    map.getPane("cycloneTrackPane").style.zIndex = 440;

    mapLayerControl = L.control.layers({ "Esri Gray Canvas": grayBase }, {
      "Place labels": grayLabels
    }, {
      position: "topright",
      collapsed: true
    }).addTo(map);
    L.control.zoom({ position: "topright" }).addTo(map);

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
    updateActiveLayer("Risk Zones");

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

    const requestedLocation = new URLSearchParams(window.location.search).get("location");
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
