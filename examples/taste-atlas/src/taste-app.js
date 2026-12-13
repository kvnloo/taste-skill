// Taste Atlas browser entry point powered by radial-atlas (atlas-engine).
import { createAtlasApp } from "../engine/src/app/app.js";
import { createThumbCache, namespaceSVG } from "../engine/src/ui/thumb-cache.js";
import { createTasteAdapter } from "./taste-adapter.js";
import { installTasteCanvasPolish } from "./taste-polish.js";
import { mountMakersLens } from "./makers-lens.js";
import { mountImportSheet } from "./import-sheet.js";
import { createShellState, isFilm } from "./shell-state.js";
import { mountFocusDrawer } from "./focus-drawer.js";
import { mountLibraryView } from "./library-view.js";
import { mountEvolutionView } from "./evolution-view.js";

const polish = installTasteCanvasPolish();
let atlasApi = null;
const adapter = createTasteAdapter({
  thumbCacheFactory: createThumbCache,
  namespaceSVGFn: namespaceSVG,
  onImageReady: () => atlasApi?.A?.redraw?.(),
});

createAtlasApp({ root: document.body, adapter, base: "./" }).then(async (api) => {
  atlasApi = api;
  polish.attach(api);
  // Every Wave 3 surface returns null under ?film=1, so recorded films keep the bare engine surface.
  try { mountImportSheet({ surface: "atlas" }); } catch (e) { console.warn("[taste] import sheet unavailable", e); }
  if (isFilm()) return;
  // One shared shell: ?view ?lens ?focus ?c ?src ?sort ?tab, plus the engine's #q search box.
  // Two primary views (Atlas | Library) and two overlays (Import Sheet, Focus Drawer).
  try {
    const store = await import("./bookmark-store.js");
    const shell = createShellState();
    shell.bindSearch();
    const drawer = mountFocusDrawer({ shell, store });
    const lens = mountMakersLens(api, { store, shell, drawer });
    mountLibraryView({ shell, drawer, store, registerPanel: lens?.registerPanel });
    mountEvolutionView({ shell, store, registerPanel: lens?.registerPanel, api }).catch((e) => console.warn("[taste] evolution board unavailable", e));
    window.__tasteShell = shell;
  } catch (e) { console.warn("[taste] shell unavailable", e); }
});
