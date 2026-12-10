/*
 * Cyclone Akvan drawing helpers, shared by the risk map (map.js) and the home
 * mini map (home.js). Each function takes the track object from getCycloneTrack()
 * (data/mock/cyclone-track.json) and a Leaflet layer group.
 *
 * Leaflet must be loaded first; escapeHtml() comes from utils.js.
 *
 * Map key: the solid line is the observed track (IMD). The dashed line and dots
 * are a schematic path, because IMD gives the direction and landfall window,
 * not every point. The wide translucent line along the coast is the landfall window.
 */

const cycloneColors = { observed: "#ff3b5c", path: "#fbbf24", window: "#fb923c", surge: "#38bdf8" };

/** Bounds containing every point of the track, used to frame the map. */
function cycloneBounds(track) {
  const points = [
    ...track.observed.map(point => [point.lat, point.lng]),
    [track.current.lat, track.current.lng],
    ...track.path.map(point => [point.lat, point.lng]),
    [track.landfall.point.lat, track.landfall.point.lng],
    ...track.landfall.coastline
  ];
  return L.latLngBounds(points);
}

/** Observed track, schematic forecast path, landfall window and landfall marker. */
function addCycloneTrack(group, track) {
  if (!track) return;

  const observedLines = track.observed.map(point => `${escapeHtml(point.time)}: ${escapeHtml(point.category)}`).join("<br>");
  L.polyline(track.observed.map(point => [point.lat, point.lng]), {
    color: cycloneColors.observed, weight: 3, opacity: .9
  }).bindPopup(`<div class="zone-popup"><strong>Observed track (IMD)</strong><span>${observedLines}</span></div>`).addTo(group);

  const pathPoints = [
    [track.current.lat, track.current.lng],
    ...track.path.map(point => [point.lat, point.lng]),
    [track.landfall.point.lat, track.landfall.point.lng]
  ];
  L.polyline(pathPoints, { color: cycloneColors.path, weight: 3, opacity: .85, dashArray: "7 7" })
    .bindPopup(`<div class="zone-popup"><strong>Expected path (approximate)</strong><span>${escapeHtml(track.pathNote)}</span></div>`)
    .addTo(group);

  L.polyline(track.landfall.coastline, { color: cycloneColors.window, weight: 10, opacity: .4, lineCap: "round" })
    .bindPopup(`<div class="zone-popup"><strong>Landfall window</strong><span>${escapeHtml(track.landfall.window)}</span><br><span>${escapeHtml(track.landfall.time)}</span></div>`)
    .addTo(group);

  track.path.forEach(point => {
    const winds = point.wind ? `<br><span>Winds ${escapeHtml(point.wind)}, gusts ${escapeHtml(point.gust)}</span>` : "";
    L.circleMarker([point.lat, point.lng], { radius: 5, color: "#fff", weight: 2, fillColor: cycloneColors.path, fillOpacity: 1 })
      .bindTooltip(`<strong>${escapeHtml(point.time)}</strong><br>${escapeHtml(point.category)}${winds}`, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
      .bindPopup(`<div class="zone-popup"><strong>${escapeHtml(point.time)}</strong><br><span>${escapeHtml(point.category)}</span>${winds}<br><span>Schematic position</span></div>`)
      .addTo(group);
  });

  L.marker([track.landfall.point.lat, track.landfall.point.lng], {
    icon: L.divIcon({ className: "landfall-div-icon", html: '<div class="landfall-marker"><i data-lucide="flag"></i></div>' })
  }).bindTooltip(`<strong>Expected Landfall</strong><br>${escapeHtml(track.landfall.time)}<br>Winds ${escapeHtml(track.landfall.wind)}, gusts ${escapeHtml(track.landfall.gust)}`, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
    .bindPopup(`<div class="zone-popup"><strong>Expected landfall</strong><br><span>${escapeHtml(track.landfall.time)}</span><br><span>Winds ${escapeHtml(track.landfall.wind)}, gusts ${escapeHtml(track.landfall.gust)}</span></div>`)
    .addTo(group);
}

/** Storm marker at the latest IMD position. The arrow shows the direction of motion. */
function addCycloneMarker(group, track) {
  if (!track) return;
  const { current } = track;
  const bearing = Number(current.bearingDeg) || 0;
  L.marker([current.lat, current.lng], {
    icon: L.divIcon({
      className: "cyclone-div-icon",
      html: `<div class="cyclone-marker"><i data-lucide="tornado"></i></div><span class="motion-dir" style="transform: rotate(${bearing}deg)"><span class="motion-arrow"></span></span>`
    }),
    zIndexOffset: 500
  }).bindTooltip(`<strong>Cyclone ${escapeHtml(track.name)}</strong><br>${escapeHtml(current.category)}, ${escapeHtml(current.windRange)}<br>Moving ${escapeHtml(current.motion)}`, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
    .bindPopup(`<div class="zone-popup"><strong>Cyclone ${escapeHtml(track.name)}</strong><br><span>${escapeHtml(current.category)}, ${escapeHtml(current.windRange)}</span><br><span>Moving ${escapeHtml(current.motion)}</span><br><span>${escapeHtml(current.distances)}</span><br><span>IMD position: ${escapeHtml(current.time)}</span></div>`)
    .addTo(group);
}

/** Approximate storm-surge area along the coast. */
function addSurgeZone(group, track) {
  if (!track) return;
  L.polygon(track.surge.polygon, {
    color: cycloneColors.surge, fillColor: cycloneColors.surge, weight: 2, fillOpacity: .38
  }).bindTooltip(`<strong>Storm Surge Watch</strong><br>${escapeHtml(track.surge.height)} · ${escapeHtml(track.surge.districts)}`, { sticky: true, direction: "top", className: "glass-stat-tooltip" })
    .bindPopup(`<div class="zone-popup"><strong>Storm surge (approximate area)</strong><br><span>${escapeHtml(track.surge.height)}</span><br><span>${escapeHtml(track.surge.districts)}</span></div>`)
    .addTo(group);
}
