(() => {
  const form = document.getElementById("profile-form");
  const toast = document.getElementById("toast");
  const dialog = document.getElementById("family-dialog");
  let profile = null;
  let locationMap = null;
  let locationMarker = null;
  let selectedLocation = null;
  let lastLocationQuery = "";
  let locationSearchPromise = null;

  function showToast(message, isError) {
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
    error.textContent = message;
    error.hidden = !message;
  }

  function setRequiredText(elementId, value, missingLabel) {
    const element = document.getElementById(elementId);
    element.textContent = value || missingLabel || "Required";
    element.classList.toggle("field-required", !value);
  }

  const FIELD_META = {
    name: { displayId: "profile-name-display", inputId: "profile-name-input", profileKey: "name", missingLabel: "Name required", btnSelector: '[data-edit="name"]' },
    phone: { displayId: "phone-display", inputId: "phone-input", profileKey: "phone", missingLabel: "Required", btnSelector: '[data-edit="phone"]' },
    email: { displayId: "email-display", inputId: "email-input", profileKey: "email", missingLabel: "Required", btnSelector: '[data-edit="email"]' },
    location: { displayId: "location-display", inputId: "location-input", profileKey: "location", missingLabel: "Required", btnSelector: "#change-location-button", editLabel: "Change Location" },
    "emergency-contact": { displayId: "emergency-contact-display", inputId: "emergency-contact-input", profileKey: "emergencyContact", missingLabel: "Required", btnSelector: "#edit-emergency-button" },
    "blood-group": { displayId: "blood-group-display", inputId: "blood-group-input", profileKey: "bloodGroup", missingLabel: "Required", btnSelector: "#edit-blood-button" },
    "other-info": { displayId: "other-info-display", inputId: "other-info-input", profileKey: "otherInfo", missingLabel: "Required", btnSelector: "#edit-other-button" }
  };

  function getFieldButton(field) {
    const meta = FIELD_META[field];
    return meta ? document.querySelector(meta.btnSelector) : null;
  }

  function applyFieldToProfileAndDisplay(field, rawValue) {
    const meta = FIELD_META[field];
    if (!meta || !profile) return;
    const trimmed = String(rawValue == null ? "" : rawValue).trim();
    const formatted = field === "emergency-contact"
      ? (trimmed ? `Emergency contact: ${trimmed.replace(/^Emergency contact:\s*/i, "")}` : "")
      : trimmed;
    profile[meta.profileKey] = formatted;
    setRequiredText(meta.displayId, formatted, meta.missingLabel);
    if (field === "email") {
      setRequiredText("profile-email-display", formatted, "Email required");
    }
  }

  async function persistProfileUpdate(showSavedToast = true) {
    const updated = buildUpdatedProfile();
    const validationMessage = validateProfile(updated);
    if (validationMessage) {
      showFormError(validationMessage);
      return false;
    }
    try {
      profile = await saveProfile(updated);
      renderProfile(profile);
      document.getElementById("save-profile-button").hidden = true;
      showFormError("");
      document.getElementById("edit-profile-button").innerHTML = '<i data-lucide="pencil"></i> Edit Profile';
      if (window.lucide) window.lucide.createIcons();
      if (showSavedToast) {
        showToast((typeof USE_MOCK !== "undefined" && !USE_MOCK)
          ? "Profile updated and saved to cloud."
          : "Profile details saved locally (demo mode).");
      }
      return true;
    } catch (error) {
      showFormError(error.message);
      return false;
    }
  }

  async function setEditable(field, editable, options = {}) {
    const meta = FIELD_META[field];
    if (!meta) return;
    const display = document.getElementById(meta.displayId);
    const input = document.getElementById(meta.inputId);
    const button = getFieldButton(field);

    if (!editable && input && !input.hidden) {
      const val = String(input.value || "").trim();
      if (field === "phone" && val && !phoneIsValid(val)) {
        showFormError("Enter a valid phone number (7–15 digits).");
        input.focus();
        return;
      }
      if (field === "email" && val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        showFormError("Enter a valid email address.");
        input.focus();
        return;
      }
      if (field === "location" && val) {
        if (!selectedLocation || selectedLocation.name.toLowerCase() !== val.toLowerCase()) {
          const resolved = await resolveLocation(val);
          if (!resolved) {
            input.focus();
            return;
          }
        }
      }
      if (profile) applyFieldToProfileAndDisplay(field, val);
    }

    if (display) display.hidden = editable;
    if (input) {
      input.hidden = !editable;
      if (editable) input.focus();
    }
    if (button) {
      button.textContent = editable ? "Done" : (meta.editLabel || "Edit");
    }
    document.getElementById("save-profile-button").hidden = false;
    showFormError("");

    if (!editable && options.autoSave && profile) {
      await persistProfileUpdate(true);
    }
  }

  function setAllEditable() {
    const editingNow = document.getElementById("edit-profile-button").textContent.includes("Editing");
    if (editingNow) {
      persistProfileUpdate(true);
      return;
    }
    ["phone", "email", "name", "location", "emergency-contact", "blood-group", "other-info"].forEach(field => {
      setEditable(field, true);
    });
    document.getElementById("edit-profile-button").innerHTML = '<i data-lucide="check"></i> Editing';
    if (window.lucide) window.lucide.createIcons();
  }

  function renderFamilyContacts(contacts) {
    const container = document.getElementById("family-list");
    if (!contacts || !contacts.length) {
      container.innerHTML = '<span class="field-value">No family contacts added</span>';
      return;
    }
    container.innerHTML = contacts.map(contact => `<span class="family-contact-chip">${escapeHtml(contact.name)} <span>${escapeHtml(contact.phone)}</span></span>`).join("");
  }

  function renderProfile(data) {
    profile = data;
    const avatarEl = document.getElementById("profile-avatar");
    if (avatarEl && data.picture) {
      avatarEl.innerHTML = `<img src="${escapeHtml(data.picture)}" alt="${escapeHtml(data.name || "Profile")}" referrerpolicy="no-referrer">`;
    }
    selectedLocation = data.location && Number.isFinite(Number(data.lat)) && Number.isFinite(Number(data.lng))
      ? { name: data.location, lat: Number(data.lat), lng: Number(data.lng) }
      : null;
    [
      ["profile-name-display", "profile-name-input"],
      ["phone-display", "phone-input"],
      ["email-display", "email-input"],
      ["location-display", "location-input"],
      ["emergency-contact-display", "emergency-contact-input"],
      ["blood-group-display", "blood-group-input"],
      ["other-info-display", "other-info-input"]
    ].forEach(([displayId, inputId]) => {
      document.getElementById(displayId).hidden = false;
      document.getElementById(inputId).hidden = true;
    });
    document.querySelectorAll(".edit-field").forEach(button => { button.textContent = "Edit"; });
    document.getElementById("change-location-button").textContent = "Change Location";
    document.getElementById("edit-emergency-button").textContent = "Edit";
    document.getElementById("edit-blood-button").textContent = "Edit";
    document.getElementById("edit-other-button").textContent = "Edit";
    document.getElementById("edit-profile-button").innerHTML = '<i data-lucide="pencil"></i> Edit Profile';
    document.getElementById("save-profile-button").hidden = true;
    setRequiredText("profile-name-display", data.name, "Name required");
    setRequiredText("profile-email-display", data.email, "Email required");
    setRequiredText("phone-display", data.phone);
    setRequiredText("email-display", data.email);
    setRequiredText("location-display", data.location);
    document.getElementById("location-coordinates").textContent =
      selectedLocation && Number.isFinite(selectedLocation.lat) && Number.isFinite(selectedLocation.lng)
        ? `${Number(data.lat).toFixed(4)}°N, ${Number(data.lng).toFixed(4)}°E`
        : "Search a place to set coordinates";
    document.getElementById("profile-name-input").value = data.name || "";
    document.getElementById("phone-input").value = data.phone || "";
    document.getElementById("email-input").value = data.email || "";
    document.getElementById("location-input").value = data.location || "";
    setRequiredText("emergency-contact-display", data.emergencyContact);
    document.getElementById("emergency-contact-input").value = (data.emergencyContact || "").replace(/^Emergency contact:\s*/i, "");
    setRequiredText("blood-group-display", data.bloodGroup);
    document.getElementById("blood-group-input").value = data.bloodGroup || "Unknown";
    setRequiredText("other-info-display", data.otherInfo);
    document.getElementById("other-info-input").value = data.otherInfo || "";
    if (form.elements.appAlerts) {
      form.elements.appAlerts.checked = Boolean(data.preferences && data.preferences.appAlerts);
    }
    const rawLoc = String(data.location || "").trim();
    const locLooksLikeCoords = !rawLoc || /^(Coordinates|Area|Selected Coordinates|Your GPS Position|India \()/i.test(rawLoc) || /^[-+]?\d/.test(rawLoc);
    if (locLooksLikeCoords && selectedLocation && Number.isFinite(selectedLocation.lat) && Number.isFinite(selectedLocation.lng) && typeof reverseGeocodeLocation === "function") {
      reverseGeocodeLocation(selectedLocation.lat, selectedLocation.lng).then(rev => {
        if (rev && rev.name) {
          selectedLocation = { name: rev.name, lat: selectedLocation.lat, lng: selectedLocation.lng };
          profile = { ...profile, location: rev.name };
          document.getElementById("location-display").textContent = rev.name;
          document.getElementById("location-display").classList.remove("field-required");
          document.getElementById("location-input").value = rev.name;
          initializeLocationMap(selectedLocation);
        }
      }).catch(() => {});
    }
    renderFamilyContacts(data.familyContacts || []);
    initializeLocationMap(selectedLocation);
  }

  function initializeLocationMap(location) {
    const container = document.getElementById("location-preview");
    if (!location) {
      if (locationMap) {
        locationMap.remove();
        locationMap = null;
        locationMarker = null;
      }
      container.innerHTML = '<div class="location-empty">Add a location to see its map preview.</div>';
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

  function selectLocation(location) {
    selectedLocation = location;
    document.getElementById("location-input").value = location.name;
    document.getElementById("location-display").textContent = location.name;
    document.getElementById("location-display").classList.remove("field-required");
    document.getElementById("location-coordinates").textContent =
      `${location.lat.toFixed(4)}°N, ${location.lng.toFixed(4)}°E`;
    initializeLocationMap(location);
    document.getElementById("save-profile-button").hidden = false;
  }

  async function resolveLocation(query) {
    const normalized = query.trim();
    if (!normalized) return;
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
      selectLocation(location);
      return location;
    }).catch(error => {
      showFormError(error.message);
      return null;
    }).finally(() => { locationSearchPromise = null; });
    return locationSearchPromise;
  }

  function phoneIsValid(value) {
    const digits = String(value).replace(/\D/g, "");
    return /^[+()\d\s.-]+$/.test(value) && digits.length >= 7 && digits.length <= 15;
  }

  function buildUpdatedProfile() {
    const base = profile || {};
    const nameInput = document.getElementById("profile-name-input");
    const phoneInput = document.getElementById("phone-input");
    const emailInput = document.getElementById("email-input");
    const locationInput = document.getElementById("location-input");
    const emergencyInput = document.getElementById("emergency-contact-input");
    const bloodInput = document.getElementById("blood-group-input");
    const otherInput = document.getElementById("other-info-input");

    const location = (!locationInput.hidden ? locationInput.value.trim() : (base.location || "")).trim();
    const matchingSelection = selectedLocation &&
      location.toLowerCase() === selectedLocation.name.toLowerCase();
    const fallbackLat = Number.isFinite(Number(base.lat)) ? Number(base.lat) : null;
    const fallbackLng = Number.isFinite(Number(base.lng)) ? Number(base.lng) : null;

    const rawEmergency = !emergencyInput.hidden
      ? emergencyInput.value.trim().replace(/^Emergency contact:\s*/i, "")
      : String(base.emergencyContact || "").trim();
    const emergencyContact = !emergencyInput.hidden
      ? (rawEmergency ? `Emergency contact: ${rawEmergency}` : "")
      : rawEmergency;

    return {
      ...base,
      name: !nameInput.hidden ? nameInput.value.trim() : (base.name || ""),
      phone: !phoneInput.hidden ? phoneInput.value.trim() : (base.phone || ""),
      email: !emailInput.hidden ? emailInput.value.trim() : (base.email || ""),
      location,
      lat: matchingSelection ? selectedLocation.lat : (location && location === base.location ? fallbackLat : null),
      lng: matchingSelection ? selectedLocation.lng : (location && location === base.location ? fallbackLng : null),
      emergencyContact,
      bloodGroup: !bloodInput.hidden ? bloodInput.value : (base.bloodGroup || ""),
      otherInfo: !otherInput.hidden ? otherInput.value.trim() : (base.otherInfo || ""),
      preferences: {
        appAlerts: Boolean(form.elements.appAlerts && form.elements.appAlerts.checked)
      }
    };
  }

  function validateProfile(data) {
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return "Enter a valid email address.";
    if (data.phone && !phoneIsValid(data.phone)) return "Enter a valid phone number (7–15 digits).";
    const locInput = document.getElementById("location-input");
    if (locInput && !locInput.hidden && data.location && (!Number.isFinite(data.lat) || !Number.isFinite(data.lng))) {
      return "Search and select an Indian place before saving the location.";
    }
    return "";
  }

  function revealFamilyContacts() {
    const container = document.getElementById("family-contact-fields");
    container.innerHTML = "";
    (profile.familyContacts || []).forEach(contact => addFamilyRow(contact.name, contact.phone));
    if (!container.children.length) addFamilyRow("", "");
    dialog.showModal();
  }

  function addFamilyRow(name, phone) {
    const container = document.getElementById("family-contact-fields");
    const row = document.createElement("div");
    row.className = "family-entry";
    row.innerHTML = `<input type="text" name="familyName" maxlength="70" placeholder="Name" aria-label="Family contact name" value="${escapeHtml(name)}"><input type="tel" name="familyPhone" maxlength="24" placeholder="Phone number" aria-label="Family contact phone" value="${escapeHtml(phone)}"><button type="button" aria-label="Remove contact"><i data-lucide="trash-2"></i></button>`;
    row.querySelector("button").addEventListener("click", () => row.remove());
    container.appendChild(row);
    if (window.lucide) window.lucide.createIcons();
  }

  document.getElementById("edit-profile-button").addEventListener("click", setAllEditable);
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
        selectLocation({ name: resolvedName, lat, lng });
        if (profile) {
          profile.location = resolvedName;
          profile.lat = lat;
          profile.lng = lng;
        }
        showFormError("");
        await persistProfileUpdate(true);
        if (window.lucide) window.lucide.createIcons();
      }, err => {
        detectLocBtn.disabled = false;
        detectLocBtn.innerHTML = '<i data-lucide="crosshair"></i> Use Current Location';
        showToast(`GPS unavailable: ${err.message}`, true);
        if (window.lucide) window.lucide.createIcons();
      }, { timeout: 7000 });
    });
  }

  document.querySelectorAll(".edit-field").forEach(button => button.addEventListener("click", () => {
    const field = button.dataset.edit;
    const meta = FIELD_META[field];
    const input = meta && document.getElementById(meta.inputId);
    if (input) setEditable(field, input.hidden, { autoSave: !input.hidden });
  }));
  document.getElementById("change-location-button").addEventListener("click", () => {
    const input = document.getElementById("location-input");
    setEditable("location", input.hidden, { autoSave: !input.hidden });
  });
  const locationInput = document.getElementById("location-input");
  locationInput.addEventListener("input", event => {
    const query = event.target.value.trim().toLowerCase();
    const known = getLocations().find(location =>
      location.name.toLowerCase() === query || location.name.split(",")[0].toLowerCase() === query
    );
    if (known) {
      selectLocation(known);
      return;
    }
    if (selectedLocation && selectedLocation.name.toLowerCase() !== query) {
      selectedLocation = null;
      document.getElementById("location-coordinates").textContent = "Search a place to set coordinates";
      initializeLocationMap(null);
    }
  });
  locationInput.addEventListener("change", () => resolveLocation(locationInput.value));
  locationInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      resolveLocation(locationInput.value);
    }
  });
  [
    ["edit-emergency-button", "emergency-contact"],
    ["edit-blood-button", "blood-group"],
    ["edit-other-button", "other-info"]
  ].forEach(([buttonId, field]) => {
    document.getElementById(buttonId).addEventListener("click", () => {
      const meta = FIELD_META[field];
      const input = meta && document.getElementById(meta.inputId);
      if (input) setEditable(field, input.hidden, { autoSave: !input.hidden });
    });
  });
  form.querySelectorAll('input[type="checkbox"]').forEach(input => input.addEventListener("change", () => {
    document.getElementById("save-profile-button").hidden = false;
  }));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const locInput = document.getElementById("location-input");
    if (locInput && !locInput.hidden && locInput.value.trim()) {
      const typed = locInput.value.trim();
      if (!selectedLocation || selectedLocation.name.toLowerCase() !== typed.toLowerCase()) {
        await resolveLocation(typed);
      }
    }
    await persistProfileUpdate(true);
  });

  document.getElementById("manage-family-button").addEventListener("click", revealFamilyContacts);
  document.getElementById("add-family-contact").addEventListener("click", () => addFamilyRow("", ""));
  document.getElementById("save-family-button").addEventListener("click", async () => {
    const rows = [...document.querySelectorAll(".family-entry")];
    const contacts = [];
    for (const row of rows) {
      const name = row.querySelector('[name="familyName"]').value.trim();
      const phone = row.querySelector('[name="familyPhone"]').value.trim();
      if (!name && !phone) continue;
      if (!name || !phone || !phoneIsValid(phone)) {
        showToast("Enter a name and a valid phone number for every family contact.", true);
        return;
      }
      contacts.push({ name, phone });
    }
    try {
      profile = await saveProfile({ ...profile, familyContacts: contacts });
      renderFamilyContacts(profile.familyContacts);
      dialog.close();
      showToast((typeof USE_MOCK !== "undefined" && !USE_MOCK) ? "Emergency & family contacts saved to cloud." : "Family contacts saved locally (demo mode).");
    } catch (error) {
      showToast(error.message, true);
    }
  });

  document.getElementById("contact-form-toggle").addEventListener("click", () => {
    const fields = document.getElementById("contact-form-fields");
    fields.hidden = !fields.hidden;
  });
  document.getElementById("send-message-button").addEventListener("click", async () => {
    const message = document.getElementById("contact-message");
    const text = message.value.trim();
    if (!text) {
      message.focus();
      showToast("Please enter a message before sending.", true);
      return;
    }
    try {
      if (typeof sendSupportMessage === "function") {
        await sendSupportMessage(text, (profile && profile.name) || "");
      }
      message.value = "";
      document.getElementById("contact-form-fields").hidden = true;
      showToast((typeof USE_MOCK !== "undefined" && !USE_MOCK) ? "Your message has been sent." : "Your demo message has been received.");
    } catch (error) {
      showToast(error.message, true);
    }
  });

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

  form.setAttribute("aria-busy", "true");
  getProfile().then(renderProfile).catch(error => showToast(error.message, true)).finally(() => form.setAttribute("aria-busy", "false"));
  if (window.lucide) window.lucide.createIcons();
})();
