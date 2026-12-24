// Type-in-place editing of the plot's titles (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"): the X, Y and Y2 axis titles
// (the canvas plugin's double-click) and the plot title (the DOM title the stage's double-click lands on). Each opens the shared
// text box over the title as drawn; a commit is one undo step through the store's own title setter. A title that carries colour,
// size or font runs is not edited as plain text: its popup opens instead and a toast says why.

import { richFor } from "../lib/richSpans";
import { lookOf } from "../lib/titleLook";
import type { AxisKey } from "../lib/types";
import { onLoadFailure, runLazy } from "../lib/runLazy";
import { openFigureDialog } from "./figureDialogs";
import { openInPlaceText, type InPlaceBox } from "./inPlaceText";
import { toast } from "./toasts";
import { useApp } from "./useApp";

const NAME: Record<AxisKey, string> = { x: "X axis title", y: "Y axis title", y2: "Y2 axis title" };
export const RUNS_NOTICE = "This title has colour, size or font runs. Edit it in its popup so they are kept.";

/** Double-click on the X, Y or Y2 title: `at.box` is where it is drawn (client px), `at.source` its text. */
export function editAxisTitle(axis: AxisKey, at: { box: InPlaceBox; vertical: boolean; source: string | undefined }): void {
  const text = at.source ?? "";
  const style = useApp.getState().axisLabelStyles[axis];
  if (richFor(lookOf(style).rich, text)) {
    toast(RUNS_NOTICE, "info");
    openFigureDialog({ kind: "axis", axis });
    return;
  }
  const px = Math.max(10, Math.min(at.box.width, at.box.height) - 8); // the grab box is the title's thickness plus its 4 px of slop each side
  const b = at.box;
  // A title on its side is typed horizontally, in a box centred on the title: its length across, its thickness down.
  const box = at.vertical ? { left: b.left + b.width / 2 - b.height / 2, top: b.top + b.height / 2 - b.width / 2, width: b.height, height: b.width } : b;
  openInPlaceText({
    box,
    cover: b,
    text,
    label: NAME[axis],
    align: "center",
    font: { size: px, italic: style?.italic, weight: style?.bold ? 700 : 400 },
    onCommit: (typed) => void runLazy("Saving the title…", () => import("./axisTitleText")).then((m) => m.setAxisTitleText(axis, typed), onLoadFailure),
    onMore: () => openFigureDialog({ kind: "axis", axis }),
  });
}

/** Double-click on the plot title's DOM element (uPlot's `.u-title`): the box stands over the text only, not the full-width strip. */
export function editPlotTitle(el: HTMLElement): void {
  const s = useApp.getState();
  const text = s.plotTitle;
  if (richFor(lookOf(s.titleFont).rich, text)) {
    toast(RUNS_NOTICE, "info");
    return;
  }
  const range = el.ownerDocument.createRange();
  range.selectNodeContents(el);
  const r = range.getBoundingClientRect?.() ?? el.getBoundingClientRect(); // a test DOM has no range boxes
  const cs = el.ownerDocument.defaultView?.getComputedStyle(el);
  openInPlaceText({
    box: r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : el.getBoundingClientRect(),
    text,
    label: "Plot title",
    align: "center",
    font: { family: cs?.fontFamily, size: cs ? parseFloat(cs.fontSize) : undefined, weight: cs?.fontWeight, italic: cs?.fontStyle === "italic", color: cs?.color },
    onCommit: (typed) => void runLazy("Saving the title…", () => import("./plotTitleText")).then((m) => m.setPlotTitleSource(typed), onLoadFailure),
  });
}

/** The "Add title" placeholder of a graph with no title: the box stands centred on `el`. */
export function addPlotTitle(el: HTMLElement): void {
  const r = el.getBoundingClientRect();
  const width = Math.max(r.width, 260);
  openInPlaceText({
    box: { left: r.left + (r.width - width) / 2, top: r.top, width, height: r.height },
    cover: { left: r.left, top: r.top, width: 0, height: 0 }, // nothing is drawn there yet: paint over nothing
    text: "",
    label: "Plot title",
    align: "center",
    onCommit: (typed) => void runLazy("Saving the title…", () => import("./plotTitleText")).then((m) => m.setPlotTitleSource(typed), onLoadFailure),
  });
}

/** The top (secondary) X axis' title is drawn on the canvas with no box of its own: it sits in the outer strip of the topmost axis
 *  band above the plot, centred on it. Returns where, in client px, when (x, y) is on that strip and the axis has a title. */
export function topTitleBox(root: Element, over: Pick<DOMRect, "left" | "right" | "top">, x: number, y: number, turned: boolean): InPlaceBox | null {
  const title = useApp.getState().xFmt.top?.title;
  if (!title || turned || x < over.left || x > over.right) return null;
  const bands = [...root.querySelectorAll(".u-axis")].map((el) => el.getBoundingClientRect()).filter((b) => b.height > 0 && b.bottom <= over.top + 1);
  const band = bands.sort((a, b) => a.top - b.top)[0];
  if (!band || y < band.top || y > band.top + 28) return null;
  const px = 12;
  const ctx = root.ownerDocument.createElement("canvas").getContext("2d");
  if (ctx) ctx.font = `${px}px sans-serif`;
  const w = ctx?.measureText(title).width || title.length * px * 0.6;
  const cx = (over.left + over.right) / 2;
  return { left: cx - w / 2, top: band.top + 4, width: w, height: px + 4 };
}

/** Double-click on the top axis' title (found by `topTitleBox`): the box types it; a commit is one undo step on the X axis' format. */
export function editTopTitle(box: InPlaceBox): void {
  const text = useApp.getState().xFmt.top?.title ?? "";
  openInPlaceText({
    box,
    text,
    label: "Top X axis title",
    align: "center",
    font: { size: 12 },
    onCommit: (typed) => {
      const s = useApp.getState();
      const top = s.xFmt.top;
      if (top) s.setXFmt({ ...s.xFmt, top: { ...top, title: typed.trim() ? typed : undefined } });
    },
    onMore: () => openFigureDialog({ kind: "axis", axis: "x" }),
  });
}
