/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "file:///C:/aegis/index.html"}
 */

/*
 * Branch test: when a page is opened by double-clicking index.html (file://),
 * browsers block fetch() for local files, so api.js must use its built-in
 * fallback data instead of calling fetch at all.
 */

const fs = require("fs");
const path = require("path");

describe("api.js when opened from file:// (branch: built-in fallback data)", () => {
  beforeEach(() => {
    jest.resetModules();
    global.fetch = jest.fn();
  });

  test("the page is running under file:// in this test", () => {
    expect(window.location.protocol).toBe("file:");
  });

  test("getActiveAlert uses the built-in fallback and never calls fetch", async () => {
    const api = require("../js/api");
    const alert = await api.getActiveAlert();
    expect(alert.title).toBe("Cyclone Akvan heads for the Andhra Pradesh coast");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("the fallback weather data matches data/mock/weather.json (no drift)", async () => {
    const api = require("../js/api");
    const fromFile = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "data", "mock", "weather.json"), "utf8")
    );
    expect(await api.getWeather(26.8, 80.9)).toEqual(fromFile);
  });
});

describe("api.js fallback data matches data/mock files (no drift)", () => {
  function readMock(file) {
    return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "mock", file), "utf8"));
  }

  test("every fallback dataset equals its JSON file, and fetch is never used", async () => {
    const api = require("../js/api");
    expect(await api.getActiveAlert()).toEqual(readMock("alerts.json"));
    expect(await api.getWeather(26.8, 80.9)).toEqual(readMock("weather.json"));
    expect(await api.getNews()).toEqual(readMock("news.json").items);
    expect((await api.getRiskZones("Risk Zones")).zones).toEqual(readMock("risk-zones.json").zones);
    expect(await api.getCycloneTrack()).toEqual(readMock("cyclone-track.json"));
    const live = readMock("live-data.json");
    for (const layer of Object.keys(live)) {
      expect(await api.getLiveData(layer)).toEqual(live[layer]);
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
