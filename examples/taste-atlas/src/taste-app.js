// Taste Atlas browser entry point powered by radial-atlas (atlas-engine).
import { createAtlasApp } from "../engine/src/app/app.js";
import { createThumbCache, namespaceSVG } from "../engine/src/ui/thumb-cache.js";
import { createTasteAdapter } from "./taste-adapter.js";
import { installTasteCanvasPolish } from "./taste-polish.js";

const polish = installTasteCanvasPolish();
let atlasApi = null;
const adapter = createTasteAdapter({
  thumbCacheFactory: createThumbCache,
  namespaceSVGFn: namespaceSVG,
  onImageReady: () => atlasApi?.A?.redraw?.(),
});

// Support /library opening directly in visual mosaic mode when no explicit list/grid hash is set.
if (location.pathname === "/library" && !location.hash) {
  try { localStorage.setItem("taste-atlas:libMode", "grid"); } catch {}
}

createAtlasApp({ root: document.body, adapter, base: "./" }).then((api) => {
  atlasApi = api;
  polish.attach(api);
});
