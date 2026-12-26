// Put each window's Origin page back after a workspace is opened (the `.dwk` key `windowPages`, lib/workspaceWindowPages.ts).
//
// `loadWorkspace` runs this lazily when the file carries page references. It rebuilds each page from the saved figure entries
// and datasets (store/originPageRebuild.ts, which says why it does not simply re-apply the figure) and files it where a focus
// switch and the canvas look for it: the window's `windowArrangements` entry and, for the focused window, the live
// `composition` (the SAME object, which is what `windowShowingPage` and the focus handoff test). A window whose page cannot be
// rebuilt opens as it did before this existed, on its per-channel stack, and the status line names the first reason.
// Nothing here records history or touches a window's saved view, and nothing runs for a workspace replaced meanwhile.

import { loadOriginApplyLibs } from "./originApplyLibs";
import { rebuildPage } from "./originPageRebuild";
import { useApp } from "./useApp";
import type { WindowArrangement } from "../lib/windowArrangement";
import type { WindowPageRefs } from "../lib/workspaceWindowPages";

export async function restoreWindowPages(pages: WindowPageRefs): Promise<void> {
  const app = useApp.getState;
  const epoch = app().docEpoch;
  const fresh = (): boolean => app().docEpoch === epoch;
  try {
    const libs = await loadOriginApplyLibs();
    const refs = Object.entries(pages);
    // Books still on disk (lazy projects) are read in first, then every page is rebuilt from what is loaded.
    const lazy = new Set(refs.flatMap(([, r]) => { const b = rebuildPage(app(), r.figureId, libs); return "needs" in b ? b.needs : []; }));
    if (lazy.size) await app().resolveDatasets([...lazy]);
    if (!fresh()) return;
    const kept: Record<string, WindowArrangement> = {};
    let why = "";
    let note = "";
    for (const [id, ref] of refs) {
      const win = app().plotWindows.find((w) => w.id === id);
      if (!win || win.kind !== "plot" || win.datasetId !== ref.datasetId) continue;
      const page = rebuildPage(app(), ref.figureId, libs);
      if ("reason" in page) { why ||= `"${win.title || id}" opened without its Origin page: ${page.reason}`; continue; }
      note ||= page.note ?? "";
      kept[id] = { datasetId: ref.datasetId, composition: page.composition, figureId: ref.figureId };
    }
    if (!fresh()) return;
    // Read at write time: if focus moved while the books loaded, the live slot is not the focused window's to fill.
    useApp.setState((s) => {
      const live = s.focusedWindowId ? kept[s.focusedWindowId] : undefined;
      return { windowArrangements: { ...s.windowArrangements, ...kept }, ...(live && !s.composition ? { composition: live.composition } : {}) };
    });
    if (why || note) app().setStatus(why || note, "warn");
  } catch (e) {
    if (fresh()) app().setStatus(`windows opened without their Origin pages: ${e instanceof Error ? e.message : "the figure tools did not load"}`, "warn");
  }
}
