// Taste Atlas browser entry point powered by radial-atlas (atlas-engine).
import { createAtlasApp } from "../engine/src/app/app.js";
import { createTasteAdapter } from "./taste-adapter.js";

let atlasApi = null;
const adapter = createTasteAdapter({
  onImageReady: () => {
    // Request a redraw on the active radial-atlas canvas as specimen SVGs/images finish decoding.
    if (atlasApi?.A) atlasApi.A.setDim?.(atlasApi.A.dimSet ?? null);
  },
});

// Support /library opening directly in visual mosaic mode when no explicit list/grid hash is set.
if (location.pathname === "/library" && !location.hash) {
  try { localStorage.setItem("taste-atlas:libMode", "grid"); } catch {}
}

createAtlasApp({ root: document.body, adapter, base: "./" }).then((api) => {
  atlasApi = api;
});
