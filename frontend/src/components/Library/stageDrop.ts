// A Library drag over the MAIN graph (UX-010). The plain plot takes it itself
// (Stage/AxisDropZones); every other view of the main stage (stacked panels,
// polar, statistics, map, a frozen figure) did nothing and said nothing. This
// listener, registered by the first Library drag, covers those: it adds the
// data as the plot does, or says in one sentence why not, with the same
// highlight while the drag is over the stage.

import { DATASET_DND, WORKBOOK_DND } from "./dnd";
import { dropOntoGraph } from "../Stage/graphDrop";
import { idList } from "../../lib/dndIds";
import { isElement } from "../../lib/ownDocument";
import { is2DMap } from "../../lib/mapdata";
import { currentGraphTarget, NOTHING_TO_ADD } from "../../lib/addToGraph";
import { toast } from "../../store/toasts";
import { stateNow } from "../../store/importNow";

/** Why the view on screen cannot take the dragged datasets, or null. */
function refusal(panel: Element, ids: readonly string[]): string | null {
  if (panel.querySelector("[data-map-host]")) return "A map view cannot take another dataset — switch to the Plot tab first.";
  const s = stateNow();
  const win = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  if (win?.document?.data.mode === "frozen") return "This graph is a frozen snapshot, so data cannot be added to it.";
  const target = currentGraphTarget();
  if (!target) return "No graph is open to add this to.";
  const wanted = new Set(ids);
  const dragged = s.datasets.filter((d) => wanted.has(d.id));
  if (dragged.length === 0) return NOTHING_TO_ADD;
  if (dragged.every((d) => d.id === target)) return "That data is already on the graph.";
  if (dragged.every((d) => is2DMap(d.data))) return "A 2-D map has no curves to add to a graph.";
  return null;
}

/** The dataset ids in flight (readable during dragover from the store). */
function draggedIds(): string[] {
  const s = stateNow();
  const drag = s.activeDrag;
  if (!drag || drag.kind === "folder" || drag.kind === "column") return [];
  if (drag.ids) return drag.ids;
  if (drag.kind === "dataset") return [drag.id];
  return s.datasets.filter((d) => d.workbookId === drag.id).map((d) => d.id);
}

let shown: HTMLElement | null = null;
function hide(): void {
  shown?.remove();
  shown = null;
}
function show(panel: Element, text: string): void {
  if (shown?.parentElement !== panel) {
    hide();
    shown = panel.ownerDocument.createElement("div");
    shown.className = "qzk-graph-drop-add qzk-stage-drop";
    shown.setAttribute("role", "status");
    panel.appendChild(shown);
  }
  if (shown.textContent !== text) shown.textContent = text;
}

/** The main graph a Library drag is over, unless something there took it: the
 *  classic stage's Plot / Map panel, or a docked window of the window layout. */
function panelFor(e: DragEvent): Element | null {
  const types = e.dataTransfer?.types;
  if (e.defaultPrevented || !types || !(types.includes(DATASET_DND) || types.includes(WORKBOOK_DND))) return null;
  const at = isElement(e.target) ? e.target : null;
  const tile = at?.closest(".qzk-wl-body");
  if (tile) return tile.hasAttribute("data-graph-drop") || tile.querySelector("[data-map-host]") ? tile : null;
  const panel = at?.closest(".qzk-stage-panel");
  const view = panel?.getAttribute("aria-labelledby");
  return view === "qz-stage-plot" || view === "qz-stage-map" ? panel! : null;
}

function onDragOver(e: DragEvent): void {
  const panel = panelFor(e);
  if (!panel) return hide();
  e.preventDefault(); // also for a refusal, so the drop arrives and can say why
  show(panel, refusal(panel, draggedIds()) ?? "+ Add as curves");
}

function onDrop(e: DragEvent): void {
  const panel = panelFor(e);
  hide();
  if (!panel) return;
  e.preventDefault();
  const dt = e.dataTransfer!;
  const book = dt.getData(WORKBOOK_DND);
  const ids =
    idList(book) ??
    (book ? stateNow().datasets.filter((d) => d.workbookId === book).map((d) => d.id) : [dt.getData(DATASET_DND)]);
  const why = refusal(panel, ids);
  if (why) return toast(why, "info");
  dropOntoGraph(currentGraphTarget()!, dt);
}

/** A multi-selection dropped where only one dataset fits (an empty canvas, a
 *  title bar): say so. Capture phase, as those targets stop the event. */
function onDropOne(e: DragEvent): void {
  if (!idList(e.dataTransfer?.getData(WORKBOOK_DND) ?? "") || !isElement(e.target)) return;
  if (e.target.closest("[data-graph-drop], .qzk-stage")) return;
  if (e.target.closest(".qzk-wincanvas-frames, .qzk-plotwin-titlebar")) toast("Only the row you dragged was used: that target takes one dataset.", "info");
}

let watching = false;

/** Called as a Library drag starts. */
export function watchStageDrop(): void {
  if (watching) return;
  watching = true;
  document.addEventListener("dragover", onDragOver); // own-document: main-only (the main graph; popped-out windows drop on their own frames)
  document.addEventListener("drop", onDrop); // own-document: main-only (the main graph; popped-out windows drop on their own frames)
  document.addEventListener("drop", onDropOne, true); // own-document: main-only (the main graph; popped-out windows drop on their own frames)
  document.addEventListener("dragend", hide, true); // own-document: main-only (the main graph; popped-out windows drop on their own frames)
  document.addEventListener("pointerdown", hide, true); // own-document: main-only (the main graph; popped-out windows drop on their own frames)
}
