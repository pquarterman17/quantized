// "Label all panels" of an imported page, pure: the label text of each panel in reading order, where it stands (inside or outside a
// frame's corner), which of the labels the page already holds are panel labels, and the plan that never doubles one.
//
// A label is a page note of the panel's figure entry, `{text, u, v}` with `(u, v)` the label's top left in the panel's FRAME units
// (`lib/panelLayout.pageLabelXY`), so it follows its panel when the panel is moved or resized (Arrange panels). The page export sends the
// same notes as `page_labels`. Panels are numbered in reading order: top to bottom, left to right, with frames whose tops lie within
// 3 % of the page counted as one row. Insets are not labelled (they belong to their parent's picture).

import type { SpatialPanel } from "./multipanel";

export const LABEL_STYLES = ["(a)", "a)", "a.", "(A)", "A)", "A.", "(i)", "i)", "(1)", "1)", "1."] as const;
export type LabelStyle = (typeof LABEL_STYLES)[number];

export const LABEL_PLACES = ["inside top left", "inside top right", "inside bottom left", "inside bottom right", "outside top left", "outside top right"] as const;
export type LabelPlace = (typeof LABEL_PLACES)[number];

const ROW_TOL = 0.03;

/** Letters a, b, ... z, aa, ab ... for n = 0, 1, ... */
const letters = (n: number): string => {
  let s = "";
  for (let k = n; k >= 0; k = Math.floor(k / 26) - 1) s = String.fromCharCode(97 + (k % 26)) + s;
  return s;
};
const ROMAN: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
const roman = (n: number): string => ROMAN.reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, "");

/** The text of label `n` (0 first) in `style`. */
export function labelText(style: LabelStyle, n: number): string {
  const core = style.replace(/[().)]/g, "");
  const body = core === "a" ? letters(n) : core === "A" ? letters(n).toUpperCase() : core === "i" ? roman(n + 1) : String(n + 1);
  return style.startsWith("(") ? `(${body})` : style.endsWith(")") ? `${body})` : style.endsWith(".") ? `${body}.` : body;
}

/** The labelled panels' indices in reading order (insets and panels with no frame position are left out). */
export function readingOrder(panels: readonly Pick<SpatialPanel, "pageRect" | "inset" | "row" | "col">[]): number[] {
  const at = (i: number): [number, number] => {
    const r = panels[i].pageRect;
    return r ? [r.top, r.left] : [panels[i].row, panels[i].col];
  };
  const idx = panels.map((_p, i) => i).filter((i) => !panels[i].inset);
  const tops = idx.map((i) => at(i)[0]).sort((a, b) => a - b);
  const row = (top: number): number => tops.find((t) => Math.abs(t - top) <= ROW_TOL) ?? top; // frames within the tolerance are one row
  return idx.sort((a, b) => row(at(a)[0]) - row(at(b)[0]) || at(a)[1] - at(b)[1] || a - b);
}

const BODY = "[a-zA-Z]{1,2}|[ivxlcdmIVXLCDM]{1,6}|\\d{1,2}";
const LABEL = new RegExp(`^(?:(?:${BODY})[).]|\\((?:${BODY})\\)|[a-zA-Z]|\\d{1,2})$`);
/** Does this note look like a panel label ("(a)", "b)", "C.", "(iv)", "3.", a lone letter or number)? Short, with the brackets or the
 *  dot a label wears; a bare two-letter word ("Hc") or any longer text is a note of the user's and is never touched. */
export const looksLikeLabel = (text: string): boolean => LABEL.test(text.trim());

/** Where a label stands, as `(u, v)` of its frame: `frameIn` is the frame's size in inches. A label is about 0.35 x 0.25 in (a "(a)" at
 *  12 pt) and stands 0.05 in from the corner it belongs to; "outside" puts it clear above the frame. */
export function labelUV(place: LabelPlace, frameIn: { w: number; h: number }): { u: number; v: number } {
  const gap = 0.05;
  const lw = 0.35;
  const lh = 0.25;
  const w = Math.max(frameIn.w, 0.2);
  const h = Math.max(frameIn.h, 0.2);
  switch (place) {
    case "inside top left": return { u: gap / w, v: gap / h };
    case "inside top right": return { u: 1 - (gap + lw) / w, v: gap / h };
    case "inside bottom left": return { u: gap / w, v: 1 - (gap + lh) / h };
    case "inside bottom right": return { u: 1 - (gap + lw) / w, v: 1 - (gap + lh) / h };
    case "outside top left": return { u: 0, v: -(lh + gap) / h };
    case "outside top right": return { u: 1 - lw / w, v: -(lh + gap) / h };
  }
}

export interface PlannedLabel { panel: number; figureId: string; text: string; u: number; v: number }
export interface LabelPlan {
  /** The labels to add, one per labelled panel. */
  add: PlannedLabel[];
  /** The existing panel labels that go (the replaced ones), by figure entry and note index. */
  remove: { figureId: string; index: number; text: string }[];
  /** Panels that keep the label they have (never a second one). */
  kept: number[];
  /** Panels whose layer text objects that look like labels (Origin's own "(a)" text box in the frame) go: replaced, so the new one is the only one. */
  dropMarks: number[];
}

/** The plan for `style` and `place`. `existing` = "keep": a panel that already holds a panel label (a page note or a text box of its layer) keeps it and gets none; "replace":
 *  its labels (and only those that look like labels) go and the new one stands in their place. `frameIn` gives each panel's size. */
export function planLabels(
  panels: readonly SpatialPanel[],
  style: LabelStyle,
  place: LabelPlace,
  existing: "keep" | "replace",
  frameIn: (p: SpatialPanel) => { w: number; h: number },
): LabelPlan {
  const plan: LabelPlan = { add: [], remove: [], kept: [], dropMarks: [] };
  readingOrder(panels).forEach((i, n) => {
    const p = panels[i];
    const own = (p.pageLabels ?? []).filter((l) => looksLikeLabel(l.text));
    const marks = (p.annotations ?? []).filter((a) => looksLikeLabel(a.text)); // a text box of the layer that is the panel's label already
    const figureId = p.sourceFigureIds?.[0];
    if (!figureId) return;
    if ((own.length || marks.length) && existing === "keep") {
      plan.kept.push(i);
      return;
    }
    for (const l of own) plan.remove.push({ figureId: l.figureId, index: l.index, text: l.text });
    if (marks.length) plan.dropMarks.push(i);
    plan.add.push({ panel: i, figureId, text: labelText(style, n), ...labelUV(place, frameIn(p)) });
  });
  return plan;
}
