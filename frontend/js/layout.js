(() => {
  const page = document.body.dataset.page || "home";
  if (page !== "login" && typeof getSession === "function" && !getSession()) {
    window.location.replace("login.html");
    return;
  }
  const header = document.getElementById("app-header");
  const sidebar = document.getElementById("app-sidebar");
  if (!header) return;

  function refreshIcons() {
    if (window.lucide && document.querySelector("i[data-lucide]")) {
      window.lucide.createIcons();
    }
  }
  window.darshakRefreshIcons = refreshIcons;

  const isLiveBackend = typeof USE_MOCK !== "undefined" && !USE_MOCK;
  let initialTheme = "light";
  try {
    if (typeof localStorage !== "undefined" && localStorage.getItem("darshak.theme") === "dark") {
      initialTheme = "dark";
    }
  } catch (_) {}
  document.documentElement.dataset.theme = initialTheme;
  const session = typeof getSession === "function" ? getSession() : null;
  const avatarHtml = session && session.picture
    ? `<img src="${String(session.picture).replace(/"/g, "&quot;")}" alt="${String(session.name || "Profile").replace(/"/g, "&quot;")}" referrerpolicy="no-referrer" onerror="this.remove()">`
    : `<i data-lucide="user-round"></i>`;

  const urlParams = new URLSearchParams(window.location.search);
  const currentMapLayer = page === "map" ? (urlParams.get("layer") || "Risk Zones") : "";

  const horizontalItems = [
    { id: "home", label: "Home", href: "index.html", icon: "house", active: page === "home" },
    { id: "map", label: "View Map", href: "map.html", icon: "map", active: page === "map" && (!currentMapLayer || currentMapLayer === "Risk Zones" || currentMapLayer === "Cyclone" || currentMapLayer === "AQI" || currentMapLayer === "Pressure") },
    { id: "flood", label: "Flood & Rain", href: "map.html?layer=Flood", icon: "waves", active: page === "map" && (currentMapLayer === "Flood" || currentMapLayer === "Rainfall") },
    { id: "landslide", label: "Landslide", href: "map.html?layer=Landslide", icon: "mountain", active: page === "map" && currentMapLayer === "Landslide" },
    { id: "earthquake", label: "Earthquake", href: "map.html?layer=Earthquake", icon: "activity", active: page === "map" && currentMapLayer === "Earthquake" },
    { id: "news", label: "News", href: "news.html", icon: "newspaper", active: page === "news" },
    { id: "profile", label: "Profile", href: "profile.html", icon: "user-round", active: page === "profile" }
  ];

  header.innerHTML = `
    <header class="topbar glass-topbar">
      <button class="mobile-menu-button icon-button" id="mobile-menu-button" aria-label="Toggle navigation"><i data-lucide="menu"></i></button>
      <a class="brand-mark" href="index.html" aria-label="DARSHAK home"><span class="compass-mark"><i data-lucide="radar"></i></span><span class="brand-name"><strong>DARSH<span>AK</span></strong></span></a>
      <div class="topbar-search">
        <i data-lucide="search"></i><input id="location-search" type="search" placeholder="Search city, state, or coordinates (e.g. 16.2, 77.3)..." autocomplete="off" aria-label="Search an Indian place or coordinates">
        <kbd>↵</kbd>
      </div>
      <div class="topbar-actions">
        <span class="live-status-pill ${isLiveBackend ? "is-live" : ""}"><span></span>${isLiveBackend ? "Live API" : "Demo"}</span>
        <button id="theme-toggle-btn" class="theme-toggle-pill" type="button" aria-label="Toggle dark mode" aria-pressed="${initialTheme === "dark"}" title="Switch Light / Dark mode"><i data-lucide="${initialTheme === "dark" ? "sun" : "moon"}"></i><span>${initialTheme === "dark" ? "Light" : "Dark"}</span></button>
        <button id="notification-button" class="icon-button notification-button" aria-label="Notifications" aria-expanded="false"><i data-lucide="bell"></i><span class="notification-dot"></span></button>
        <a class="topbar-avatar" href="profile.html" aria-label="View profile">${avatarHtml}</a>
      </div>
      <div id="notification-popover" class="notification-popover glass-surface" role="region" aria-label="Notifications" aria-hidden="true"><span class="pulse-dot"></span><div><strong id="popover-alert-title">Weather alert</strong><p id="popover-alert-desc">Loading latest alert...</p><a href="map.html">View risk map →</a></div></div>
    </header>`;

  const layers = [
    { id: "Risk Zones", label: "General Live Map", icon: "shield-alert" },
    { id: "Flood", label: "Flood & Precipitation", icon: "waves" },
    { id: "Landslide", label: "Landslide", icon: "mountain" },
    { id: "Earthquake", label: "Earthquake & Tectonics", icon: "activity" },
    { id: "Cyclone", label: "Cyclone", icon: "tornado" },
    { id: "AQI", label: "AQI", icon: "wind" },
    { id: "Pressure", label: "Pressure", icon: "gauge" }
  ];

  const mapPageNav = [
    { id: "home", label: "Home", href: "index.html", icon: "house", active: false },
    { id: "map", label: "View Map", href: "map.html", icon: "map", active: true },
    { id: "news", label: "News", href: "news.html", icon: "newspaper", active: false },
    { id: "profile", label: "Profile", href: "profile.html", icon: "user-round", active: false }
  ];
  const primaryList = page === "map" ? mapPageNav : horizontalItems;

  if (sidebar) {
    sidebar.className = `sidebar glass-sidebar ${page === "map" ? "sidebar-map" : ""}`;
    sidebar.innerHTML = `
      <nav class="primary-nav" aria-label="Main navigation">
        ${primaryList.map(item => `<a class="nav-item ${item.active ? "is-active" : ""}" href="${item.href}" data-vnav="${item.id}" ${item.active ? 'aria-current="page"' : ""}><i data-lucide="${item.icon}"></i><span>${item.label}</span></a>`).join("")}
      </nav>
      ${page === "map" ? `<div class="sidebar-divider"></div><p class="sidebar-section-label">DISASTER LAYERS</p><nav class="layer-nav" aria-label="Map layers">${layers.map((layer, index) => `<button class="layer-nav-item ${(currentMapLayer === layer.id || (!currentMapLayer && index === 0)) ? "is-active" : ""}" data-layer="${layer.id}" type="button" aria-pressed="${currentMapLayer === layer.id || (!currentMapLayer && index === 0)}"><i data-lucide="${layer.icon}"></i><span>${layer.label}</span></button>`).join("")}</nav><div class="sidebar-bottom"><span class="online-dot"></span><span>${isLiveBackend ? "LIVE API MODE" : "DEMO MODE"}</span></div>` : `<div class="sidebar-bottom"><span class="sidebar-tip-icon"><i data-lucide="shield-check"></i></span><span>Prepared, not<br>alarmed.</span></div>`}
      <button class="sidebar-close icon-button" id="sidebar-close" aria-label="Close navigation"><i data-lucide="x"></i></button>`;
  }

  refreshIcons();
  if (!window.lucide) window.addEventListener("load", refreshIcons, { once: true });

  if (isLiveBackend) {
    document.querySelectorAll(".simulated-badge").forEach(badge => {
      badge.innerHTML = '<span style="background:#10b981;"></span> Live API Data';
    });
  }

  if (typeof getActiveAlert === "function") {
    getActiveAlert().then(alert => {
      const titleEl = document.getElementById("popover-alert-title");
      const descEl = document.getElementById("popover-alert-desc");
      if (!titleEl || !descEl) return;
      if (alert && alert.active) {
        titleEl.textContent = alert.title || "Active Alert";
        descEl.textContent = alert.description || "Check live risk map for details.";
      } else {
        titleEl.textContent = "All clear";
        descEl.textContent = "No severe alerts reported right now.";
      }
    }).catch(() => {});
  }

  const menuButton = document.getElementById("mobile-menu-button");
  const themeBtn = document.getElementById("theme-toggle-btn");
  function applyTheme(nextDark) {
    document.documentElement.dataset.theme = nextDark ? "dark" : "light";
    if (themeBtn) {
      themeBtn.setAttribute("aria-pressed", String(nextDark));
      themeBtn.innerHTML = `<i data-lucide="${nextDark ? "sun" : "moon"}"></i><span>${nextDark ? "Light" : "Dark"}</span>`;
    }
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem("darshak.theme", nextDark ? "dark" : "light");
    } catch (_) {}
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", nextDark ? "#081221" : "#f5f8fc");
    window.dispatchEvent(new CustomEvent("darshak:theme-changed", { detail: { dark: nextDark } }));
    refreshIcons();
  }
  window.darshakSetTheme = applyTheme;
  if (themeBtn) {
    themeBtn.addEventListener("click", () => applyTheme(document.documentElement.dataset.theme !== "dark"));
  }
  function closeSidebar() {
    document.body.classList.remove("sidebar-open");
    if (sidebar) sidebar.classList.remove("is-open");
  }
  if (menuButton && sidebar) {
    menuButton.addEventListener("click", () => {
      const isOpen = sidebar.classList.toggle("is-open");
      document.body.classList.toggle("sidebar-open", isOpen);
    });
  }
  const sidebarClose = document.getElementById("sidebar-close");
  if (sidebarClose) sidebarClose.addEventListener("click", closeSidebar);
  document.addEventListener("click", event => {
    if (sidebar && menuButton && document.body.classList.contains("sidebar-open") &&
        !sidebar.contains(event.target) && !menuButton.contains(event.target)) closeSidebar();
  });

  const notificationButton = document.getElementById("notification-button");
  const notificationPopover = document.getElementById("notification-popover");
  function setPopoverOpen(open) {
    if (!notificationPopover || !notificationButton) return;
    notificationPopover.classList.toggle("is-open", open);
    notificationPopover.setAttribute("aria-hidden", String(!open));
    notificationButton.setAttribute("aria-expanded", String(open));
  }
  if (notificationButton && notificationPopover) {
    notificationButton.addEventListener("click", () => {
      setPopoverOpen(!notificationPopover.classList.contains("is-open"));
    });
    document.addEventListener("click", event => {
      if (!notificationButton.contains(event.target) && !notificationPopover.contains(event.target)) {
        setPopoverOpen(false);
      }
    });
  }
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      setPopoverOpen(false);
      closeSidebar();
    }
  });

  function ensureSafetyFormulaModal() {
    let modal = document.getElementById("safety-formula-modal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "safety-formula-modal";
    modal.className = "safety-formula-modal";
    modal.hidden = true;
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "safety-formula-title");
    modal.innerHTML = `
      <div class="safety-formula-card">
        <div class="safety-formula-head">
          <div>
            <p class="eyebrow">TRANSPARENT RISK ENGINE</p>
            <h2 id="safety-formula-title">SafetyScore Formula &amp; Calculation</h2>
          </div>
          <button type="button" id="close-safety-formula-btn" class="icon-button" aria-label="Close formula modal"><i data-lucide="x"></i></button>
        </div>
        <div id="safety-formula-body" class="safety-formula-body"></div>
      </div>`;
    document.body.appendChild(modal);
    const closeBtn = document.getElementById("close-safety-formula-btn");
    if (closeBtn) closeBtn.addEventListener("click", () => { modal.hidden = true; });
    modal.addEventListener("click", ev => { if (ev.target === modal) modal.hidden = true; });
    return modal;
  }

  function safeNum(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function escText(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  function showSafetyScoreFormula(ctx = {}) {
    const modal = ensureSafetyFormulaModal();
    const body = document.getElementById("safety-formula-body");
    const score = Math.round(Math.max(0, Math.min(100, safeNum(ctx.score, 85))));
    const level = ctx.level || (score < 25 ? "Critical" : score < 50 ? "High" : score < 75 ? "Moderate" : "Low");
    const locName = ctx.location || "Selected Location";
    const mode = ctx.mode || "live";

    let stepHtml = "";
    let formulaHtml = "";

    if (mode === "simulation" || mode === "simulated-point") {
      const hs = ctx.hazardScores || {};
      const arr = [
        { name: "Cyclone", val: safeNum(hs.cyclone_risk, 0) },
        { name: "Flood", val: safeNum(hs.flood_risk, 0) },
        { name: "Heatwave", val: safeNum(hs.heatwave_risk, 0) },
        { name: "Landslide", val: safeNum(hs.landslide_risk, 0) }
      ].sort((a, b) => b.val - a.val);
      const top = arr[0];
      const second = arr[1];
      const peakCombined = Math.min(100, +(top.val * 0.75 + second.val * 0.25).toFixed(1));
      const impact = safeNum(ctx.impactFactor, 1);
      const distKm = ctx.distKm != null ? safeNum(ctx.distKm, 0) : null;
      const baseRisk = safeNum(ctx.baselineRisk, 100 - score);

      formulaHtml = `
        <div class="formula-box">
          <strong>(A) General Simulation Formula</strong>
          <code>CombinedRisk = min(100, 0.75 * TopHazard + 0.25 * SecondHazard)</code>
          ${mode === "simulated-point" ? `<code>SpatialRisk(d) = max(LiveBaselineRisk, CombinedRisk * max(0.05, exp(-(d / ScaleKm)^1.65)))</code>` : ""}
          <code>SafetyScore = round(100 - ${mode === "simulated-point" ? "SpatialRisk(d)" : "CombinedRisk"})</code>
        </div>`;

      stepHtml = `
        <div class="formula-box">
          <strong>(B) How ${score} / 100 Was Calculated for ${escText(locName)}</strong>
          <ul>
            <li>Hazard Risks: Cyclone <b>${top.name === "Cyclone" ? top.val : safeNum(hs.cyclone_risk)}%</b> · Flood <b>${safeNum(hs.flood_risk)}%</b> · Heatwave <b>${safeNum(hs.heatwave_risk)}%</b> · Landslide <b>${safeNum(hs.landslide_risk)}%</b></li>
            <li>Epicenter Peak Risk: <code>0.75 × ${top.val} (${escText(top.name)}) + 0.25 × ${second.val} (${escText(second.name)}) = ${peakCombined}%</code></li>
            ${mode === "simulated-point" && distKm !== null ? `<li>Distance to Simulated Path/Eye: <b>~${Math.round(distKm)} km</b> → Spatial Impact Factor = <b>${(impact * 100).toFixed(1)}%</b> → Local Sim Risk = <code>max(${baseRisk.toFixed(1)}%, (${peakCombined} × ${impact.toFixed(2)})) = ${(100 - score).toFixed(1)}%</code></li>` : ""}
            <li>Resulting SafetyScore: <code>100 - ${(100 - score).toFixed(1)} = <b>${score} / 100 (${escText(level)} risk)</b></code></li>
          </ul>
        </div>`;
    } else {
      const rainMm = safeNum(ctx.rainfallMm, 0);
      const windKmh = safeNum(ctx.windKmh, 12);
      const presHpa = safeNum(ctx.pressureHpa, 1012);
      const cond = String(ctx.condition || "Clear");
      const rainRisk = Math.min(95, rainMm / 2.1);
      const windRisk = Math.min(95, Math.max(0, (windKmh - 15) * 0.85));
      const presRisk = Math.min(40, Math.max(0, (1005 - presHpa) * 1.2));
      const cLow = cond.toLowerCase();
      const codeRisk = (cLow.includes("thunderstorm") || cLow.includes("violent")) ? 18 : (cLow.includes("heavy") ? 8 : 0);
      const rawCombined = Math.min(100, Math.max(4, Math.max(rainRisk, windRisk + presRisk * 0.5) * 0.75 + Math.min(rainRisk, windRisk) * 0.25 + codeRisk));
      const impliedRisk = Math.max(0, Math.min(100, 100 - score));

      formulaHtml = `
        <div class="formula-box">
          <strong>(A) General Live SafetyScore Formula</strong>
          <code>RainRisk = min(95, Rainfall_24h_mm / 2.1)</code>
          <code>WindRisk = min(95, max(0, (Wind_kmh - 15) * 0.85))</code>
          <code>PressureRisk = min(40, max(0, (1005 - Pressure_hPa) * 1.2))</code>
          <code>CombinedRisk = min(100, max(4, 0.75 * max(RainRisk, WindRisk + 0.5*PressureRisk) + 0.25 * min(RainRisk, WindRisk) + CodeRisk))</code>
          <code>SafetyScore = round(100 - CombinedRisk)</code>
        </div>`;

      stepHtml = `
        <div class="formula-box">
          <strong>(B) How ${score} / 100 Was Calculated for ${escText(locName)}</strong>
          <ul>
            <li>Live Inputs: Rain = <b>${rainMm} mm</b>, Wind = <b>${windKmh} km/h</b>, Pressure = <b>${presHpa} hPa</b>, Condition = <b>${escText(cond)}</b></li>
            <li>Sub-scores: <code>RainRisk = ${rainRisk.toFixed(1)}</code> · <code>WindRisk = ${windRisk.toFixed(1)}</code> · <code>PressureRisk = ${presRisk.toFixed(1)}</code> · <code>CodeRisk = ${codeRisk}</code></li>
            <li>Combined Hazard Risk: <code>${rawCombined.toFixed(1)}%</code> (Reported Score Risk: <code>${impliedRisk.toFixed(1)}%</code>)</li>
            <li>Resulting SafetyScore: <code>round(100 - ${impliedRisk.toFixed(1)}) = <b>${score} / 100 (${escText(level)} risk)</b></code></li>
          </ul>
        </div>`;
    }

    body.innerHTML = `
      <div class="formula-summary-pill">
        <span>Active Score: <strong>${score} / 100</strong> (${escText(level)} risk)</span>
        <span>Location: <strong>${escText(locName)}</strong></span>
      </div>
      ${formulaHtml}
      ${stepHtml}
    `;
    modal.hidden = false;
    refreshIcons();
  }

  window.darshakShowSafetyFormula = showSafetyScoreFormula;
  document.addEventListener("click", ev => {
    const btn = ev.target && ev.target.closest("[data-safety-info]");
    if (!btn) return;
    ev.preventDefault();
    ev.stopPropagation();
    try {
      const payload = JSON.parse(btn.getAttribute("data-safety-info") || "{}");
      showSafetyScoreFormula(payload);
    } catch (_) {
      showSafetyScoreFormula({});
    }
  });
  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape") {
      const fm = document.getElementById("safety-formula-modal");
      if (fm) fm.hidden = true;
    }
  });

  const locationSearchEl = document.getElementById("location-search");
  if (locationSearchEl) {
    locationSearchEl.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      const query = event.currentTarget.value.trim();
      if (!query) return;
      window.dispatchEvent(new CustomEvent("darshak:search", { detail: { query } }));
      window.dispatchEvent(new CustomEvent("aegis:search", { detail: { query } }));
      if (page !== "map") window.location.href = `map.html?location=${encodeURIComponent(query)}`;
    });
  }
})();
