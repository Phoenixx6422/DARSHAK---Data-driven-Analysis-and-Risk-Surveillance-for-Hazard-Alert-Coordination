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
    { id: "map", label: "View Map", href: "map.html", icon: "map", active: page === "map" && (!currentMapLayer || currentMapLayer === "Risk Zones" || currentMapLayer === "Cyclone" || currentMapLayer === "Wind" || currentMapLayer === "Pressure") },
    { id: "precipitation", label: "Precipitation", href: "map.html?layer=Rainfall", icon: "cloud-rain", active: page === "map" && currentMapLayer === "Rainfall" },
    { id: "flood", label: "Flood Risk", href: "map.html?layer=Flood", icon: "waves", active: page === "map" && currentMapLayer === "Flood" },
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
        <i data-lucide="search"></i><input id="location-search" type="search" placeholder="Search a place in India..." autocomplete="off" aria-label="Search a place in India">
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
    { id: "Rainfall", label: "Precipitation", icon: "cloud-rain" },
    { id: "Flood", label: "Flood Risk", icon: "waves" },
    { id: "Landslide", label: "Landslide", icon: "mountain" },
    { id: "Earthquake", label: "Earthquake & Tectonics", icon: "activity" },
    { id: "Cyclone", label: "Cyclone", icon: "tornado" },
    { id: "Wind", label: "Wind", icon: "wind" },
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
