(() => {
  const toast = document.getElementById("toast");
  let locationMap = null;
  let locationMarker = null;
  let selectedLocation = null;
  let lastLocationQuery = "";
  let locationSearchPromise = null;

  function showToast(message, isError) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.toggle("is-error", Boolean(isError));
    toast.classList.add("is-visible");
    window.clearTimeout(showToast.timeout);
    showToast.timeout = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
  }

  function showFormError(message) {
    const error = document.getElementById("profile-form-error");
    if (!error) return;
    error.textContent = message;
    error.hidden = !message;
  }

  function renderGoogleAccount() {
    const session = typeof getSession === "function" ? getSession() : null;
    const isGoogle = session && session.mode === "google";
    const name = (session && session.name) || "Guest User";
    const email = isGoogle && session.email ? session.email : "Guest session (not signed in with Google)";

    document.getElementById("profile-name-display").textContent = name;
    document.getElementById("profile-email-display").textContent = email;
    document.getElementById("google-name-value").textContent = name;
    document.getElementById("google-email-value").textContent = isGoogle && session.email ? session.email : "Sign in via Google to link your email";

    const avatarEl = document.getElementById("profile-avatar");
    if (avatarEl && isGoogle && session.picture) {
      avatarEl.innerHTML = `<img src="${escapeHtml(session.picture)}" alt="${escapeHtml(name)}" referrerpolicy="no-referrer">`;
    }
    const reauthLink = document.getElementById("google-reauth-link");
    if (reauthLink) {
      reauthLink.hidden = Boolean(isGoogle);
    }

    const savedLoc = typeof getSavedLocation === "function" ? getSavedLocation() : null;
    const loc = savedLoc || { name: "New Delhi, Delhi", lat: 28.6139, lng: 77.2090 };
    selectLocation(loc, false);
  }

  function initializeLocationMap(location) {
    const container = document.getElementById("location-preview");
    if (!container) return;
    if (!location) {
      if (locationMap) {
        locationMap.remove();
        locationMap = null;
        locationMarker = null;
      }
      container.innerHTML = '<div class="location-empty">Select a monitoring place to preview it.</div>';
      return;
    }
    if (!window.L) {
      container.innerHTML = '<div class="empty-state">Location preview is unavailable.</div>';
      return;
    }
    const lat = Number(location.lat);
    const lng = Number(location.lng);
    if (!locationMap) {
      container.innerHTML = "";
      locationMap = L.map(container, { zoomControl: false, attributionControl: true, dragging: false, scrollWheelZoom: false }).setView([lat, lng], 11);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 16,
        attribution: "Tiles &copy; Esri"
      }).addTo(locationMap);
      locationMarker = L.marker([lat, lng]).addTo(locationMap);
    } else {
      locationMap.setView([lat, lng], 11);
      locationMarker.setLatLng([lat, lng]);
    }
    locationMarker.bindPopup(`<strong>${escapeHtml(location.name)}</strong><br>${lat.toFixed(4)}°, ${lng.toFixed(4)}°`);
    if ("ResizeObserver" in window && !container._roAttached) {
      container._roAttached = true;
      new ResizeObserver(() => {
        if (locationMap) locationMap.invalidateSize({ animate: false });
      }).observe(container);
    } else {
      window.setTimeout(() => locationMap && locationMap.invalidateSize(), 80);
    }
  }

  function selectLocation(location, persistLocally = true) {
    selectedLocation = location;
    document.getElementById("location-input").value = location.name;
    document.getElementById("location-display").textContent = location.name;
    document.getElementById("location-coordinates").textContent =
      `${Number(location.lat).toFixed(4)}°N, ${Number(location.lng).toFixed(4)}°E`;
    if (persistLocally && typeof localStorage !== "undefined") {
      try {
        localStorage.setItem("darshak.location", JSON.stringify({
          name: location.name,
          lat: Number(location.lat),
          lng: Number(location.lng)
        }));
      } catch (_) {}
    }
    initializeLocationMap(location);
  }

  async function resolveLocation(query) {
    const normalized = query.trim();
    if (!normalized) return null;
    if (selectedLocation && normalized.toLowerCase() === selectedLocation.name.toLowerCase()) {
      return selectedLocation;
    }
    if (locationSearchPromise && normalized.toLowerCase() === lastLocationQuery.toLowerCase()) {
      return locationSearchPromise;
    }
    lastLocationQuery = normalized;
    locationSearchPromise = searchIndianLocation(normalized).then(location => {
      if (!location) {
        showFormError("No matching Indian place found. Try a city, district, or state.");
        return null;
      }
      showFormError("");
      selectLocation(location, true);
      showToast(`Monitoring location set: ${location.name}`);
      return location;
    }).catch(error => {
      showFormError(error.message);
      return null;
    }).finally(() => { locationSearchPromise = null; });
    return locationSearchPromise;
  }

  const signoutButton = document.getElementById("signout-button");
  if (signoutButton) {
    signoutButton.addEventListener("click", () => {
      clearSession();
      window.location.replace("login.html");
    });
  }

  const detectLocBtn = document.getElementById("detect-location-button");
  if (detectLocBtn && navigator.geolocation) {
    detectLocBtn.addEventListener("click", () => {
      detectLocBtn.disabled = true;
      detectLocBtn.textContent = "Detecting...";
      navigator.geolocation.getCurrentPosition(async pos => {
        detectLocBtn.disabled = false;
        detectLocBtn.innerHTML = '<i data-lucide="crosshair"></i> Use Current Location';
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let resolvedName = `${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E`;
        if (typeof reverseGeocodeLocation === "function") {
          try {
            const rev = await reverseGeocodeLocation(lat, lng);
            if (rev && rev.name) resolvedName = rev.name;
          } catch (_) {}
        }
        selectLocation({ name: resolvedName, lat, lng }, true);
        showFormError("");
        showToast(`Monitoring location updated: ${resolvedName}`);
        if (window.lucide) window.lucide.createIcons();
      }, err => {
        detectLocBtn.disabled = false;
        detectLocBtn.innerHTML = '<i data-lucide="crosshair"></i> Use Current Location';
        showToast(`GPS unavailable: ${err.message}`, true);
        if (window.lucide) window.lucide.createIcons();
      }, { timeout: 7000 });
    });
  }

  const changeLocBtn = document.getElementById("change-location-button");
  const locationInput = document.getElementById("location-input");
  if (changeLocBtn && locationInput) {
    changeLocBtn.addEventListener("click", async () => {
      if (locationInput.hidden) {
        locationInput.hidden = false;
        document.getElementById("location-display").hidden = true;
        changeLocBtn.textContent = "Done";
        locationInput.focus();
      } else {
        if (locationInput.value.trim()) await resolveLocation(locationInput.value);
        locationInput.hidden = true;
        document.getElementById("location-display").hidden = false;
        changeLocBtn.textContent = "Change Location";
      }
    });
    locationInput.addEventListener("change", () => resolveLocation(locationInput.value));
    locationInput.addEventListener("keydown", async event => {
      if (event.key === "Enter") {
        event.preventDefault();
        await resolveLocation(locationInput.value);
        locationInput.hidden = true;
        document.getElementById("location-display").hidden = false;
        changeLocBtn.textContent = "Change Location";
      }
    });
  }

  document.getElementById("contact-form-toggle").addEventListener("click", () => {
    const fields = document.getElementById("contact-form-fields");
    fields.hidden = !fields.hidden;
  });

  document.getElementById("send-message-button").addEventListener("click", async () => {
    const message = document.getElementById("contact-message");
    const text = message.value.trim();
    if (!text) {
      message.focus();
      showToast("Please enter feedback before sending.", true);
      return;
    }
    const session = typeof getSession === "function" ? getSession() : null;
    try {
      if (typeof sendSupportMessage === "function") {
        await sendSupportMessage(text, (session && session.name) || "");
      }
      message.value = "";
      document.getElementById("contact-form-fields").hidden = true;
      showToast("Thank you! Your feedback has been sent.");
    } catch (error) {
      showToast(error.message, true);
    }
  });

  const alertsPref = document.getElementById("app-alerts-pref");
  if (alertsPref) {
    try {
      const storedAlertPref = localStorage.getItem("darshak.appAlerts");
      if (storedAlertPref !== null) alertsPref.checked = storedAlertPref === "true";
    } catch (_) {}
    alertsPref.addEventListener("change", () => {
      try { localStorage.setItem("darshak.appAlerts", String(alertsPref.checked)); } catch (_) {}
      showToast(alertsPref.checked ? "Browser hazard notifications enabled." : "Browser hazard notifications muted.");
    });
  }

  const darkModePref = document.getElementById("dark-mode-pref");
  if (darkModePref) {
    darkModePref.checked = document.documentElement.dataset.theme === "dark";
    darkModePref.addEventListener("change", () => {
      if (typeof window.darshakSetTheme === "function") {
        window.darshakSetTheme(darkModePref.checked);
      } else {
        document.documentElement.dataset.theme = darkModePref.checked ? "dark" : "light";
        try { localStorage.setItem("darshak.theme", darkModePref.checked ? "dark" : "light"); } catch (_) {}
      }
    });
  }
  window.addEventListener("darshak:theme-changed", e => {
    if (darkModePref && e && e.detail) darkModePref.checked = Boolean(e.detail.dark);
  });

  renderGoogleAccount();
  if (window.lucide) window.lucide.createIcons();
})();
