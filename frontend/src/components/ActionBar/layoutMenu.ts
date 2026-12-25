// The bar's Layout menu: what the old Window row held (arrange, the Format window, the Data and Analysis panels, minimized graphs,
// the way back to the classic layout), then the options of the graph the bar acts on. Built when it opens.

import { actionRedo, actionUndo } from "../../lib/glyphs";
import { closeFromChrome } from "../workshops/windowlayout/chromeActions";
import { reopenRef } from "../../store/windowLayoutActions";
import { useApp } from "../../store/useApp";
import type { ContextMenuItem } from "../overlays/contextMenuTypes";
import type { BarCommands } from "./useBarCommands";
import type { BarGroup, BarMenuSpec } from "./barTypes";

type Windows = ReturnType<typeof useApp.getState>["plotWindows"];
type Datasets = ReturnType<typeof useApp.getState>["datasets"];

const restoreRows = (small: Windows, datasets: Datasets): ContextMenuItem[] =>
  small.map((w) => ({ label: `Restore ${w.title || datasets.find((d) => d.id === w.datasetId)?.name || "Untitled graph"}`, run: () => reopenRef(`plot:${w.id}`) }));

/** While graphs are minimized nothing on the desk shows them: the bar counts them, and restores them from there. */
export function useMinimizedControl(): BarMenuSpec | null {
  const windows = useApp((s) => s.plotWindows);
  const datasets = useApp((s) => s.datasets);
  const small = windows.filter((w) => w.winState === "minimized");
  if (!small.length) return null;
  const name = `${small.length} minimized`;
  return { type: "menu", id: "minimized", name, text: name, desc: "Restore a minimized graph", items: () => restoreRows(small, datasets) };
}

const PANELS = [["style", "Format window"], ["data", "Data panel"], ["analysis", "Analysis panel"]] as const;

/** The Layout menu's group. `graph`: the bar acts on a graph with data, so its own options are listed too. `off`:
 *  why there is no desk to arrange. */
export function useLayoutGroup(cmd: BarCommands, graph: boolean, off: string | null = null): BarGroup {
  const placements = useApp((s) => s.windowLayout?.placements);
  const windows = useApp((s) => s.plotWindows);
  const datasets = useApp((s) => s.datasets);
  const isPage = useApp((s) => s.composition?.kind === "spatial");
  const hasPageSetup = useApp((s) => s.pageSetup !== null);
  const panelFit = useApp((s) => s.panelFit);
  const setPanelFit = useApp((s) => s.setPanelFit);

  /** The fit choices of an imported multi-panel page (the stage's own buttons in the classic layout). */
  const pageItems = (): ContextMenuItem[] => {
    const fit = (mode: typeof panelFit, label: string): ContextMenuItem => ({ label, checked: panelFit === mode, run: () => setPanelFit(mode) });
    return [
      { header: "Panels of this graph" }, fit("frames", "Keep the page's proportions"), fit("window", "Fill the window"),
      ...(hasPageSetup ? [fit("page", "True page positions")] : []),
      ...cmd.items(["arrange-panels", "export-page"]),
    ];
  };
  const items = (): ContextMenuItem[] => {
    const open = (ref: "style" | "data" | "analysis") => placements?.[ref]?.open === true;
    const small = windows.filter((w) => w.winState === "minimized");
    return [
      ...cmd.items(["layout-plot-data", "layout-tile-all", "layout-dock-all", "layout-float-all"]),
      { separator: true },
      ...PANELS.map(([ref, label]): ContextMenuItem => ({ label, checked: open(ref), run: () => (open(ref) ? closeFromChrome(ref) : reopenRef(ref)) })),
      ...(small.length ? [{ header: "Minimized" } as const] : []),
      ...restoreRows(small, datasets),
      ...(graph ? [{ separator: true } as const, ...cmd.items(["window-snapshot", "inset-mode"]), ...(isPage ? pageItems() : [])] : []),
      { separator: true },
      // An action here, not the View menu's checked choice between the two layouts.
      ...cmd.items(["window-layout-classic"]).map((row) => ({ ...row, checked: undefined })),
    ];
  };
  return {
    id: "layout", label: "Layout",
    controls: [{ type: "menu", id: "layout", name: "Layout", text: "Layout", desc: "Arrange the windows, and open or close Format, Data and Analysis", off, items }],
  };
}

/** Undo and Redo, the first group of every set. */
export function historyGroup(cmd: BarCommands): BarGroup {
  return {
    id: "history", label: "History",
    controls: [cmd.button("history-undo", "Undo", { glyph: actionUndo }), cmd.button("history-redo", "Redo", { glyph: actionRedo })],
  };
}
