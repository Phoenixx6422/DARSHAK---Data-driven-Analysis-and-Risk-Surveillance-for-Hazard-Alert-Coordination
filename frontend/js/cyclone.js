(() => {
  const spriteCache = {};
  const activeAnimators = new Set();
  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function mulberry32(seed) {
    let t = seed >>> 0;
    return () => {
      t += 0x6d2b79f5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function paintSoftPuff(ctx, x, y, radius, innerColor, outerColor, stretch, angle) {
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    if (stretch && stretch !== 1) ctx.scale(stretch, 1);
    const grad = ctx.createRadialGradient(0, 0, radius * 0.08, 0, 0, radius);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.55, innerColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function buildCloudSprites(theme) {
    if (spriteCache[theme]) return spriteCache[theme];
    const isDark = theme === "dark";
    const rand = mulberry32(isDark ? 918273 : 482719);

    // 1. Outer Satellite Spiral Canopy (512x512)
    const outerCanvas = document.createElement("canvas");
    outerCanvas.width = 512;
    outerCanvas.height = 512;
    const octx = outerCanvas.getContext("2d");
    const cx = 256;
    const cy = 256;

    // Subtle atmospheric trough shadow
    const baseShadow = octx.createRadialGradient(cx, cy, 14, cx, cy, 248);
    baseShadow.addColorStop(0, isDark ? "rgba(18, 48, 82, 0.42)" : "rgba(26, 48, 76, 0.24)");
    baseShadow.addColorStop(0.45, isDark ? "rgba(24, 62, 102, 0.22)" : "rgba(44, 72, 104, 0.14)");
    baseShadow.addColorStop(1, "rgba(24, 62, 102, 0)");
    octx.fillStyle = baseShadow;
    octx.beginPath();
    octx.arc(cx, cy, 248, 0, Math.PI * 2);
    octx.fill();

    // 5 asymmetric logarithmic spiral cloud bands (Northern Hemisphere CCW flow -> CW trailing arms)
    const armConfigs = [
      { baseAngle: 0.2, span: 2.35, density: 95, strength: 1.0, maxR: 228 },
      { baseAngle: Math.PI + 0.35, span: 2.25, density: 90, strength: 0.94, maxR: 222 },
      { baseAngle: 1.85, span: 1.9, density: 68, strength: 0.72, maxR: 205 },
      { baseAngle: 4.9, span: 1.8, density: 62, strength: 0.65, maxR: 198 },
      { baseAngle: 0.95, span: 1.45, density: 44, strength: 0.48, maxR: 175 }
    ];

    armConfigs.forEach(arm => {
      for (let i = 0; i < arm.density; i++) {
        const t = i / arm.density;
        const theta = arm.baseAngle + t * arm.span * Math.PI;
        const r = 22 + (arm.maxR - 22) * Math.pow(t, 1.12);
        const spread = (8 + t * 28) * (rand() - 0.5);
        const px = cx + Math.cos(theta) * (r + spread);
        const py = cy + Math.sin(theta) * (r + spread);

        const fadeOut = Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.92);
        const puffR = (14 + t * 26 + rand() * 14) * (0.75 + 0.35 * arm.strength);
        const alpha = (0.045 + 0.13 * arm.strength * fadeOut) * (0.7 + rand() * 0.5);

        // Under-cloud depth shadow on light map
        if (!isDark) {
          paintSoftPuff(
            octx,
            px + 3,
            py + 4,
            puffR * 1.06,
            `rgba(36, 59, 89, ${(alpha * 0.58).toFixed(3)})`,
            "rgba(36, 59, 89, 0)",
            1.45,
            theta + Math.PI * 0.42
          );
        }

        // Sunlit cloud top
        const cloudColor = isDark
          ? `rgba(225, 243, 255, ${(alpha * 1.08).toFixed(3)})`
          : `rgba(255, 255, 255, ${(alpha * 1.25).toFixed(3)})`;
        const cloudMid = isDark
          ? "rgba(180, 222, 248, 0)"
          : "rgba(235, 244, 252, 0)";
        paintSoftPuff(octx, px, py, puffR, cloudColor, cloudMid, 1.55, theta + Math.PI * 0.42);
      }
    });

    // Delicate cirrus outflow wisps around the outer rim
    octx.lineCap = "round";
    for (let w = 0; w < 42; w++) {
      const startAngle = rand() * Math.PI * 2;
      const r0 = 115 + rand() * 98;
      const arcSpan = 0.25 + rand() * 0.5;
      octx.beginPath();
      for (let s = 0; s <= 12; s++) {
        const frac = s / 12;
        const a = startAngle + frac * arcSpan;
        const rr = r0 + frac * 22;
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (s === 0) octx.moveTo(x, y);
        else octx.lineTo(x, y);
      }
      octx.strokeStyle = isDark
        ? `rgba(210, 238, 255, ${(0.06 + rand() * 0.08).toFixed(3)})`
        : `rgba(255, 255, 255, ${(0.18 + rand() * 0.2).toFixed(3)})`;
      octx.lineWidth = 1.2 + rand() * 2.2;
      octx.stroke();
    }

    // 2. Inner Convective Eyewall + Doppler Radar Core (320x320)
    const innerCanvas = document.createElement("canvas");
    innerCanvas.width = 320;
    innerCanvas.height = 320;
    const ictx = innerCanvas.getContext("2d");
    const icx = 160;
    const icy = 160;

    // Embedded Doppler/IR intensity under-layer in inner rainbands (silky, seamless gradients)
    ictx.save();
    for (let i = 0; i < 220; i++) {
      const t = i / 220;
      const armOffset = (i % 3) * ((Math.PI * 2) / 3);
      const theta = armOffset + t * 2.8 * Math.PI + (rand() - 0.5) * 0.25;
      const r = 18 + 82 * Math.pow(t, 0.9) + (rand() - 0.5) * 8;
      const px = icx + Math.cos(theta) * r;
      const py = icy + Math.sin(theta) * r;
      const rad = 16 + rand() * 16;

      let c0, c1;
      if (r < 34) {
        c0 = isDark ? "rgba(248, 86, 86, 0.13)" : "rgba(223, 56, 62, 0.16)";
        c1 = isDark ? "rgba(248, 86, 86, 0.05)" : "rgba(223, 56, 62, 0.06)";
      } else if (r < 56) {
        c0 = isDark ? "rgba(251, 176, 52, 0.1)" : "rgba(240, 146, 40, 0.12)";
        c1 = isDark ? "rgba(251, 176, 52, 0.035)" : "rgba(240, 146, 40, 0.04)";
      } else {
        c0 = isDark ? "rgba(48, 198, 172, 0.075)" : "rgba(38, 162, 138, 0.09)";
        c1 = isDark ? "rgba(48, 198, 172, 0.025)" : "rgba(38, 162, 138, 0.03)";
      }

      ictx.save();
      ictx.translate(px, py);
      ictx.rotate(theta + Math.PI * 0.46);
      ictx.scale(1.9, 1);
      const grad = ictx.createRadialGradient(0, 0, 0, 0, 0, rad);
      grad.addColorStop(0, c0);
      grad.addColorStop(0.55, c1);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ictx.fillStyle = grad;
      ictx.beginPath();
      ictx.arc(0, 0, rad, 0, Math.PI * 2);
      ictx.fill();
      ictx.restore();
    }
    ictx.restore();

    // Dense bright sunlit eyewall convective cloud collar
    for (let i = 0; i < 150; i++) {
      const theta = (i / 150) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      const r = 18 + rand() * 34;
      const px = icx + Math.cos(theta) * r;
      const py = icy + Math.sin(theta) * r;
      const rad = 12 + rand() * 14;
      if (!isDark) {
        paintSoftPuff(
          ictx,
          px + 1.5,
          py + 2,
          rad,
          "rgba(32, 54, 82, 0.08)",
          "rgba(32, 54, 82, 0)",
          1.7,
          theta + Math.PI * 0.5
        );
      }
      paintSoftPuff(
        ictx,
        px,
        py,
        rad,
        isDark ? "rgba(245, 251, 255, 0.22)" : "rgba(255, 255, 255, 0.32)",
        "rgba(255, 255, 255, 0)",
        1.8,
        theta + Math.PI * 0.5
      );
    }

    // Calm central eye cutout + soft ocean/deep-core fill
    ictx.save();
    ictx.globalCompositeOperation = "destination-out";
    const eyeCut = ictx.createRadialGradient(icx, icy, 2, icx, icy, 15);
    eyeCut.addColorStop(0, "rgba(0,0,0,0.96)");
    eyeCut.addColorStop(0.65, "rgba(0,0,0,0.7)");
    eyeCut.addColorStop(1, "rgba(0,0,0,0)");
    ictx.fillStyle = eyeCut;
    ictx.beginPath();
    ictx.arc(icx, icy, 15, 0, Math.PI * 2);
    ictx.fill();
    ictx.restore();

    const eyeGlow = ictx.createRadialGradient(icx, icy, 1, icx, icy, 17);
    eyeGlow.addColorStop(0, isDark ? "rgba(11, 31, 56, 0.92)" : "rgba(19, 44, 74, 0.78)");
    eyeGlow.addColorStop(0.62, isDark ? "rgba(22, 64, 102, 0.45)" : "rgba(32, 66, 104, 0.35)");
    eyeGlow.addColorStop(1, "rgba(32, 66, 104, 0)");
    ictx.fillStyle = eyeGlow;
    ictx.beginPath();
    ictx.arc(icx, icy, 17, 0, Math.PI * 2);
    ictx.fill();

    spriteCache[theme] = { outerCanvas, innerCanvas };
    return spriteCache[theme];
  }

  function createParticles(count) {
    const rand = mulberry32(73915);
    const particles = [];
    for (let i = 0; i < count; i++) {
      particles.push({
        angle: rand() * Math.PI * 2,
        rNorm: 0.16 + rand() * 0.78,
        speedScale: 0.8 + rand() * 0.55,
        life: rand(),
        maxLife: 0.75 + rand() * 0.75
      });
    }
    return particles;
  }

  function createCycloneAnimator(canvas, options = {}) {
    const theme = options.theme || "map";
    const particleCount = options.particleCount != null ? options.particleCount : 58;
    const speed = options.speed != null ? options.speed : 1;
    const sprites = buildCloudSprites(theme);
    const particles = createParticles(particleCount);
    const isDark = theme === "dark";

    let rafId = null;
    let lastTime = 0;
    let outerAngle = -0.35;
    let innerAngle = 0.2;
    let isVisible = true;
    let isDestroyed = false;

    function drawFrame(dt) {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const width = canvas.width;
      const height = canvas.height;
      if (!width || !height) return;

      const cx = width * 0.5;
      const cy = height * 0.5;
      const size = Math.min(width, height);

      ctx.clearRect(0, 0, width, height);

      if (dt > 0) {
        outerAngle -= dt * 0.16 * speed;
        innerAngle -= dt * 0.34 * speed;
      }

      // Draw outer spiral cloud shield
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(outerAngle);
      ctx.drawImage(sprites.outerCanvas, -size * 0.5, -size * 0.5, size, size);
      ctx.restore();

      // Draw faster inner convective eyewall + radar core
      const innerSize = size * 0.64;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(innerAngle);
      ctx.drawImage(sprites.innerCanvas, -innerSize * 0.5, -innerSize * 0.5, innerSize, innerSize);
      ctx.restore();

      // Animated spiraling wind streamlines (MSN / Windy style)
      if (particleCount > 0) {
        const maxR = size * 0.45;
        ctx.lineCap = "round";
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const prevAngle = p.angle;
          const prevRNorm = p.rNorm;

          if (dt > 0) {
            const angVel = (0.52 / Math.pow(Math.max(0.16, p.rNorm), 0.62)) * p.speedScale * speed;
            p.angle -= angVel * dt;
            p.rNorm -= 0.095 * p.speedScale * speed * dt;
            p.life += dt;
            if (p.rNorm < 0.13 || p.life > p.maxLife) {
              p.rNorm = 0.68 + ((i * 37) % 26) * 0.01;
              p.life = 0;
              continue;
            }
          }

          const alphaEnv = Math.sin(Math.min(1, p.life / p.maxLife) * Math.PI);
          const alpha = alphaEnv * (isDark ? 0.58 : 0.48);
          if (alpha <= 0.02) continue;

          const r1 = prevRNorm * maxR;
          const r2 = p.rNorm * maxR;
          const x1 = cx + Math.cos(prevAngle) * r1;
          const y1 = cy + Math.sin(prevAngle) * r1;
          const x2 = cx + Math.cos(p.angle) * r2;
          const y2 = cy + Math.sin(p.angle) * r2;

          ctx.strokeStyle = isDark
            ? `rgba(173, 229, 255, ${alpha.toFixed(3)})`
            : (p.rNorm < 0.34
              ? `rgba(255, 255, 255, ${(alpha * 1.15).toFixed(3)})`
              : `rgba(56, 118, 178, ${(alpha * 0.85).toFixed(3)})`);
          ctx.lineWidth = Math.max(1, size * 0.0058);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    }

    function tick(now) {
      if (isDestroyed || !isVisible || document.hidden || prefersReducedMotion()) {
        rafId = null;
        return;
      }
      const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
      lastTime = now;
      drawFrame(dt);
      rafId = window.requestAnimationFrame(tick);
    }

    function start() {
      if (isDestroyed) return;
      drawFrame(0);
      if (prefersReducedMotion() || document.hidden || !isVisible) return;
      if (!rafId) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function stop() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    let observer = null;
    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver(entries => {
        isVisible = entries.some(entry => entry.isIntersecting);
        if (isVisible) start();
        else stop();
      }, { threshold: 0.01 });
      observer.observe(canvas);
    }

    const api = {
      start,
      stop,
      redraw: () => drawFrame(0),
      destroy: () => {
        isDestroyed = true;
        stop();
        if (observer) observer.disconnect();
        activeAnimators.delete(api);
      }
    };

    activeAnimators.add(api);
    start();
    return api;
  }

  document.addEventListener("visibilitychange", () => {
    activeAnimators.forEach(animator => {
      if (document.hidden) animator.stop();
      else animator.start();
    });
  });

  function mountCycloneCanvas(container, options = {}) {
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    const cssSize = options.size || Math.max(120, Math.round(Math.min(rect.width || 160, rect.height || 160)));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement("canvas");
    canvas.className = options.className || "cyclone-canvas";
    canvas.style.width = `${cssSize}px`;
    canvas.style.height = `${cssSize}px`;
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
    canvas.setAttribute("aria-hidden", "true");
    container.innerHTML = "";
    container.appendChild(canvas);
    return createCycloneAnimator(canvas, options);
  }

  function createLeafletCycloneLayer(center, options = {}) {
    if (!window.L) return null;
    const latRadius = options.latRadius || 3.4;
    const lngRadius = options.lngRadius || 3.6;
    const bounds = L.latLngBounds(
      [center[0] - latRadius, center[1] - lngRadius],
      [center[0] + latRadius, center[1] + lngRadius]
    );

    const CycloneOverlay = L.Layer.extend({
      onAdd(map) {
        this._map = map;
        if (!this._canvas) {
          this._canvas = L.DomUtil.create("canvas", "leaflet-cyclone-canvas leaflet-zoom-animated");
          this._canvas.style.pointerEvents = "none";
        }
        const pane = map.getPane(options.pane || "overlayPane");
        pane.appendChild(this._canvas);
        map.on("viewreset zoom zoomend moveend", this._reset, this);
        if (map.options.zoomAnimation && L.Browser.any3d) {
          map.on("zoomanim", this._animateZoom, this);
        }
        this._reset();
        this._animator = createCycloneAnimator(this._canvas, {
          theme: "map",
          particleCount: options.particleCount != null ? options.particleCount : 56,
          speed: options.speed != null ? options.speed : 1
        });
      },

      onRemove(map) {
        if (this._animator) {
          this._animator.destroy();
          this._animator = null;
        }
        L.DomUtil.remove(this._canvas);
        map.off("viewreset zoom zoomend moveend", this._reset, this);
        map.off("zoomanim", this._animateZoom, this);
      },

      _animateZoom(event) {
        const scale = this._map.getZoomScale(event.zoom);
        const offset = this._map._latLngBoundsToNewLayerBounds(bounds, event.zoom, event.center).min;
        L.DomUtil.setTransform(this._canvas, offset, scale);
      },

      _reset() {
        if (!this._map || !this._canvas) return;
        const topLeft = this._map.latLngToLayerPoint(bounds.getNorthWest());
        const bottomRight = this._map.latLngToLayerPoint(bounds.getSouthEast());
        const size = bottomRight.subtract(topLeft);
        L.DomUtil.setPosition(this._canvas, topLeft);
        this._canvas.style.width = `${size.x}px`;
        this._canvas.style.height = `${size.y}px`;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.min(640, Math.max(120, Math.round(size.x * dpr)));
        const targetH = Math.min(640, Math.max(120, Math.round(size.y * dpr)));
        if (this._canvas.width !== targetW || this._canvas.height !== targetH) {
          this._canvas.width = targetW;
          this._canvas.height = targetH;
          if (this._animator) this._animator.redraw();
        }
      }
    });

    return new CycloneOverlay();
  }

  window.DarshakCyclone = {
    mountCycloneCanvas,
    createLeafletCycloneLayer
  };
})();
