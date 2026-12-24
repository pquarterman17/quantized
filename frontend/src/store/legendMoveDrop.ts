// Drag a legend row onto ANOTHER plot window: the curve moves there (Ctrl/Cmd held: a copy). A background window has no
// axis bands of its own, so this listens on the document while a legend drag is live (armed by `beginLegendDrag`) and
// finds the window under the pointer by its frame's `data-qz-window`. The same window is left to AxisDropZones (re-axis).
// Loaded lazily on the first legend drag; the drop's work (store/legendCurveMove) loads on the drop.

import { listenEachDocument } from "../lib/focusedDoc";
import { legendDrag } from "../lib/legendDrag";
import { onLoadFailure, runLazy } from "../lib/runLazy";
import { cellKeys } from "../lib/panelChannelCells";
import { displayedWindowTitle } from "../lib/plotWindows";
import type { WindowRef } from "../lib/windowLayout/types";
import { plotIdOf } from "./windowLayoutActions";
import { useApp } from "./useApp";

let armed = false;
let hint: HTMLDivElement | null = null;
let outlined: HTMLElement | null = null;

function hide(): void {
  hint?.remove();
  hint = null;
  if (outlined) outlined.style.outline = "";
  outlined = null;
}

function show(frame: HTMLElement, text: string, x: number, y: number): void {
  if (outlined !== frame) {
    if (outlined) outlined.style.outline = "";
    frame.style.outline = "2px solid var(--accent)";
    outlined = frame;
  }
  const doc = frame.ownerDocument; // the hint stands in the window the pointer is over
  if (hint && hint.ownerDocument !== doc) {
    hint.remove();
    hint = null;
  }
  if (!hint) {
    hint = doc.createElement("div");
    hint.className = "qz-surface-hint";
    hint.setAttribute("role", "status");
    Object.assign(hint.style, {
      position: "fixed", zIndex: "10000", pointerEvents: "none", padding: "2px 8px", borderRadius: "4px", fontSize: "12px",
      background: "var(--surface-1)", color: "var(--text)", border: "1px solid var(--accent)", whiteSpace: "nowrap",
    });
    doc.body.appendChild(hint);
  }
  hint.textContent = text;
  hint.style.left = `${x + 14}px`;
  hint.style.top = `${y + 14}px`;
}

/** The plot window a legend drag over `e` would drop on, or null (nothing live, the same window, not a plot). */
function targetOf(e: DragEvent): { frame: HTMLElement; id: string; title: string; cell: number | null } | null {
  const d = legendDrag();
  // a floating window's frame carries its id; a docked one (the layout's frame) carries its layout ref
  const frame = (e.target as Element | null)?.closest?.<HTMLElement>("[data-qz-window],[data-wl-window]");
  const id = frame?.dataset.qzWindow ?? (frame?.dataset.wlWindow ? plotIdOf(frame.dataset.wlWindow as WindowRef) : null);
  if (!d?.windowId || !frame || !id || id === d.windowId) return null;
  const s = useApp.getState();
  const win = s.plotWindows.find((w) => w.id === id);
  if (!win) return null;
  if (win.kind === "panel" && win.panel) { // a panel window takes the curve as a new cell after the one under the pointer
    const key = (e.target as Element).closest?.(".qzk-panel-cell")?.querySelector<HTMLElement>("[data-cell-key]")?.dataset.cellKey;
    const cell = key ? cellKeys(win.panel.datasetIds).findIndex((k) => key.includes(`:${k}@`)) : -1; // the body's key is `fig:wcell:<window>:<cell key>@<sheet>`
    return { frame, id, title: `${displayedWindowTitle(win, s.datasets)} (new panel${cell >= 0 ? ` after ${cell + 1}` : ""})`, cell: cell >= 0 ? cell : null };
  }
  return win.kind === "plot" && win.datasetId ? { frame, id, title: displayedWindowTitle(win, s.datasets), cell: null } : null;
}

const isCopy = (e: DragEvent): boolean => !!(e.ctrlKey || e.metaKey);

export function armMoveDrop(): void {
  if (armed) return;
  armed = true;
  listenEachDocument<DragEvent>(
    "dragover",
    (e) => {
      const t = targetOf(e);
      if (!t) return hide();
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = isCopy(e) ? "copy" : "move";
      const lone = !isCopy(e) && (legendDrag()?.plotted?.length ?? 2) < 2; // the drop will refuse (legendCurveMove): say so now
      show(t.frame, lone ? `Can't move the only curve (hold Ctrl to copy it to ${t.title})` : `${isCopy(e) ? "Copy" : "Move"} to ${t.title}`, e.clientX, e.clientY);
    },
    true,
  );
  listenEachDocument<DragEvent>(
    "drop",
    (e) => {
      const t = targetOf(e);
      const d = legendDrag();
      hide();
      if (!t || !d?.windowId) return;
      e.preventDefault();
      e.stopPropagation(); // never also a canvas drop or the frame's own
      const [from, channel, copy] = [d.windowId, d.channel, isCopy(e)];
      void runLazy("Loading curve move…", () => import("./legendCurveMove")).then((m) => {
        if (useApp.getState().focusedWindowId !== from) useApp.getState().focusWindow(from); // a row dragged from an unfocused window: its graph is the source
        return m.moveOrCopyCurve(from, channel, t.id, copy, t.cell);
      }, onLoadFailure);
    },
    true,
  );
  listenEachDocument("dragend", hide, true);
}
