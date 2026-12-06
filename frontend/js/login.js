(() => {
  try {
    if (localStorage.getItem("darshak.theme") === "dark") document.documentElement.dataset.theme = "dark";
  } catch (_) {}
  const loginThemeBtn = document.getElementById("login-theme-toggle");
  function syncLoginThemeBtn() {
    if (!loginThemeBtn) return;
    const isDark = document.documentElement.dataset.theme === "dark";
    loginThemeBtn.innerHTML = `<i data-lucide="${isDark ? "sun" : "moon"}"></i><span>${isDark ? "Light" : "Dark"}</span>`;
    if (window.lucide) window.lucide.createIcons();
  }
  syncLoginThemeBtn();
  if (loginThemeBtn) {
    loginThemeBtn.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme !== "dark";
      document.documentElement.dataset.theme = next ? "dark" : "light";
      try { localStorage.setItem("darshak.theme", next ? "dark" : "light"); } catch (_) {}
      syncLoginThemeBtn();
    });
  }
  if (getSession()) {
    window.location.replace("index.html");
    return;
  }
  const error = document.getElementById("login-error");
  const googleButton = document.getElementById("google-signin-btn");
  const googleLabel = document.getElementById("google-btn-label");
  let tokenClient = null;

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  function setGoogleLoading(loading) {
    if (!googleButton || !googleLabel) return;
    googleButton.disabled = loading;
    googleButton.classList.toggle("is-loading", loading);
    googleLabel.textContent = loading ? "Connecting to Google…" : "Continue with Google";
  }

  async function handleGoogleToken(tokenResponse) {
    if (!tokenResponse || tokenResponse.error) {
      setGoogleLoading(false);
      showError(
        tokenResponse && tokenResponse.error_description
          ? tokenResponse.error_description
          : "Google sign-in was cancelled or failed."
      );
      return;
    }
    try {
      const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${tokenResponse.access_token}` }
      });
      if (!response.ok) throw new Error(`Could not load Google profile (${response.status}).`);
      const user = await response.json();
      await loginWithGoogle(user);
      window.location.replace("index.html");
    } catch (googleError) {
      setGoogleLoading(false);
      showError(googleError.message || "Google sign-in failed. Please try again.");
    }
  }

  if (googleButton) {
    googleButton.addEventListener("click", () => {
      error.hidden = true;
      if (window.location.protocol === "file:") {
        showError("Google Sign-In needs a local HTTP server (e.g. VS Code Live Server at http://localhost), not file://.");
        return;
      }
      const clientId = String(window.DARSHAK_GOOGLE_CLIENT_ID || "").trim();
      if (!clientId || clientId.startsWith("YOUR_GOOGLE_CLIENT_ID")) {
        showError("Add your Google OAuth Client ID in js/api.js (DARSHAK_GOOGLE_CLIENT_ID) to open the Google sign-in popup.");
        return;
      }
      if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
        showError("Google Sign-In library is still loading or blocked. Check your internet connection and try again.");
        return;
      }
      setGoogleLoading(true);
      if (!tokenClient) {
        tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: "openid profile email",
          callback: handleGoogleToken,
          error_callback: err => {
            setGoogleLoading(false);
            if (err && err.type === "popup_failed_to_open") {
              showError("Popup blocked by browser. Allow popups for this site and try again.");
            }
          }
        });
      }
      tokenClient.requestAccessToken({ prompt: "select_account" });
    });
  }

  const weatherArt = document.querySelector(".login-weather-art");
  if (weatherArt && window.DarshakCyclone) {
    window.DarshakCyclone.mountCycloneCanvas(weatherArt, {
      theme: "dark",
      size: 270,
      particleCount: 52,
      speed: 0.85,
      className: "cyclone-login-canvas"
    });
  }

  document.getElementById("skip-login").addEventListener("click", async () => {
    try {
      await continueAsGuest();
      window.location.replace("index.html");
    } catch (loginError) {
      showError(loginError.message);
    }
  });
  if (window.lucide && document.querySelector("i[data-lucide]")) window.lucide.createIcons();
})();
