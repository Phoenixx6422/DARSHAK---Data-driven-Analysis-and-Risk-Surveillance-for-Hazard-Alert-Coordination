/**
 * @jest-environment jsdom
 */

/*
 * Unit tests for cyclone-layer.js (Cyclone Akvan drawing and bounding helpers)
 * Verifies track coordinate boundaries, map framing math, and DOM popups.
 */

const fs = require("fs");
const path = require("path");

// Mock Leaflet
const mockGroup = {
  addLayer: jest.fn(),
  addTo: jest.fn().mockReturnThis()
};

global.L = {
  latLngBounds: jest.fn(points => ({
    points,
    isValid: () => points && points.length > 0,
    getCenter: () => [points[0][0], points[0][1]]
  })),
  polyline: jest.fn(() => ({
    bindPopup: jest.fn().mockReturnThis(),
    addTo: jest.fn().mockReturnThis()
  })),
  circleMarker: jest.fn(() => ({
    bindPopup: jest.fn().mockReturnThis(),
    addTo: jest.fn().mockReturnThis()
  })),
  marker: jest.fn(() => ({
    bindPopup: jest.fn().mockReturnThis(),
    addTo: jest.fn().mockReturnThis()
  })),
  polygon: jest.fn(() => ({
    bindPopup: jest.fn().mockReturnThis(),
    addTo: jest.fn().mockReturnThis()
  })),
  divIcon: jest.fn(opts => opts)
};

// Load helper functions
const utils = require("../js/utils");
global.escapeHtml = utils.escapeHtml;

// Load cyclone-layer.js
const cycloneLayerCode = fs.readFileSync(path.join(__dirname, "..", "js", "cyclone-layer.js"), "utf8");
eval(cycloneLayerCode);

const mockTrack = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "data", "mock", "cyclone-track.json"), "utf8")
);

describe("Cyclone Akvan Layer Drawing Unit Tests", () => {
  test("cycloneBounds calculates bounding box covering observed and landfall points", () => {
    const bounds = cycloneBounds(mockTrack);
    expect(bounds.isValid()).toBe(true);
    expect(bounds.points.length).toBeGreaterThanOrEqual(10);
  });

  test("addCycloneTrack attaches polyline and circleMarker layers to Leaflet group", () => {
    const group = { ...mockGroup, addTo: jest.fn().mockReturnThis() };
    addCycloneTrack(group, mockTrack);

    expect(L.polyline).toHaveBeenCalled();
    expect(L.circleMarker).toHaveBeenCalled();
    expect(L.marker).toHaveBeenCalledWith(
      [mockTrack.landfall.point.lat, mockTrack.landfall.point.lng],
      expect.anything()
    );
  });

  test("addCycloneMarker attaches storm marker on current observed coordinate", () => {
    const group = { ...mockGroup, addTo: jest.fn().mockReturnThis() };
    addCycloneMarker(group, mockTrack);

    expect(L.marker).toHaveBeenCalledWith(
      [mockTrack.current.lat, mockTrack.current.lng],
      expect.anything()
    );
  });

  test("addSurgeZone attaches inundation polygon to Leaflet group", () => {
    const group = { ...mockGroup, addTo: jest.fn().mockReturnThis() };
    addSurgeZone(group, mockTrack);

    expect(L.polygon).toHaveBeenCalledWith(
      mockTrack.surge.polygon,
      expect.anything()
    );
  });
});
