import type maplibregl from "maplibre-gl";

/** Free, public, CORS-enabled global DEM & topographic tile sources (no API key required). */
export const GLOBAL_DEM_SOURCE_ID = "global-dem";
export const GLOBAL_DEM_RELIEF_ID = "global-dem-relief";
export const GLOBAL_DEM_HILLSHADE_ID = "global-dem-hillshade";
export const GLOBAL_TOPO_SOURCE_ID = "global-topo";
export const GLOBAL_TOPO_LAYER_ID = "global-topo-tiles";

// ArcGIS World_Hillshade sends Access-Control-Allow-Origin: * and renders reliably in WebGL/MapLibre.
// (AWS S3 terrarium PNGs omit CORS headers, causing silent blank raster-dem rendering.)
export const GLOBAL_DEM_TILES = [
 "https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}",
];
export const GLOBAL_TOPO_TILES = [
 "https://tile.opentopomap.org/{z}/{x}/{y}.png",
];

export const GLOBAL_DEM_ATTRIBUTION = "全球地形晕渲：Esri World Hillshade（ASTER/SRTM/GMTED）";
export const GLOBAL_TOPO_ATTRIBUTION = "高程设色、等高线与路网底图：© OpenTopoMap (CC-BY-SA) · © OpenStreetMap 贡献者";

/** Add global terrain hillshade + OpenTopoMap layers underneath event layers. */
export function addGlobalBaseLayers(
 m: maplibregl.Map,
 options: { showDem: boolean; showTopo: boolean },
) {
 if (!m.getSource(GLOBAL_DEM_SOURCE_ID)) {
  m.addSource(GLOBAL_DEM_SOURCE_ID, {
   type: "raster",
   tiles: GLOBAL_DEM_TILES,
   tileSize: 256,
   maxzoom: 16,
  });
 }
 const demVis = options.showDem ? ("visible" as const) : ("none" as const);
 if (!m.getLayer(GLOBAL_DEM_HILLSHADE_ID)) {
  m.addLayer({
   id: GLOBAL_DEM_HILLSHADE_ID,
   type: "raster",
   source: GLOBAL_DEM_SOURCE_ID,
   layout: { visibility: demVis },
   paint: { "raster-opacity": 0.9 },
  });
 }
 if (!m.getSource(GLOBAL_TOPO_SOURCE_ID)) {
  m.addSource(GLOBAL_TOPO_SOURCE_ID, {
   type: "raster",
   tiles: GLOBAL_TOPO_TILES,
   tileSize: 256,
   maxzoom: 17,
  });
 }
 if (!m.getLayer(GLOBAL_TOPO_LAYER_ID)) {
  m.addLayer({
   id: GLOBAL_TOPO_LAYER_ID,
   type: "raster",
   source: GLOBAL_TOPO_SOURCE_ID,
   layout: { visibility: options.showTopo ? "visible" : "none" },
   paint: { "raster-opacity": 0.68 },
  });
 }
}

/** Rough camera fallback when an event has no verified site coordinates yet (viewport only, never plotted as data). */
export function fallbackCameraForEvent(title: string, locationText = ""): { center: [number, number]; zoom: number } {
 const s = `${title} ${locationText}`;
 if (/密云|潮白河|25·7/.test(s)) return { center: [117.0, 40.5], zoom: 8.2 };
 if (/拒马河|23·7|房山|门头沟|涿州|海河/.test(s)) return { center: [115.85, 39.65], zoom: 8.2 };
 if (/葫芦岛|建昌|绥中/.test(s)) return { center: [120.0, 40.55], zoom: 8.4 };
 if (/绕阳河|盘锦/.test(s)) return { center: [122.05, 41.15], zoom: 9 };
 if (/郑州|7·20/.test(s)) return { center: [113.62, 34.76], zoom: 9.5 };
 if (/巴基斯坦|Pakistan/i.test(s)) return { center: [68.5, 27.5], zoom: 5.5 };
 if (/希腊|Greece/i.test(s)) return { center: [22.4, 39.4], zoom: 7.5 };
 if (/德国|北莱茵|Germany/i.test(s)) return { center: [7.0, 50.8], zoom: 7.5 };
 if (/哈维|Harvey|得州|Texas|Houston/i.test(s)) return { center: [-95.37, 29.76], zoom: 8.5 };
 if (/卡特里娜|Katrina/i.test(s)) return { center: [-90.07, 29.95], zoom: 8.5 };
 if (/锡金|Sikkim/i.test(s)) return { center: [88.45, 27.8], zoom: 8.5 };
 return { center: [114.5, 36.0], zoom: 4.2 };
}
