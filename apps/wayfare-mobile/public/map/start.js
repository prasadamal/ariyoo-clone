// The map (MapLibre GL JS), loaded only when a map is shown (src/web/mapLibre.ts). scripts/build-web.mjs puts the library's
// own files next to this one.
import * as maplibregl from './maplibre-gl.js';

maplibregl.setWorkerUrl(new URL('./maplibre-gl-worker.js', import.meta.url).href);
window.wayfareMap = maplibregl;
window.dispatchEvent(new Event('wayfare-map'));
