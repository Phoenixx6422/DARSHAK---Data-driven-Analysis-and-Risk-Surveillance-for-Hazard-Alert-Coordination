function showToast(message, isError) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.toggle("is-error", Boolean(isError));
  toast.classList.add("is-visible");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
}

function escapeLocalHtml(value) {
  if (typeof escapeHtml === "function") return escapeHtml(value);
  return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

function riskBadgeClass(level) {
  if (typeof riskClass === "function") return riskClass(level);
  return `risk-${String(level || "").toLowerCase()}`;
}

function scoreWidth(score) {
  if (typeof scoreBarWidth === "function") return scoreBarWidth(score);
  return `${Math.max(0, Math.min(100, Number(score) || 0))}%`;
}

function refreshIcons() {
  if (window.darshakRefreshIcons) window.darshakRefreshIcons();
  else if (window.lucide) window.lucide.createIcons();
}

function animateNumber(element, target, suffix = "", duration = 620) {
  if (!element || !Number.isFinite(target)) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    element.textContent = `${target}${suffix}`;
    return;
  }
  const start = performance.now();
  const from = 0;
  function step(now) {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = `${Math.round(from + (target - from) * eased)}${suffix}`;
    if (progress < 1) window.requestAnimationFrame(step);
  }
  window.requestAnimationFrame(step);
}

function renderNewsItem(item, index) {
  const image = escapeLocalHtml(item.image);
  const headline = escapeLocalHtml(item.headline);
  const direct = (item && (item.url || item.link)) ? String(item.url || item.link).trim() : "";
  const href = /^https?:\/\//i.test(direct)
    ? direct
    : `https://news.google.com/search?q=${encodeURIComponent(item && item.headline ? item.headline : "India weather warning")}&hl=en-IN&gl=IN`;
  return `<a class="news-item news-item-link animate-in" style="--stagger:${index}" href="${escapeLocalHtml(href)}" target="_blank" rel="noopener noreferrer">
    <div class="news-thumb-wrap"><img class="news-thumb" src="${image}" alt="" loading="lazy" onerror="this.src='https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=360&q=70'"></div>
    <div class="news-item-content"><h3>${headline} <span class="news-open-badge" aria-hidden="true">↗</span></h3>
      <div class="news-meta"><span class="news-type">${escapeLocalHtml(item.type)}</span><span class="meta-dot"></span><span class="news-source">${escapeLocalHtml(item.source)}</span><span class="meta-dot"></span><span>${escapeLocalHtml(item.time)}</span></div>
    </div>
  </a>`;
}

function mountHeroCyclone() {
  // Live cyclone animation removed from homepage to prevent UI lag; active on map simulation/view.
}

let miniMapApi = null;
let currentHomeScoreContext = {
  mode: "live",
  location: "Your Area",
  score: 72,
  level: "Moderate",
  rainfallMm: 0,
  windKmh: 12,
  pressureHpa: 1012,
  condition: "Clear"
};

async function initializeHome() {
  const content = document.querySelector(".home-content");
  content.setAttribute("aria-busy", "true");
  setupHomeFeedback();

  const homeInfoBtn = document.getElementById("home-safety-info-btn");
  if (homeInfoBtn && !homeInfoBtn.dataset.boundSafetyInfo) {
    homeInfoBtn.dataset.boundSafetyInfo = "1";
    homeInfoBtn.addEventListener("click", () => {
      if (typeof window.darshakShowSafetyFormula === "function") {
        window.darshakShowSafetyFormula(currentHomeScoreContext);
      }
    });
  }
  const simInfoBtn = document.getElementById("sim-safety-info-btn");
  if (simInfoBtn && !simInfoBtn.dataset.boundSafetyInfo) {
    simInfoBtn.dataset.boundSafetyInfo = "1";
    simInfoBtn.addEventListener("click", () => {
      const simObj = lastSimulationResult || (typeof getActiveSimulation === "function" ? getActiveSimulation() : null);
      if (!simObj || typeof window.darshakShowSafetyFormula !== "function") return;
      window.darshakShowSafetyFormula({
        mode: "simulation",
        location: (simObj.location && simObj.location.name) || "Simulated Area",
        score: simObj.safety_score,
        level: simObj.risk_level,
        hazardScores: simObj.hazard_scores || {}
      });
    });
  }

  const savedLoc = typeof getSavedLocation === "function" ? getSavedLocation() : null;
  const initialLat = savedLoc ? savedLoc.lat : 21.2;
  const initialLng = savedLoc ? savedLoc.lng : 78.1;

  miniMapApi = initializeMiniMap(savedLoc);
  initializeHeroMapIntro(miniMapApi, savedLoc);

  const [alertRes, profileRes, newsRes, scoreRes, weatherRes] = await Promise.allSettled([
    getActiveAlert(),
    getProfile(),
    getNews(),
    getSafetyScore(initialLat, initialLng),
    getWeather(initialLat, initialLng)
  ]);

  const profile = profileRes.status === "fulfilled" ? profileRes.value : null;
  if (profile && profile.name) {
    document.getElementById("greeting-name").textContent = profile.name.split(/\s+/)[0];
  } else {
    const session = typeof getSession === "function" ? getSession() : null;
    if (session && session.name && session.name !== "Guest") {
      document.getElementById("greeting-name").textContent = session.name.split(/\s+/)[0];
    }
  }
  if (profileRes.status === "rejected") showToast(profileRes.reason.message, true);

  const profileLat = Number.isFinite(profile && profile.lat) ? profile.lat : initialLat;
  const profileLng = Number.isFinite(profile && profile.lng) ? profile.lng : initialLng;
  const locationChanged = profileLat !== initialLat || profileLng !== initialLng;

  let finalScoreRes = scoreRes;
  let finalWeatherRes = weatherRes;
  if (locationChanged) {
    [finalScoreRes, finalWeatherRes] = await Promise.allSettled([
      getSafetyScore(profileLat, profileLng),
      getWeather(profileLat, profileLng)
    ]);
  }
  let resolvedHomeLabel = (profile && profile.location) || (savedLoc && savedLoc.name) || (finalScoreRes.status === "fulfilled" && finalScoreRes.value && finalScoreRes.value.name) || "";
  const looksLikeCoords = !resolvedHomeLabel || /^(Coordinates|Area|Selected Coordinates|Your GPS Position|India \()/i.test(resolvedHomeLabel) || /^[-+]?\d/.test(resolvedHomeLabel.trim());
  if (looksLikeCoords && typeof reverseGeocodeLocation === "function") {
    reverseGeocodeLocation(profileLat, profileLng).then(rev => {
      if (rev && rev.name) {
        setHomeCurrentLocationLabel(rev.name);
        if (miniMapApi) miniMapApi.setUserLocation({ location: rev.name, name: rev.name, lat: profileLat, lng: profileLng });
      }
    }).catch(() => {});
  } else {
    setHomeCurrentLocationLabel(resolvedHomeLabel);
  }
  if (miniMapApi && profile && profile.lat != null && profile.lng != null) {
    miniMapApi.setUserLocation({ ...profile, location: resolvedHomeLabel || profile.location });
  }
  if (navigator.geolocation && navigator.permissions && typeof navigator.permissions.query === "function") {
    navigator.permissions.query({ name: "geolocation" }).then(perm => {
      if (perm && perm.state === "granted") {
        navigator.geolocation.getCurrentPosition(async pos => {
          const gLat = pos.coords.latitude;
          const gLng = pos.coords.longitude;
          const gName = await resolveHumanLocationName(gLat, gLng, "");
          const inputEl = document.getElementById("custom-location-input");
          if (inputEl && !inputEl.value.trim()) inputEl.value = gName;
          updateHomeLocation(gLat, gLng, gName);
        }, () => {}, { timeout: 6000 });
      }
    }).catch(() => {});
  }

  if (alertRes.status === "fulfilled") {
    const alert = alertRes.value;
    const hero = document.getElementById("alert-section");
    if (!alert) {
      hero.classList.add("no-alert");
      document.getElementById("alert-kicker").textContent = "ALL CLEAR";
      document.getElementById("alert-title").textContent = "No active alerts";
      document.getElementById("alert-description").textContent = "There are no high or critical alerts for your area right now. Check back for updates.";
      const dotsEl = hero.querySelector(".carousel-dots");
      if (dotsEl) dotsEl.hidden = true;
      const heroMapBtn = document.getElementById("hero-view-map-btn");
      if (heroMapBtn) heroMapBtn.href = "map.html";
    } else {
      document.getElementById("alert-kicker").textContent = `${String(alert.level || "ACTIVE").toUpperCase()} WEATHER ALERT`;
      document.getElementById("alert-title").textContent = alert.title;
      document.getElementById("alert-description").textContent = alert.description;
      const heroMapBtn = document.getElementById("hero-view-map-btn");
      if (heroMapBtn) {
        const text = `${alert.title || ""} ${alert.description || ""}`.toLowerCase();
        const targetLayer = text.includes("flood") ? "Flood"
          : (text.includes("landslide") ? "Landslide"
          : (text.includes("earthquake") ? "Earthquake"
          : (text.includes("cyclone") ? "Cyclone"
          : (text.includes("rain") ? "Flood" : ""))));
        heroMapBtn.href = targetLayer ? `map.html?layer=${encodeURIComponent(targetLayer)}` : "map.html";
      }
      mountHeroCyclone();
    }
  } else {
    showToast(alertRes.reason.message, true);
    mountHeroCyclone();
  }

  if (finalScoreRes.status === "fulfilled" && finalScoreRes.value) {
    const { score, level } = finalScoreRes.value;
    const wVal = (finalWeatherRes.status === "fulfilled" && finalWeatherRes.value) || finalScoreRes.value.live_weather || {};
    currentHomeScoreContext = {
      mode: "live",
      location: resolvedHomeLabel || finalScoreRes.value.name || "Your Area",
      score: Math.round(Number(score) || 0),
      level: level || "Moderate",
      rainfallMm: parseFloat(wVal.daily_rain_mm ?? wVal.rainfall) || 0,
      windKmh: parseFloat(wVal.raw_wind_kmh ?? wVal.windSpeed) || 12,
      pressureHpa: parseFloat(wVal.raw_pressure_hpa ?? wVal.pressure) || 1012,
      condition: wVal.condition || "Clear"
    };
    const clampedScore = Math.max(0, Math.min(100, Number(score) || 0));
    animateNumber(document.getElementById("safety-score"), clampedScore);
    const risk = document.getElementById("safety-risk");
    risk.textContent = `${level} risk`;
    risk.className = `risk-badge ${riskBadgeClass(level)}`;
    const fill = document.getElementById("score-fill");
    fill.style.width = "0%";
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        fill.style.width = `${clampedScore}%`;
      });
    });
  } else if (finalScoreRes.status === "rejected") {
    showToast(finalScoreRes.reason.message, true);
  }

  if (finalWeatherRes.status === "fulfilled" && finalWeatherRes.value) {
    const weather = finalWeatherRes.value;
    const tempNum = Number(weather.temperature);
    if (Number.isFinite(tempNum)) {
      animateNumber(document.getElementById("weather-temp"), tempNum, "°C", 520);
    } else {
      document.getElementById("weather-temp").textContent = weather.label || `${weather.temperature}°C`;
    }
    document.getElementById("weather-condition").innerHTML = `${escapeLocalHtml(weather.condition)} <span>(${escapeLocalHtml(weather.horizon)})</span>`;
    document.getElementById("weather-rain").textContent = weather.rainfall;
    document.getElementById("weather-wind").textContent = weather.windSpeed;
    document.getElementById("weather-pressure").textContent = weather.pressure;
  } else if (finalWeatherRes.status === "rejected") {
    showToast(finalWeatherRes.reason.message, true);
  }

  if (newsRes.status === "fulfilled") {
    document.getElementById("recent-news-list").innerHTML = newsRes.value.slice(0, 3).map((item, idx) => renderNewsItem(item, idx)).join("");
  } else {
    document.getElementById("recent-news-list").innerHTML = `<p class="empty-state">News updates couldn't be loaded. Please try again later.</p>`;
  }

  setupLocationEvaluator();
  setupSimulationWizard();
  initializeGovtFeed();

  const existingSim = typeof getActiveSimulation === "function" ? getActiveSimulation() : null;
  if (existingSim) {
    applySimulationToDashboard(existingSim);
  }

  content.setAttribute("aria-busy", "false");
  refreshIcons();
}

function setHomeCurrentLocationLabel(name) {
  const el = document.getElementById("home-current-location");
  if (el && name) el.textContent = name;
}

async function resolveHumanLocationName(lat, lng, candidate) {
  const raw = String(candidate || "").trim();
  const isCoordLike = !raw || /^(Coordinates|Area|Selected Coordinates|Your GPS Position|India \()/i.test(raw) || /^[-+]?\d/.test(raw);
  if (!isCoordLike) return raw;
  if (typeof reverseGeocodeLocation === "function") {
    try {
      const rev = await reverseGeocodeLocation(lat, lng);
      if (rev && rev.name) return rev.name;
    } catch (_) {}
  }
  return raw || `${Number(lat).toFixed(2)}°N, ${Number(lng).toFixed(2)}°E`;
}

async function updateHomeLocation(latitude, longitude, labelName) {
  const resolvedName = await resolveHumanLocationName(latitude, longitude, labelName);
  setHomeCurrentLocationLabel(resolvedName);
  const statusEl = document.getElementById("location-eval-status");
  if (statusEl) {
    statusEl.style.display = "block";
    statusEl.textContent = `Evaluating live multi-hazard risk for ${resolvedName} (${latitude.toFixed(2)}°N, ${longitude.toFixed(2)}°E)...`;
  }

  try {
    const [scoreRes, weatherRes] = await Promise.all([
      getSafetyScore(latitude, longitude),
      getWeather(latitude, longitude)
    ]);

    if (scoreRes) {
      const { score, level } = scoreRes;
      const wObj = weatherRes || scoreRes.live_weather || {};
      currentHomeScoreContext = {
        mode: "live",
        location: resolvedName,
        score: Math.round(Number(score) || 0),
        level: level || "Moderate",
        rainfallMm: parseFloat(wObj.daily_rain_mm ?? wObj.rainfall) || 0,
        windKmh: parseFloat(wObj.raw_wind_kmh ?? wObj.windSpeed) || 12,
        pressureHpa: parseFloat(wObj.raw_pressure_hpa ?? wObj.pressure) || 1012,
        condition: wObj.condition || "Clear"
      };
      document.getElementById("safety-score").textContent = Math.round(score);
      const risk = document.getElementById("safety-risk");
      risk.textContent = `${level} risk`;
      risk.className = `risk-badge ${riskBadgeClass(level)}`;
      document.getElementById("score-fill").style.width = scoreWidth(score);
    }

    if (weatherRes) {
      document.getElementById("weather-temp").textContent = Number.isFinite(Number(weatherRes.temperature))
        ? `${weatherRes.temperature}°C`
        : (weatherRes.label || "N/A");
      document.getElementById("weather-condition").innerHTML = `${escapeLocalHtml(weatherRes.condition)} <span>(${escapeLocalHtml(weatherRes.horizon)})</span>`;
      document.getElementById("weather-rain").textContent = weatherRes.rainfall;
      document.getElementById("weather-wind").textContent = weatherRes.windSpeed;
      document.getElementById("weather-pressure").textContent = weatherRes.pressure;
    }

    if (miniMapApi) {
      miniMapApi.setUserLocation({ location: resolvedName, name: resolvedName, lat: latitude, lng: longitude });
      const targetHref = `map.html?location=${encodeURIComponent(resolvedName)}`;
      const fullLink = document.getElementById("mini-map-full-link");
      if (fullLink) fullLink.href = targetHref;
      const introFullLink = document.getElementById("intro-full-map-link");
      if (introFullLink) introFullLink.href = targetHref;
    }

    if (statusEl) {
      statusEl.textContent = `Live data active for ${resolvedName}. Risk level: ${scoreRes ? scoreRes.level : 'Updated'}.`;
    }
    showToast(`Updated conditions for ${resolvedName}!`);
  } catch (err) {
    if (statusEl) statusEl.textContent = `Error evaluating location: ${err.message}`;
    showToast(`Could not evaluate location: ${err.message}`, true);
  }
}

function setupLocationEvaluator() {
  const form = document.getElementById("custom-location-form");
  const gpsBtn = document.getElementById("use-my-gps-button");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const query = document.getElementById("custom-location-input").value.trim();
    if (!query) return;

    const coordMatch = query.match(/^([-+]?\d*\.?\d+)[,\s]+([-+]?\d*\.?\d+)$/);
    if (coordMatch) {
      const lat = parseFloat(coordMatch[1]);
      const lon = parseFloat(coordMatch[2]);
      const placeName = await resolveHumanLocationName(lat, lon, "");
      document.getElementById("custom-location-input").value = placeName;
      updateHomeLocation(lat, lon, placeName);
      return;
    }

    if (typeof searchIndianLocation === "function") {
      try {
        const found = await searchIndianLocation(query);
        if (found && Number.isFinite(found.lat) && Number.isFinite(found.lng)) {
          updateHomeLocation(found.lat, found.lng, found.name || query);
          return;
        }
      } catch (_) {}
    }

    if (typeof findKnownPlace === "function") {
      const known = findKnownPlace(query);
      if (known) {
        updateHomeLocation(known[0], known[1], query);
        return;
      }
    }

    updateHomeLocation(21.2, 78.1, query);
  });

  if (gpsBtn && navigator.geolocation) {
    gpsBtn.addEventListener("click", () => {
      gpsBtn.disabled = true;
      gpsBtn.textContent = "Detecting GPS...";
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          gpsBtn.disabled = false;
          gpsBtn.innerHTML = '<i data-lucide="crosshair"></i> Use My GPS';
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const placeName = await resolveHumanLocationName(lat, lon, "");
          document.getElementById("custom-location-input").value = placeName;
          updateHomeLocation(lat, lon, placeName);
          refreshIcons();
        },
        (err) => {
          gpsBtn.disabled = false;
          gpsBtn.innerHTML = '<i data-lucide="crosshair"></i> Use My GPS';
          showToast(`GPS unavailable: ${err.message}`, true);
          refreshIcons();
        },
        { timeout: 7000 }
      );
    });
  }
}

let lastSimulationResult = null;

function setupSimulationWizard() {
  const modal = document.getElementById("simulation-modal");
  const openBtn = document.getElementById("open-simulation-modal-btn");
  const closeBtn = document.getElementById("close-simulation-modal-btn");
  const form = document.getElementById("disaster-simulation-form");
  const applyBtn = document.getElementById("apply-sim-to-dashboard-btn");

  if (!modal) return;

  const rainRange = document.getElementById("sim-rainfall-range");
  const rainVal = document.getElementById("sim-rainfall-val");
  if (rainRange && rainVal) {
    rainRange.addEventListener("input", () => { rainVal.textContent = `${rainRange.value} mm`; });
  }

  const windRange = document.getElementById("sim-wind-range");
  const windVal = document.getElementById("sim-wind-val");
  if (windRange && windVal) {
    windRange.addEventListener("input", () => { windVal.textContent = `${windRange.value} km/h`; });
  }

  const pressRange = document.getElementById("sim-pressure-range");
  const pressVal = document.getElementById("sim-pressure-val");
  if (pressRange && pressVal) {
    pressRange.addEventListener("input", () => { pressVal.textContent = `${pressRange.value} hPa`; });
  }

  const gaugeRange = document.getElementById("sim-gauge-range");
  const gaugeVal = document.getElementById("sim-gauge-val");
  if (gaugeRange && gaugeVal) {
    gaugeRange.addEventListener("input", () => {
      const v = parseFloat(gaugeRange.value);
      gaugeVal.textContent = `${v >= 0 ? '+' : ''}${v.toFixed(1)} m`;
    });
  }

  const tempRange = document.getElementById("sim-temp-range");
  const tempVal = document.getElementById("sim-temp-val");
  if (tempRange && tempVal) {
    tempRange.addEventListener("input", () => {
      tempVal.textContent = `${tempRange.value} °C`;
    });
  }

  const resetBtn = document.getElementById("reset-realtime-btn");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (typeof clearActiveSimulation === "function") clearActiveSimulation();
      window.location.reload();
    });
  }

  if (openBtn) {
    openBtn.addEventListener("click", () => {
      modal.style.display = "block";
      refreshIcons();
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      modal.style.display = "none";
    });
  }

  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.style.display = "none";
  });

  document.querySelectorAll(".sim-preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyPresetValues(btn.dataset.preset);
    });
  });

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const runBtn = document.getElementById("sim-run-btn");
      if (runBtn) {
        runBtn.disabled = true;
        runBtn.innerHTML = '<i data-lucide="loader"></i> Calculating ML Hazards...';
        refreshIcons();
      }

      const payload = {
        scenario_name: "User Simulation",
        location_name: document.getElementById("sim-location").value.trim() || "Simulation Area",
        latitude: parseFloat(document.getElementById("sim-lat").value) || 16.216,
        longitude: parseFloat(document.getElementById("sim-lng").value) || 77.356,
        rainfall_24h_mm: parseFloat(document.getElementById("sim-rainfall-range").value) || 0,
        wind_speed_kmh: parseFloat(document.getElementById("sim-wind-range").value) || 0,
        pressure_hpa: parseFloat(document.getElementById("sim-pressure-range").value) || 1010,
        temperature_c: parseFloat((document.getElementById("sim-temp-range") || {}).value) || 30,
        river_gauge_above_danger_m: parseFloat(document.getElementById("sim-gauge-range").value) || 0,
        settlement_type: document.getElementById("sim-settlement").value,
        drainage_condition: document.getElementById("sim-drainage").value,
        distance_to_coast_km: 180.0
      };

      try {
        const result = await runDisasterSimulation(payload);
        lastSimulationResult = result;
        displaySimulationResult(result);
        showToast("Simulation evaluated successfully!");
      } catch (err) {
        showToast(`Simulation failed: ${err.message}`, true);
      } finally {
        if (runBtn) {
          runBtn.disabled = false;
          runBtn.innerHTML = '<i data-lucide="zap"></i> Run Simulation & Calculate Risk';
          refreshIcons();
        }
      }
    });
  }

  if (applyBtn) {
    applyBtn.addEventListener("click", () => {
      if (!lastSimulationResult) return;
      if (typeof setActiveSimulation === "function") setActiveSimulation(lastSimulationResult);
      applySimulationToDashboard(lastSimulationResult);
      modal.style.display = "none";
      showToast("Simulated disaster scenario active! Click 'Go Back to Real-Time Data' to restore live feeds.");
    });
  }
  const viewPathBtn = document.getElementById("sim-view-map-path-btn");
  if (viewPathBtn) {
    viewPathBtn.addEventListener("click", () => {
      if (!lastSimulationResult) return;
      if (typeof setActiveSimulation === "function") setActiveSimulation(lastSimulationResult);
      const trajHazard = (lastSimulationResult.expected_path && lastSimulationResult.expected_path.hazard) || lastSimulationResult.dominant_hazard;
      const targetLayer = trajHazard === "cyclone" ? "Cyclone" : (trajHazard === "flood" ? "Flood" : (trajHazard === "landslide" ? "Landslide" : "Risk Zones"));
      window.location.href = `map.html?layer=${encodeURIComponent(targetLayer)}`;
    });
  }
}

function applyPresetValues(presetType) {
  const presets = {
    cyclone_akvan: {
      location: "Odisha & Andhra Coast",
      lat: 17.686, lng: 83.218,
      rain: 210, wind: 130, pres: 965, temp: 27, gauge: 0.5,
      settlement: "coastal_village", drainage: "poor"
    },
    krishna_flood: {
      location: "Raichur Basin",
      lat: 16.216, lng: 77.356,
      rain: 185, wind: 45, pres: 998, temp: 26, gauge: 2.4,
      settlement: "river_basin", drainage: "average"
    },
    urban_deluge: {
      location: "Chennai / Mumbai",
      lat: 13.082, lng: 80.270,
      rain: 240, wind: 70, pres: 992, temp: 26, gauge: 1.2,
      settlement: "urban", drainage: "poor"
    },
    severe_heatwave: {
      location: "Central India / Vidarbha",
      lat: 21.145, lng: 79.088,
      rain: 0, wind: 12, pres: 1004, temp: 46, gauge: -2.0,
      settlement: "urban", drainage: "average"
    },
    himalayan_landslide: {
      location: "Uttarakhand / Chamoli",
      lat: 30.402, lng: 79.320,
      rain: 220, wind: 35, pres: 996, temp: 18, gauge: 1.6,
      settlement: "rural", drainage: "poor"
    },
    baseline_calm: {
      location: "Raichur Campus",
      lat: 16.216, lng: 77.356,
      rain: 5, wind: 15, pres: 1012, temp: 28, gauge: -2.0,
      settlement: "urban", drainage: "good"
    }
  };

  const p = presets[presetType];
  if (!p) return;

  document.getElementById("sim-location").value = p.location;
  document.getElementById("sim-lat").value = p.lat;
  document.getElementById("sim-lng").value = p.lng;

  document.getElementById("sim-rainfall-range").value = p.rain;
  document.getElementById("sim-rainfall-val").textContent = `${p.rain} mm`;

  document.getElementById("sim-wind-range").value = p.wind;
  document.getElementById("sim-wind-val").textContent = `${p.wind} km/h`;

  document.getElementById("sim-pressure-range").value = p.pres;
  document.getElementById("sim-pressure-val").textContent = `${p.pres} hPa`;

  document.getElementById("sim-gauge-range").value = p.gauge;
  document.getElementById("sim-gauge-val").textContent = `${p.gauge >= 0 ? '+' : ''}${p.gauge.toFixed(1)} m`;

  const tempEl = document.getElementById("sim-temp-range");
  if (tempEl) {
    tempEl.value = p.temp;
    document.getElementById("sim-temp-val").textContent = `${p.temp} °C`;
  }

  document.getElementById("sim-settlement").value = p.settlement;
  document.getElementById("sim-drainage").value = p.drainage;
}

function displaySimulationResult(result) {
  const container = document.getElementById("sim-result-container");
  if (!container) return;

  container.style.display = "block";
  document.getElementById("sim-result-title").textContent = `Simulation Result: ${result.location.name}`;
  const hs = result.hazard_scores || {};
  document.getElementById("sim-result-threat").textContent =
    `Dominant: ${String(result.dominant_hazard).toUpperCase()} | Cyclone: ${hs.cyclone_risk ?? 0}% · Flood: ${hs.flood_risk ?? 0}% · Heatwave: ${hs.heatwave_risk ?? 0}% · Landslide: ${hs.landslide_risk ?? 0}%`;
  document.getElementById("sim-result-score").textContent = Math.round(result.safety_score);

  const badge = document.getElementById("sim-result-badge");
  badge.textContent = `${result.risk_level} Risk`;
  badge.className = `risk-badge ${riskBadgeClass(result.risk_level)}`;

  document.getElementById("sim-result-urgency").textContent = result.evacuation_urgency;
  document.getElementById("sim-result-advisory").textContent = result.advisory;

  const trajBox = document.getElementById("sim-trajectory-box");
  const traj = result.expected_path;
  if (trajBox && traj && Array.isArray(traj.waypoints) && traj.waypoints.length) {
    trajBox.style.display = "block";
    document.getElementById("sim-traj-title").textContent = `Expected Path (${String(traj.hazard || result.dominant_hazard).toUpperCase()}): ${traj.direction || ""}`;
    document.getElementById("sim-traj-meta").textContent = `${traj.model_basis || "Engine Forecast"} · Corridor ~${traj.cone_radius_km || 50} km`;
    document.getElementById("sim-traj-summary").textContent = traj.summary || "";
    document.getElementById("sim-traj-steps").innerHTML = traj.waypoints.map(wp => `
      <div style="padding: 5px 9px; border-radius: 7px; border: 1px solid rgba(56,189,248,0.45); background: rgba(14,165,233,0.08); font-size: 0.77rem;">
        <strong style="color:${escapeLocalHtml(traj.color || "#0284c7")};">${escapeLocalHtml(wp.step)}</strong> ? ${escapeLocalHtml(wp.label)} <span style="opacity:0.85;">(${escapeLocalHtml(wp.detail)})</span>
      </div>
    `).join("");
  } else if (trajBox) {
    trajBox.style.display = "none";
  }

  const alertPill = document.getElementById("sim-alert-pill");
  const alertText = document.getElementById("sim-alert-text");
  if (result.automated_notification_triggered) {
    alertPill.style.background = "#ef4444";
    alertText.textContent = "Automated Warning Broadcast Active (Dispatched with Zero Authority Approval)";
  } else {
    alertPill.style.background = "#10b981";
    alertText.textContent = "Conditions within Safe Threshold (Warning Broadcast on Standby)";
  }

  refreshIcons();
}

function applySimulationToDashboard(result) {
  currentHomeScoreContext = {
    mode: "simulation",
    location: (result.location && result.location.name) || "Simulated Target",
    score: Math.round(result.safety_score),
    level: result.risk_level,
    hazardScores: result.hazard_scores || {}
  };
  document.getElementById("safety-score").textContent = Math.round(result.safety_score);
  const riskBadge = document.getElementById("safety-risk");
  riskBadge.textContent = `${result.risk_level} risk`;
  riskBadge.className = `risk-badge ${riskBadgeClass(result.risk_level)}`;
  document.getElementById("score-fill").style.width = scoreWidth(result.safety_score);

  const inp = result.inputs || {};
  document.getElementById("weather-condition").innerHTML = `Simulated ${escapeLocalHtml(result.dominant_hazard)} hazard <span>(${escapeLocalHtml(result.risk_level)})</span>`;
  document.getElementById("weather-rain").textContent = `${inp.rainfall_24h_mm || 0} mm / 24h`;
  document.getElementById("weather-wind").textContent = `${inp.wind_speed_kmh || 0} km/h`;
  document.getElementById("weather-pressure").textContent = `${inp.pressure_hpa || 1000} hPa`;

  const hero = document.getElementById("alert-section");
  if (result.risk_level === "High" || result.risk_level === "Critical") {
    hero.classList.remove("no-alert");
    document.getElementById("alert-kicker").textContent = `${result.risk_level.toUpperCase()} SIMULATED ALERT`;
    document.getElementById("alert-title").textContent = `Simulated Alert: ${result.dominant_hazard.toUpperCase()} at ${result.location.name}`;
    document.getElementById("alert-description").textContent = result.advisory;
    mountHeroCyclone();
  } else {
    hero.classList.add("no-alert");
    document.getElementById("alert-kicker").textContent = "ALL CLEAR (SIMULATION)";
    document.getElementById("alert-title").textContent = `Normal Conditions at ${result.location.name}`;
    document.getElementById("alert-description").textContent = result.advisory;
  }

  if (miniMapApi && result.location) {
    miniMapApi.setUserLocation({
      location: result.location.name,
      name: result.location.name,
      lat: result.location.latitude,
      lng: result.location.longitude
    });
    if (typeof miniMapApi.setSimulatedPath === "function") {
      miniMapApi.setSimulatedPath(result.expected_path);
    }
  }

  const statusEl = document.getElementById("location-eval-status");
  if (statusEl) {
    statusEl.style.display = "block";
    statusEl.textContent = `Simulation active for ${result.location.name}. SafetyScore: ${Math.round(result.safety_score)}/100 (${result.risk_level}).`;
  }

  const resetBtn = document.getElementById("reset-realtime-btn");
  if (resetBtn) {
    resetBtn.style.display = "inline-flex";
  }

  document.querySelectorAll(".simulated-badge").forEach(badge => {
    badge.innerHTML = '<span style="background:#7c3aed;"></span> Simulated Mode';
  });
}

function initializeMiniMap(initialProfile) {
  const container = document.getElementById("mini-map");
  if (!container || !window.L) {
    if (container) container.innerHTML = '<div class="empty-state">The map could not load. Check your internet connection.</div>';
    return null;
  }
  const map = L.map(container, {
    zoomControl: false,
    preferCanvas: true,
    attributionControl: true,
    scrollWheelZoom: false,
    minZoom: 3,
    zoomSnap: 0.25,
    maxBounds: [[6, 67], [38, 99]],
    maxBoundsViscosity: 1
  }).setView([22.8, 79.5], 4);

  const miniStreet = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 16,
    attribution: "Tiles &copy; Esri"
  });
  const miniStreetLabels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 16,
    attribution: "Labels &copy; Esri"
  });
  const miniSat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Satellite &copy; Esri, Maxar"
  }).addTo(map);
  const miniSatLabels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: "Labels &copy; Esri"
  });
  [
    ["New Delhi", 28.6139, 77.2090], ["Mumbai", 19.0760, 72.8777], ["Bengaluru", 12.9716, 77.5946],
    ["Chennai", 13.0827, 80.2707], ["Kolkata", 22.5726, 88.3639], ["Hyderabad", 17.3850, 78.4867],
    ["Srinagar", 34.0837, 74.7973], ["Guwahati", 26.1445, 91.7362], ["Ahmedabad", 23.0225, 72.5714]
  ].forEach(([cName, cLat, cLng]) => {
    L.marker([cLat, cLng], {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: "city-map-label-wrap",
        iconSize: [0, 0],
        iconAnchor: [-4, 7],
        html: `<span class="city-map-label tier-2"><i class="city-dot"></i>${cName}</span>`
      })
    }).addTo(map);
  });
  const miniSatBtn = document.getElementById("mini-map-satellite-btn");
  let miniSatActive = true;
  let miniBoundariesLayer = null;
  let miniOutlineLayer = null;
  container.classList.add("is-satellite-active");
  if (miniSatBtn) {
    miniSatBtn.classList.add("is-active");
    miniSatBtn.setAttribute("aria-pressed", "true");
    miniSatBtn.addEventListener("click", ev => {
      ev.stopPropagation();
      miniSatActive = !miniSatActive;
      if (miniSatActive) {
        map.removeLayer(miniStreet);
        map.removeLayer(miniStreetLabels);
        miniSat.addTo(map);
      } else {
        map.removeLayer(miniSat);
        map.removeLayer(miniSatLabels);
        miniStreet.addTo(map);
      }
      container.classList.toggle("is-satellite-active", miniSatActive);
      if (miniBoundariesLayer && typeof miniBoundariesLayer.setStyle === "function") {
        miniBoundariesLayer.setStyle({
          color: miniSatActive ? "rgba(226, 232, 240, 0.55)" : "#7c9bac",
          fillOpacity: miniSatActive ? 0.01 : 0.12
        });
      }
      if (miniOutlineLayer && typeof miniOutlineLayer.setStyle === "function") {
        miniOutlineLayer.setStyle({
          color: miniSatActive ? "#ffffff" : "#174765",
          fillOpacity: miniSatActive ? 0.0 : 0.08
        });
      }
      miniSatBtn.classList.toggle("is-active", miniSatActive);
      miniSatBtn.setAttribute("aria-pressed", String(miniSatActive));
    });
  }
  L.control.zoom({ position: "topright" }).addTo(map);
  map.createPane("indiaBoundaries");
  map.getPane("indiaBoundaries").style.zIndex = 390;
  map.createPane("indiaBoundaryOutline");
  map.getPane("indiaBoundaryOutline").style.zIndex = 391;

  let outlineBounds = null;
  function invalidateAndFit(isMini = false) {
    map.invalidateSize({ animate: false });
    if (outlineBounds) {
      map.fitBounds(outlineBounds, {
        padding: isMini ? [8, 8] : [20, 20],
        maxZoom: isMini ? 4.5 : 5.4,
        animate: false
      });
    }
  }
  function zoomOutToIndia(durationSec = 2.2) {
    map.invalidateSize({ animate: false });
    if (outlineBounds && typeof map.flyToBounds === "function") {
      map.flyToBounds(outlineBounds, {
        duration: durationSec,
        easeLinearity: 0.18,
        padding: [22, 22],
        maxZoom: 5.0
      });
    } else if (typeof map.flyTo === "function") {
      map.flyTo([22.5, 79.5], 4.6, { duration: durationSec, easeLinearity: 0.18 });
    }
  }
  window.__darshakMiniOutlineSetter = (bounds) => { outlineBounds = bounds; };
  Promise.all([getIndiaBoundaries(), getIndiaOutline()]).then(([boundaries, outline]) => {
    miniBoundariesLayer = L.geoJSON(boundaries, {
      pane: "indiaBoundaries",
      style: feature => {
        const name = String((feature.properties && (feature.properties.shapeName || feature.properties.NAME_1)) || "").toLowerCase();
        const northernTerritory = name.includes("jammu") || name.includes("ladakh");
        return {
          color: miniSatActive ? (northernTerritory ? "rgba(255, 255, 255, 0.92)" : "rgba(226, 232, 240, 0.55)") : (northernTerritory ? "#355d78" : "#7c9bac"),
          weight: northernTerritory ? 1.7 : 0.85,
          opacity: 0.92,
          fillColor: "#e5f0f3",
          fillOpacity: miniSatActive ? 0.01 : 0.12
        };
      }
    }).addTo(map);
    const outlineLayer = L.geoJSON(outline, {
      pane: "indiaBoundaryOutline",
      style: {
        color: miniSatActive ? "#ffffff" : "#174765",
        weight: 2.6,
        opacity: 0.98,
        fillColor: "#b9d1da",
        fillOpacity: miniSatActive ? 0.0 : 0.08
      }
    }).addTo(map);
    miniOutlineLayer = outlineLayer;
    if (window.__darshakMiniOutlineSetter) window.__darshakMiniOutlineSetter(outlineLayer.getBounds());
    if (window.__darshakMiniOutlineSetter) window.__darshakMiniOutlineSetter(outlineLayer.getBounds());
    if (!document.body.classList.contains("intro-map-active")) {
      map.fitBounds(outlineLayer.getBounds(), { padding: [8, 8], maxZoom: 4.5 });
    }
  }).catch(() => {});

  Promise.allSettled([getRiskZones("Risk Zones"), getCycloneTrack()]).then(([zoneTask, trackTask]) => {
    if (zoneTask.status === "fulfilled") {
      const zones = zoneTask.value.zones || [];
      if (L.heatLayer) {
        L.heatLayer(zones.map(zone => [zone.lat, zone.lng, zone.weight]), {
          radius: 32, blur: 24, maxZoom: 7, minOpacity: 0.22,
          gradient: { 0.2: "#22c55e", 0.45: "#facc15", 0.68: "#fb923c", 1: "#ef4444" }
        }).addTo(map);
      }
      zones.forEach(zone => {
        const lw = zone.live_weather || {};
        const r24 = Number(lw.daily_rain_mm || 0);
        const rNow = Number(lw.raw_rain_mm || 0);
        const cond = String(lw.condition || "");
        if (r24 >= 0.5 || rNow >= 0.1 || /rain|drizzle|shower|snow|thunderstorm/i.test(cond)) {
          L.marker([zone.lat, zone.lng], {
            interactive: false,
            icon: L.divIcon({
              className: "weather-effect-icon",
              html: `<div class="rain-effect ${r24 >= 35 ? "heavy-rain" : ""}"><span class="radar-ripple"></span><div class="rain-cloud"><span class="cloud-core"></span><span class="rain-drops"><i></i><i></i><i></i><i></i><i></i></span></div></div>`
            })
          }).addTo(map);
        }
      });
    }

    if (trackTask.status === "fulfilled" && trackTask.value && trackTask.value.active !== false && trackTask.value.current) {
      const group = L.layerGroup().addTo(map);
      if (typeof addCycloneTrack === "function" && trackTask.value.landfall) {
        addCycloneTrack(group, trackTask.value);
        addCycloneMarker(group, trackTask.value);
      }

    }
  }).catch(error => showToast(error.message, true));

  let userMarker = null;
  function setUserLocation(profile) {
    if (!profile || profile.lat == null || profile.lng == null) return;
    const lat = Number(profile.lat);
    const lng = Number(profile.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (!userMarker) {
      userMarker = L.marker([lat, lng]).addTo(map);
    } else {
      userMarker.setLatLng([lat, lng]);
    }
    userMarker.bindPopup(`<strong>Saved / Target Location</strong><br>${escapeLocalHtml(profile.location || profile.name)}`);
  }

  if (initialProfile) setUserLocation(initialProfile);

  const fullMapLink = document.getElementById("mini-map-full-link");
  function openFullMapPage(ev) {
    if (ev && (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey)) return;
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    const target = (fullMapLink && fullMapLink.getAttribute("href")) || "map.html";
    window.location.href = target;
  }
  if (fullMapLink) {
    fullMapLink.addEventListener("click", openFullMapPage);
  }
  if (typeof map.on === "function") {
    map.on("click", () => {
      if (!document.body.classList.contains("intro-map-active")) {
        openFullMapPage();
      }
    });
  }
  container.addEventListener("click", ev => {
    if (document.body.classList.contains("intro-map-active")) return;
    if (ev.target && ev.target.closest(".leaflet-control-container")) return;
    openFullMapPage(ev);
  });

  let simPathGroup = null;
  function setSimulatedPath(traj) {
    if (simPathGroup && map.hasLayer && map.hasLayer(simPathGroup)) {
      map.removeLayer(simPathGroup);
    }
    if (!traj || !Array.isArray(traj.waypoints) || traj.waypoints.length < 2 || !L.polyline) return;
    simPathGroup = L.layerGroup().addTo(map);
    const coords = traj.waypoints.map(w => [w.lat, w.lng]);
    L.polyline(coords, {
      color: traj.color || "#38bdf8",
      weight: 3,
      opacity: 0.95,
      dashArray: "7 6"
    }).addTo(simPathGroup);
    traj.waypoints.forEach(w => {
      L.circleMarker([w.lat, w.lng], {
        radius: 4.5, color: "#fff", weight: 1.5, fillColor: traj.color || "#38bdf8", fillOpacity: 0.95
      }).addTo(simPathGroup);
    });
  }

  return { setUserLocation, setSimulatedPath, invalidateAndFit, zoomOutToIndia, map };
}

function initializeHeroMapIntro(mapApi, initialLoc) {
  const stage = document.getElementById("mini-map-stage");
  const slot = document.getElementById("mini-map-slot");
  const backdrop = document.getElementById("intro-backdrop");
  const hud = document.getElementById("intro-hud");
  const skipBtn = document.getElementById("skip-intro-btn");
  if (!stage || !slot || !mapApi) return;

  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion || window.innerWidth < 520) return;

  let finished = false;
  let flyTimer = null;
  let morphTimer = null;
  let hudFadeTimer = null;
  let endTimer = null;
  let pumpTimer = null;

  function finishIntro() {
    if (finished) return;
    finished = true;
    window.clearTimeout(flyTimer);
    window.clearTimeout(morphTimer);
    window.clearTimeout(hudFadeTimer);
    window.clearTimeout(endTimer);
    window.clearInterval(pumpTimer);
    document.body.classList.remove("intro-map-active", "intro-map-morphing");
    if (backdrop) backdrop.hidden = true;
    if (hud) {
      hud.hidden = true;
      hud.style.display = "none";
      hud.style.opacity = "0";
    }
    stage.style.top = "";
    stage.style.left = "";
    stage.style.width = "";
    stage.style.height = "";
    stage.style.borderRadius = "";
    if (stage.parentElement !== slot) slot.appendChild(stage);
    const refreshMini = () => mapApi.invalidateAndFit(true);
    if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(refreshMini);
    else refreshMini();
  }

  const focusLat = initialLoc && Number.isFinite(Number(initialLoc.lat)) ? Number(initialLoc.lat) : 16.216;
  const focusLng = initialLoc && Number.isFinite(Number(initialLoc.lng)) ? Number(initialLoc.lng) : 77.3566;

  // Detach stage into document.body so no card backdrop-filter traps position: fixed
  document.body.appendChild(stage);
  const topOffset = window.innerWidth <= 760 ? 74 : 84;
  if (backdrop) backdrop.hidden = false;
  document.body.classList.add("intro-map-active");
  if (hud) {
    hud.hidden = false;
    hud.style.display = "flex";
    hud.style.opacity = "1";
    const pill = hud.querySelector(".intro-hud-pill");
    if (pill) pill.innerHTML = '<span class="pulse-dot"></span> <strong>DARSHAK</strong> Earth · Zooming out to India overview';
  }
  stage.style.top = `${topOffset}px`;
  stage.style.left = "20px";
  stage.style.width = "calc(100vw - 40px)";
  stage.style.height = `calc(100vh - ${topOffset + 20}px)`;
  stage.style.borderRadius = "22px";

  // t = 0s: start zoomed in on Indian location like Google Earth
  if (mapApi.map && typeof mapApi.map.setView === "function") {
    mapApi.map.invalidateSize({ animate: false });
    mapApi.map.setView([focusLat, focusLng], 9.2, { animate: false });
  }

  if (skipBtn) skipBtn.addEventListener("click", finishIntro, { once: true });
  window.addEventListener("pageshow", ev => {
    if (ev && ev.persisted) finishIntro();
  });

  // t = 0.25s -> 2.55s: smooth Google Earth zoom-out across India
  flyTimer = window.setTimeout(() => {
    if (!finished && typeof mapApi.zoomOutToIndia === "function") {
      mapApi.zoomOutToIndia(2.25);
    }
  }, 240);

  // t = 2.65s -> 4.95s: smoothly minimize and glide down to the Mini Map slot
  morphTimer = window.setTimeout(() => {
    if (finished) return;
    const rect = slot.getBoundingClientRect();
    document.body.classList.add("intro-map-morphing");
    stage.style.top = `${Math.max(72, rect.top)}px`;
    stage.style.left = `${rect.left}px`;
    stage.style.width = `${rect.width}px`;
    stage.style.height = `${rect.height}px`;
    stage.style.borderRadius = "11px";
    pumpTimer = window.setInterval(() => mapApi.invalidateAndFit(true), 220);
  }, 2650);

  hudFadeTimer = window.setTimeout(() => {
    if (!finished && hud) hud.style.opacity = "0";
  }, 4000);

  endTimer = window.setTimeout(finishIntro, 5050);
}

function initializeGovtFeed() {
  const container = document.getElementById("govt-feed-body");
  const tabs = document.querySelectorAll(".govt-tab-btn");
  if (!container || typeof getGovtAlerts !== "function") return;

  let activeTab = "sachet";
  let payload = null;

  function renderGovtTab() {
    if (!payload) return;
    if (activeTab === "sachet") {
      const alerts = payload.sachet_alerts || [];
      if (!alerts.length) {
        container.innerHTML = `<div class="empty-state">No active NDMA SACHET alerts returned right now. Visit <a class="text-link" href="https://sachet.ndma.gov.in/" target="_blank" rel="noopener">sachet.ndma.gov.in ↗</a></div>`;
        return;
      }
      container.innerHTML = `
        <div class="govt-source-bar">
          <span>Source: <strong>NDMA SACHET (sachet.ndma.gov.in)</strong></span>
          <a class="text-link" href="https://sachet.ndma.gov.in/" target="_blank" rel="noopener">Open Official Portal <i data-lucide="external-link"></i></a>
        </div>
        <div class="govt-alert-grid">
          ${alerts.slice(0, 6).map(item => {
            const rawColor = String(item.severity_color || "orange").toLowerCase();
            const sevClass = rawColor.includes("yellow") ? "sev-yellow"
              : (rawColor.includes("red") ? "sev-red"
              : (rawColor.includes("green") ? "sev-green" : "sev-orange"));
            return `
            <article class="govt-alert-item">
              <div class="govt-item-top">
                <span class="govt-sev-pill ${sevClass}"><i class="govt-sev-dot"></i>${escapeLocalHtml(item.severity || "ALERT")}</span>
                <span class="govt-authority">${escapeLocalHtml(item.authority || "NDMA / SDMA")}</span>
              </div>
              <h3>${escapeLocalHtml(item.disaster_type || "Advisory")}</h3>
              <p class="govt-area">${escapeLocalHtml(item.area || "India")}</p>
              <div class="govt-time">${escapeLocalHtml(item.severity_level || "")} · ${escapeLocalHtml(item.effective_from || "")}</div>
            </article>`;
          }).join("")}
        </div>`;
    } else {
      const releases = payload.pib_releases || [];
      if (!releases.length) {
        container.innerHTML = `<div class="empty-state">No PIB India releases available right now. Visit <a class="text-link" href="https://pib.gov.in/" target="_blank" rel="noopener">pib.gov.in ↗</a></div>`;
        return;
      }
      container.innerHTML = `
        <div class="govt-source-bar">
          <span>Source: <strong>Press Information Bureau (pib.gov.in)</strong></span>
          <a class="text-link" href="https://pib.gov.in/" target="_blank" rel="noopener">Open Official Portal <i data-lucide="external-link"></i></a>
        </div>
        <div class="govt-pib-list">
          ${releases.slice(0, 6).map(item => `
            <a class="govt-pib-item" href="${escapeLocalHtml(item.link || "https://pib.gov.in/")}" target="_blank" rel="noopener">
              <div>
                <strong>${escapeLocalHtml(item.title || "Official Government Press Release")}</strong>
                <span>${escapeLocalHtml(item.source || "PIB India (pib.gov.in)")}</span>
              </div>
              <i data-lucide="arrow-up-right"></i>
            </a>
          `).join("")}
        </div>`;
    }
    refreshIcons();
  }

  tabs.forEach(btn => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.govtTab || "sachet";
      tabs.forEach(t => {
        const on = t === btn;
        t.classList.toggle("is-active", on);
        t.setAttribute("aria-selected", String(on));
      });
      renderGovtTab();
    });
  });

  getGovtAlerts()
    .then(data => {
      payload = data;
      renderGovtTab();
    })
    .catch(err => {
      container.innerHTML = `<div class="empty-state">Official Government feed temporarily unavailable (${escapeLocalHtml(err.message)}).</div>`;
    });
}

initializeHome().catch(error => showToast(error.message, true));

function setupHomeFeedback() {
  const feedbackForm = document.getElementById("home-feedback-form");
  const msgInput = document.getElementById("home-feedback-message");
  const catSelect = document.getElementById("home-feedback-category");
  const statusEl = document.getElementById("home-feedback-status");
  const submitBtn = document.getElementById("home-feedback-submit");
  if (!feedbackForm || !msgInput) return;

  feedbackForm.addEventListener("submit", async ev => {
    ev.preventDefault();
    const text = msgInput.value.trim();
    if (!text) {
      msgInput.focus();
      showToast("Please write a feedback message before sending.", true);
      return;
    }
    const category = catSelect ? catSelect.value : "General Feedback";
    const fullMsg = `[${category}] ${text}`;
    const sender = (currentHomeScoreContext && currentHomeScoreContext.location) ||
      (document.getElementById("greeting-name") && document.getElementById("greeting-name").textContent) ||
      "DARSHAK User";
    if (submitBtn) submitBtn.disabled = true;
    try {
      if (typeof sendSupportMessage === "function") {
        await sendSupportMessage(fullMsg, sender);
      }
      msgInput.value = "";
      if (statusEl) {
        statusEl.textContent = "Thank you! Your feedback has been sent to the DARSHAK team.";
        statusEl.hidden = false;
      }
      showToast("Feedback sent. Thank you for helping improve DARSHAK!");
    } catch (err) {
      showToast(err.message || "Could not send feedback right now.", true);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}
