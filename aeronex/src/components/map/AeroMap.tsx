"use client";
import type * as GeoJSON from "geojson";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as MlMap, GeoJSONSource, StyleSpecification, MapMouseEvent } from "maplibre-gl";
import type { RoutePoint } from "@/lib/route/types";
import { densify } from "@/lib/calc/geo";
import { api } from "@/lib/client";

export interface MapLayers {
  airports: boolean; navaids: boolean; fixes: boolean; airways: boolean;
  sigmets: boolean; winds: boolean; radar: boolean; routeLabels: boolean;
}
export const DEFAULT_LAYERS: MapLayers = { airports: true, navaids: true, fixes: false, airways: false, sigmets: false, winds: false, radar: false, routeLabels: true };

export interface MapStatus { loading: boolean; errors: string[]; stamps: { label: string; source: string; time: string | null }[]; }

interface Props {
  route?: RoutePoint[] | null;
  alternate?: RoutePoint[] | null;
  layers?: MapLayers;
  windFl?: number;
  aircraft?: { lat: number; lon: number; track: number | null; live: boolean } | null;
  basemap?: "aeronex" | "openfreemap";
  className?: string;
  fitKey?: string;
  center?: [number, number];
  zoom?: number;
  onStatus?: (s: MapStatus) => void;
  interactive?: boolean;
}

const OFM_STYLE = "https://tiles.openfreemap.org/styles/dark";
const MAGENTA = "#e879f9";

function graticule() {
  const f: GeoJSON.Feature[] = [];
  for (let lon = -180; lon <= 180; lon += 10) f.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: Array.from({ length: 37 }, (_, i) => [lon, -90 + i * 5]) } });
  for (let lat = -80; lat <= 80; lat += 10) f.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]) } });
  return { type: "FeatureCollection", features: f } as GeoJSON.FeatureCollection;
}

const BASE_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "/fonts/{fontstack}/{range}.pbf",
  sources: {
    land: { type: "geojson", data: "/geo/land.geojson", attribution: "Natural Earth (public domain)" },
    borders: { type: "geojson", data: "/geo/countries.geojson" },
    graticule: { type: "geojson", data: graticule() },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#050c18" } },
    { id: "grat", type: "line", source: "graticule", paint: { "line-color": "#13233a", "line-width": 0.6 } },
    { id: "land", type: "fill", source: "land", paint: { "fill-color": "#0c1828" } },
    { id: "land-line", type: "line", source: "land", paint: { "line-color": "#21405f", "line-width": 0.8 } },
    { id: "borders", type: "line", source: "borders", paint: { "line-color": "#2a4566", "line-width": 0.6, "line-dasharray": [3, 2] } },
  ],
};

const FONT = ["Noto Sans Regular"];
const empty = (): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features: [] });

function arrowImage(size = 32) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.lineWidth = 2.4;
  g.beginPath(); g.moveTo(size / 2, size - 4); g.lineTo(size / 2, 7); g.stroke();
  g.beginPath(); g.moveTo(size / 2, 2); g.lineTo(size / 2 - 6, 11); g.lineTo(size / 2 + 6, 11); g.closePath(); g.fill();
  return g.getImageData(0, 0, size, size);
}
function planeImage(size = 40) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.translate(size / 2, size / 2); g.scale(size / 32, size / 32);
  const p = new Path2D("M0 -14 L2.2 -5 L13 1.5 L13 4 L2.2 1 L1.6 9 L5 11.5 L5 13.5 L0 12 L-5 13.5 L-5 11.5 L-1.6 9 L-2.2 1 L-13 4 L-13 1.5 L-2.2 -5 Z");
  g.fill(p);
  return g.getImageData(0, 0, size, size);
}
function vorImage(size = 22) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!; g.strokeStyle = "#fff"; g.lineWidth = 1.6; g.beginPath();
  for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; const x = size / 2 + 8 * Math.cos(a), y = size / 2 + 8 * Math.sin(a); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
  g.closePath(); g.stroke(); g.fillStyle = "#fff"; g.beginPath(); g.arc(size / 2, size / 2, 1.8, 0, Math.PI * 2); g.fill();
  return g.getImageData(0, 0, size, size);
}
function triImage(size = 16) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!; g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(size / 2, 2); g.lineTo(size - 2, size - 3); g.lineTo(2, size - 3); g.closePath(); g.stroke();
  return g.getImageData(0, 0, size, size);
}

function routeFC(points: RoutePoint[] | null | undefined) {
  if (!points || points.length < 2) return { line: empty(), pts: empty() };
  const coords: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const seg = densify(points[i], points[i + 1], 40);
    // unwrap longitudes so the line crosses the antimeridian correctly
    for (const p of seg.slice(i === 0 ? 0 : 1)) {
      let lon = p.lon;
      if (coords.length) { const prev = coords[coords.length - 1][0]; while (lon - prev > 180) lon -= 360; while (lon - prev < -180) lon += 360; }
      coords.push([lon, p.lat]);
    }
  }
  return {
    line: { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }] } as GeoJSON.FeatureCollection,
    pts: { type: "FeatureCollection", features: points.map((p, i) => ({ type: "Feature", properties: { ident: p.ident, kind: p.kind, via: p.via, seg: p.segment, alt: p.altConstraint ?? "", end: i === 0 || i === points.length - 1 ? 1 : 0, name: p.name ?? "" }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })) } as GeoJSON.FeatureCollection,
  };
}

const WORKER_URL = "/vendor/maplibre-gl-worker.mjs";

export function AeroMap({ route, alternate, layers = DEFAULT_LAYERS, windFl = 350, aircraft, basemap = "aeronex", className, fitKey, center, zoom, onStatus, interactive = true }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(0);
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const status = useRef<MapStatus>({ loading: false, errors: [], stamps: [] });
  const emit = (patch: Partial<MapStatus>) => { status.current = { ...status.current, ...patch }; onStatus?.(status.current); };

  // ---- create map
  useEffect(() => {
    let disposed = false;
    let map: MlMap;
    (async () => {
      const ml = await import("maplibre-gl");
      if (disposed || !ref.current) return;
      if (ml.getWorkerUrl?.() !== WORKER_URL) ml.setWorkerUrl(WORKER_URL); // served from public/vendor (see scripts/copy-maplibre-worker.mjs)
      map = new ml.Map({
        container: ref.current, style: basemap === "openfreemap" ? OFM_STYLE : BASE_STYLE,
        center: center ?? [20, 10], zoom: zoom ?? 1.6, attributionControl: { compact: true }, interactive, dragRotate: false, pitchWithRotate: false,
        renderWorldCopies: true, maxZoom: 14,
      });
      mapRef.current = map;
      if (interactive) {
        map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
        map.addControl(new ml.ScaleControl({ unit: "nautical" }), "bottom-left");
      }
      let fellBack = false;
      map.on("error", (e) => {
        if (!map.isStyleLoaded() && basemap === "openfreemap" && !fellBack) { fellBack = true; map.setStyle(BASE_STYLE); emit({ errors: ["OpenFreeMap basemap unavailable — using offline AERONEX basemap."] }); }
        else if ((e.error as Error)?.message && !/Failed to fetch|AbortError/.test((e.error as Error).message)) console.warn("map:", (e.error as Error).message);
      });
      map.on("style.load", () => {
        if (!map.getStyle().glyphs) map.setGlyphs("/fonts/{fontstack}/{range}.pbf");
        installOverlays(map);
        setReady((r) => r + 1);
      });
      map.on("click", (e) => onClick(map, e, ml));
      for (const id of ["apt-dot", "nav-sym", "fix-sym", "rte-pts", "sigmet-fill", "awy-line", "wind-sym"]) {
        map.on("mouseenter", id, () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", id, () => { map.getCanvas().style.cursor = ""; });
      }
    })();
    return () => { disposed = true; mapRef.current?.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap]);

  // ---- route data
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const r = routeFC(route), a = routeFC(alternate);
    (map.getSource("route-line") as GeoJSONSource)?.setData(r.line);
    (map.getSource("route-pts") as GeoJSONSource)?.setData(r.pts);
    (map.getSource("alt-line") as GeoJSONSource)?.setData(a.line);
    (map.getSource("alt-pts") as GeoJSONSource)?.setData(a.pts);
  }, [route, alternate, ready]);

  // ---- fit to route
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !route || route.length < 2) return;
    const coords = routeFC([...route, ...(alternate ?? [])]).line.features[0];
    const cs = (coords?.geometry as GeoJSON.LineString)?.coordinates ?? [];
    if (!cs.length) return;
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const [x, y] of cs) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    map.fitBounds([[w, s], [e, n]], { padding: 60, duration: 600, maxZoom: 9 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, ready]);

  // ---- aircraft
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource("aircraft") as GeoJSONSource)?.setData(aircraft ? { type: "FeatureCollection", features: [{ type: "Feature", properties: { track: aircraft.track ?? 0, live: aircraft.live ? 1 : 0 }, geometry: { type: "Point", coordinates: [aircraft.lon, aircraft.lat] } }] } : empty());
  }, [aircraft, ready]);

  // ---- layer visibility + data loading on move
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const vis = (ids: string[], on: boolean) => ids.forEach((id) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", on ? "visible" : "none"));
    vis(["apt-dot", "apt-label"], layers.airports);
    vis(["nav-sym", "nav-label"], layers.navaids);
    vis(["fix-sym", "fix-label"], layers.fixes);
    vis(["awy-line", "awy-label"], layers.airways);
    vis(["sigmet-fill", "sigmet-line"], layers.sigmets);
    vis(["wind-sym"], layers.winds);
    vis(["radar"], layers.radar);
    vis(["rte-label", "alt-label"], layers.routeLabels);
    let timer: ReturnType<typeof setTimeout>;
    const load = () => { clearTimeout(timer); timer = setTimeout(() => loadData(map), 250); };
    map.on("moveend", load);
    load();
    if (layers.sigmets) loadSigmets(map);
    if (layers.radar) loadRadar(map);
    return () => { map.off("moveend", load); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, layers.airports, layers.navaids, layers.fixes, layers.airways, layers.sigmets, layers.winds, layers.radar, layers.routeLabels, windFl]);

  async function loadData(map: MlMap) {
    const L = layersRef.current;
    const b = map.getBounds();
    const z = map.getZoom();
    const want = ["airports", "navaids", "fixes", "airways"].filter((k) => L[k as keyof MapLayers]);
    let west = b.getWest(), east = b.getEast();
    if (east - west >= 360) { west = -180; east = 180; }
    const norm = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;
    const q = `west=${norm(west).toFixed(3)}&east=${norm(east).toFixed(3)}&south=${Math.max(-90, b.getSouth()).toFixed(3)}&north=${Math.min(90, b.getNorth()).toFixed(3)}`;
    emit({ loading: true });
    const errors: string[] = [];
    if (want.length) {
      try {
        const d = await api<Record<string, Record<string, unknown>[]>>(`/api/map?${q}&zoom=${z.toFixed(1)}&layers=${want.join(",")}`);
        const pt = (rows: Record<string, unknown>[] | undefined) => ({ type: "FeatureCollection", features: (rows ?? []).map((r) => ({ type: "Feature", properties: r, geometry: { type: "Point", coordinates: [r.lon as number, r.lat as number] } })) }) as GeoJSON.FeatureCollection;
        (map.getSource("airports") as GeoJSONSource)?.setData(pt(d.airports));
        (map.getSource("navaids") as GeoJSONSource)?.setData(pt(d.navaids));
        (map.getSource("fixes") as GeoJSONSource)?.setData(pt(d.fixes));
        (map.getSource("airways") as GeoJSONSource)?.setData({ type: "FeatureCollection", features: (d.airways ?? []).map((r) => ({ type: "Feature", properties: { airway: r.airway, level: r.level, from: r.from_ident, to: r.to_ident, dir: r.direction }, geometry: { type: "LineString", coordinates: [[r.from_lon as number, r.from_lat as number], [r.to_lon as number, r.to_lat as number]] } })) });
      } catch (e) { errors.push(`Map data: ${(e as Error).message}`); }
    }
    if (L.winds) {
      try {
        const w = await api<{ winds: { lat: number; lon: number; fromDeg: number; speedKt: number; tempC: number; validTime: string }[]; source: string; fetchedAt: string }>(`/api/weather/winds?fl=${windFl}&${q}`);
        (map.getSource("winds") as GeoJSONSource)?.setData({ type: "FeatureCollection", features: w.winds.map((x) => ({ type: "Feature", properties: { rot: (x.fromDeg + 180) % 360, spd: Math.round(x.speedKt), from: Math.round(x.fromDeg), t: Math.round(x.tempC), label: `${Math.round(x.speedKt)}`, valid: x.validTime }, geometry: { type: "Point", coordinates: [x.lon, x.lat] } })) });
        upsertStamp("Winds aloft FL" + windFl, w.source, w.winds[0]?.validTime ?? null);
      } catch (e) { errors.push(`Winds aloft unavailable: ${(e as Error).message}`); }
    }
    emit({ loading: false, errors });
  }
  function upsertStamp(label: string, source: string, time: string | null) {
    const stamps = status.current.stamps.filter((s) => s.label !== label).concat({ label, source, time });
    emit({ stamps });
  }
  async function loadSigmets(map: MlMap) {
    try {
      const d = await api<{ sigmets: { id: string; kind: string; hazard: string; qualifier: string | null; fir: string | null; validFrom: string | null; validTo: string | null; baseFt: number | null; topFt: number | null; raw: string; coords: [number, number][] }[]; source: string; fetchedAt: string }>("/api/weather/sigmets");
      (map.getSource("sigmets") as GeoJSONSource)?.setData({ type: "FeatureCollection", features: d.sigmets.filter((s) => s.coords.length >= 3).map((s) => ({ type: "Feature", properties: { ...s, coords: undefined }, geometry: { type: "Polygon", coordinates: [[...s.coords, s.coords[0]]] } })) });
      upsertStamp("SIGMET/AIRMET", d.source, d.fetchedAt);
    } catch (e) { emit({ errors: [...status.current.errors, `SIGMETs unavailable: ${(e as Error).message}`] }); }
  }
  async function loadRadar(map: MlMap) {
    try {
      const r = await fetch("https://api.rainviewer.com/public/weather-maps.json");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const last = j.radar?.past?.[j.radar.past.length - 1];
      if (!last) throw new Error("no frames");
      if (map.getLayer("radar")) map.removeLayer("radar");
      if (map.getSource("radar")) map.removeSource("radar");
      map.addSource("radar", { type: "raster", tiles: [`${j.host}${last.path}/256/{z}/{x}/{y}/2/1_1.png`], tileSize: 256, maxzoom: 7, attribution: "Radar © RainViewer" });
      map.addLayer({ id: "radar", type: "raster", source: "radar", paint: { "raster-opacity": 0.7 } }, map.getLayer("sigmet-fill") ? "sigmet-fill" : undefined);
      upsertStamp("Radar", "RainViewer", new Date(last.time * 1000).toISOString());
    } catch (e) { emit({ errors: [...status.current.errors, `Radar unavailable: ${(e as Error).message}`] }); }
  }

  // MapLibre's own (unlayered) CSS sets position:relative on the map element, which overrides
  // Tailwind's layered utilities — so size the wrapper and pin the map element with inline styles.
  return (
    <div className={className ?? "h-[600px] w-full"} style={{ position: className?.includes("absolute") ? "absolute" : "relative" }}>
      <div ref={ref} style={{ position: "absolute", inset: 0, borderRadius: "inherit" }} />
    </div>
  );
}

function installOverlays(map: MlMap) {
  const src = (id: string) => { if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: empty() }); };
  ["airports", "navaids", "fixes", "airways", "sigmets", "winds", "route-line", "route-pts", "alt-line", "alt-pts", "aircraft"].forEach(src);
  if (!map.hasImage("arrow")) map.addImage("arrow", arrowImage(), { sdf: true });
  if (!map.hasImage("plane")) map.addImage("plane", planeImage(), { sdf: true });
  if (!map.hasImage("vor")) map.addImage("vor", vorImage(), { sdf: true });
  if (!map.hasImage("tri")) map.addImage("tri", triImage(), { sdf: true });
  const add = (l: Parameters<MlMap["addLayer"]>[0]) => { if (!map.getLayer(l.id)) map.addLayer(l); };
  add({ id: "sigmet-fill", type: "fill", source: "sigmets", layout: { visibility: "none" }, paint: { "fill-color": ["match", ["get", "hazard"], "TS", "#f87171", "CONVECTIVE", "#f87171", "TURB", "#fbbf24", "ICE", "#60a5fa", "VA", "#e879f9", "TC", "#fb923c", "#a3a3a3"], "fill-opacity": 0.16 } });
  add({ id: "sigmet-line", type: "line", source: "sigmets", layout: { visibility: "none" }, paint: { "line-color": ["match", ["get", "hazard"], "TS", "#f87171", "CONVECTIVE", "#f87171", "TURB", "#fbbf24", "ICE", "#60a5fa", "VA", "#e879f9", "TC", "#fb923c", "#a3a3a3"], "line-width": 1.2 } });
  add({ id: "awy-line", type: "line", source: "airways", layout: { visibility: "none" }, paint: { "line-color": ["match", ["get", "level"], "H", "#2f6f8f", "#3c5f45"], "line-width": 0.8, "line-opacity": 0.8 } });
  add({ id: "awy-label", type: "symbol", source: "airways", minzoom: 6, layout: { visibility: "none", "symbol-placement": "line-center", "text-field": ["get", "airway"], "text-font": FONT, "text-size": 9.5 }, paint: { "text-color": "#7fb7d4", "text-halo-color": "#050c18", "text-halo-width": 1.5 } });
  add({ id: "fix-sym", type: "symbol", source: "fixes", layout: { "icon-image": "tri", "icon-size": 0.6, "icon-allow-overlap": true }, paint: { "icon-color": "#7fa6c9" } });
  add({ id: "fix-label", type: "symbol", source: "fixes", minzoom: 8, layout: { "text-field": ["get", "ident"], "text-font": FONT, "text-size": 9, "text-offset": [0, 0.9], "text-anchor": "top" }, paint: { "text-color": "#7fa6c9", "text-halo-color": "#050c18", "text-halo-width": 1.2 } });
  add({ id: "nav-sym", type: "symbol", source: "navaids", layout: { "icon-image": ["case", ["in", "NDB", ["get", "kind"]], "tri", "vor"], "icon-size": 0.8, "icon-allow-overlap": true }, paint: { "icon-color": ["case", ["in", "NDB", ["get", "kind"]], "#c084fc", "#38bdf8"] } });
  add({ id: "nav-label", type: "symbol", source: "navaids", minzoom: 5.5, layout: { "text-field": ["concat", ["get", "ident"], "\n", ["coalesce", ["get", "freq"], ""]], "text-font": FONT, "text-size": 9.5, "text-offset": [0, 1.1], "text-anchor": "top" }, paint: { "text-color": "#8cc8ee", "text-halo-color": "#050c18", "text-halo-width": 1.3 } });
  add({ id: "apt-dot", type: "circle", source: "airports", paint: { "circle-radius": ["match", ["get", "type"], "large_airport", 4.5, "medium_airport", 3.2, 2.2], "circle-color": "#050c18", "circle-stroke-color": ["match", ["get", "type"], "large_airport", "#22d3ee", "medium_airport", "#5fb3c9", "#5a7896"], "circle-stroke-width": 1.6 } });
  add({ id: "apt-label", type: "symbol", source: "airports", minzoom: 3.5, layout: { "text-field": ["get", "icao"], "text-font": FONT, "text-size": ["match", ["get", "type"], "large_airport", 11, 9.5], "text-offset": [0, 0.9], "text-anchor": "top", "text-optional": true }, paint: { "text-color": "#bfe6f2", "text-halo-color": "#050c18", "text-halo-width": 1.5 } });
  add({ id: "wind-sym", type: "symbol", source: "winds", layout: { visibility: "none", "icon-image": "arrow", "icon-rotate": ["get", "rot"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-size": ["interpolate", ["linear"], ["get", "spd"], 0, 0.5, 120, 1.1], "text-field": ["get", "label"], "text-font": FONT, "text-size": 9.5, "text-offset": [1.3, 0], "text-allow-overlap": true }, paint: { "icon-color": ["interpolate", ["linear"], ["get", "spd"], 0, "#64748b", 30, "#38bdf8", 60, "#34d399", 90, "#fbbf24", 120, "#f87171", 160, "#e879f9"], "text-color": "#cbd5e1", "text-halo-color": "#050c18", "text-halo-width": 1.2 } });
  add({ id: "alt-line", type: "line", source: "alt-line", paint: { "line-color": "#22d3ee", "line-width": 1.6, "line-dasharray": [2, 2], "line-opacity": 0.85 } });
  add({ id: "alt-label", type: "symbol", source: "alt-pts", layout: { "text-field": ["get", "ident"], "text-font": FONT, "text-size": 10, "text-offset": [0, -1.1], "text-anchor": "bottom" }, paint: { "text-color": "#67e8f9", "text-halo-color": "#050c18", "text-halo-width": 1.5 } });
  add({ id: "rte-glow", type: "line", source: "route-line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": MAGENTA, "line-width": 7, "line-opacity": 0.18, "line-blur": 3 } });
  add({ id: "rte-line", type: "line", source: "route-line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": MAGENTA, "line-width": 2.4 } });
  add({ id: "rte-pts", type: "circle", source: "route-pts", paint: { "circle-radius": ["case", ["==", ["get", "end"], 1], 6, 3.6], "circle-color": "#050c18", "circle-stroke-color": ["case", ["==", ["get", "end"], 1], "#ffffff", MAGENTA], "circle-stroke-width": 2 } });
  add({ id: "rte-label", type: "symbol", source: "route-pts", layout: { "text-field": ["get", "ident"], "text-font": FONT, "text-size": ["case", ["==", ["get", "end"], 1], 12.5, 10.5], "text-offset": [0, -1.1], "text-anchor": "bottom", "text-allow-overlap": false }, paint: { "text-color": ["case", ["==", ["get", "end"], 1], "#ffffff", "#f5d0fe"], "text-halo-color": "#050c18", "text-halo-width": 1.8 } });
  add({ id: "aircraft", type: "symbol", source: "aircraft", layout: { "icon-image": "plane", "icon-rotate": ["get", "track"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-size": 0.9 }, paint: { "icon-color": ["case", ["==", ["get", "live"], 1], "#34d399", "#fbbf24"], "icon-halo-color": "#050c18", "icon-halo-width": 2 } });
}

function esc(s: unknown) { return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!); }

function onClick(map: MlMap, e: MapMouseEvent, ml: typeof import("maplibre-gl")) {
  const layers = ["rte-pts", "apt-dot", "nav-sym", "fix-sym", "wind-sym", "sigmet-fill", "awy-line"].filter((l) => map.getLayer(l) && map.getLayoutProperty(l, "visibility") !== "none");
  const f = map.queryRenderedFeatures(e.point, { layers })[0];
  if (!f) return;
  const p = f.properties as Record<string, unknown>;
  let html = "";
  const coord = (f.geometry.type === "Point" ? (f.geometry as GeoJSON.Point).coordinates : [e.lngLat.lng, e.lngLat.lat]) as number[];
  const ll = `<div class="mono" style="color:#62758f;font-size:10.5px;margin-top:4px">${coord[1].toFixed(4)}, ${coord[0].toFixed(4)}</div>`;
  switch (f.layer.id) {
    case "rte-pts": html = `<div style="font-weight:700;font-size:13px;color:#f5d0fe">${esc(p.ident)}</div><div style="color:#9db0c8">${esc(p.kind)}${p.name ? " · " + esc(p.name) : ""}</div><div>Via <b>${esc(p.via || "—")}</b> (${esc(p.seg)})</div>${p.alt ? `<div>Constraint: ${esc(p.alt)}</div>` : ""}${ll}`; break;
    case "apt-dot": html = `<div style="font-weight:700;font-size:13px;color:#67e8f9">${esc(p.icao)}${p.iata ? " / " + esc(p.iata) : ""}</div><div>${esc(p.name)}</div><div style="color:#9db0c8">Elev ${esc(p.elev_ft)} ft · ${esc(String(p.type).replace("_", " "))}</div>${ll}<a href="/airports/${esc(p.icao)}" style="color:#22d3ee;display:inline-block;margin-top:6px">Airport details →</a>`; break;
    case "nav-sym": case "fix-sym": html = `<div style="font-weight:700;font-size:13px;color:#7dd3fc">${esc(p.ident)}</div><div>${esc(p.kind)}${p.name ? " · " + esc(p.name) : ""}</div>${p.freq ? `<div class="mono">${esc(p.freq)} ${String(p.kind).includes("NDB") ? "kHz" : "MHz"}</div>` : ""}${p.region ? `<div style="color:#9db0c8">Region ${esc(p.region)}</div>` : ""}<div style="color:#62758f;font-size:10.5px">Source: ${p.source === "navdata" ? "imported AIRAC data" : "OurAirports"}</div>${ll}`; break;
    case "wind-sym": html = `<div style="font-weight:700">Wind ${String(p.from).padStart(3, "0")}°/${esc(p.spd)} kt</div><div>Temp ${esc(p.t)} °C</div><div style="color:#62758f;font-size:10.5px">Open-Meteo forecast · valid ${esc(p.valid)}</div>`; break;
    case "sigmet-fill": html = `<div style="font-weight:700;color:#fbbf24">${esc(p.kind)} ${esc(p.hazard)} ${esc(p.qualifier ?? "")}</div><div>${esc(p.fir ?? "")}</div><div>${p.baseFt != null ? "FL" + Math.round(Number(p.baseFt) / 100) : "SFC"}–${p.topFt != null ? "FL" + Math.round(Number(p.topFt) / 100) : "?"}</div><div class="mono" style="font-size:10.5px;color:#9db0c8;max-width:320px;white-space:pre-wrap;margin-top:4px">${esc(p.raw).slice(0, 600)}</div>`; break;
    case "awy-line": html = `<div style="font-weight:700;color:#7fb7d4">${esc(p.airway)}</div><div>${esc(p.from)} → ${esc(p.to)}</div><div style="color:#9db0c8">${p.level === "H" ? "High" : p.level === "L" ? "Low" : "Both"} · ${p.dir === "N" ? "two-way" : "one-way"}</div>`; break;
  }
  new ml.Popup({ maxWidth: "360px" }).setLngLat(e.lngLat).setHTML(html).addTo(map);
}
