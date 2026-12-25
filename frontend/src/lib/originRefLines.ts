// The reference lines an Origin layer draws (Axis dialog > Reference Lines), as the plot's own `RefLine`s.
// The backend decodes them per layer (`io/origin_project/opju_ref_lines.py`, F-1560): the axis, the value in the
// axis' data units, and the colour, width (points) and dash the file states. A line Origin places by a formula, and
// the filled band between two lines, are not decoded and are named in the fidelity panel (`ref_lines_not_drawn`).
//
// Lazy with the Origin apply (`store/originApplyRun.ts`, `lib/originSpatialPanels.ts`).

import type { OriginFigure } from "./originFigureTypes";
import type { RefLine } from "./plotDecorTypes";

const exchanged = (f: OriginFigure): boolean => !!(f as OriginFigure & { axes_exchanged?: boolean }).axes_exchanged;

/** The one notice for the layers of `family` whose reference lines an apply does not draw: a layer with X and Y exchanged, or one
 *  that is not among `drawn` (a third or higher Y axis, the upper layer of a top-X pair). "" when every line is drawn. */
export function refLinesLeftOut(name: string, family: readonly OriginFigure[], drawn: readonly OriginFigure[]): string {
  const on = new Set(drawn.filter((f) => !exchanged(f)).map((f) => f.layer ?? 1));
  const left = [...new Set(family.filter((f) => f.ref_lines?.length && !on.has(f.layer ?? 1)).map((f) => f.layer ?? 1))].sort((a, b) => a - b);
  return left.length ? `${name}: the reference lines of layer ${left.join(", ")} are not drawn` : "";
}

/** Id prefix of the reference lines an apply creates: the page's own, swapped on every apply (`keepOwnObjects`). */
export const FIGURE_REF_PREFIX = "figref-";

/** The reference lines of the given layer(s), ids generated from `key` (the figure entry id). `axes` tags each layer's
 *  Y scale as `originRegionShades` does: a layer drawn on the plot's right axis puts its Y lines on `y2`; its X lines
 *  stay on the X axis the layers share. A layer with X and Y exchanged draws none here (not proven on a turned plot). */
export function originRefLines(figures: readonly OriginFigure[], key: string, axes?: (0 | 1)[]): RefLine[] {
  const out: RefLine[] = [];
  figures.forEach((f, fi) => {
    if (exchanged(f)) return;
    (f.ref_lines ?? []).forEach((ln, li) => {
      if (ln.axis !== "x" && ln.axis !== "y") return;
      // A frame-edge line has no value of its own: the page's limit is kept only for releases that drop `edge`.
      const limit = ln.edge ? f[`${ln.axis}_${ln.edge}`] : ln.value;
      const value = ln.edge && !Number.isFinite(limit) ? 0 : limit;
      if (value === undefined || !Number.isFinite(value)) return;
      const look = { ...(ln.color ? { c: ln.color } : {}), ...(ln.width ? { w: ln.width } : {}), ds: ln.dash ?? ("solid" as const) };
      out.push({ id: `${FIGURE_REF_PREFIX}${key}-${fi}-${li}`, axis: ln.axis === "y" && axes?.[fi] === 1 ? "y2" : ln.axis, value, ...(ln.edge ? { edge: ln.edge } : {}), look });
    });
  });
  return out;
}

/** The store patch for a page's own lines on a single plot. No key at all when the page draws none and none of an earlier
 *  apply are left (the apply writes a key only when it has something to write or to clear). Over the page the window
 *  already shows (`samePage`) the user's own lines stay and the page's are swapped; over another view the page starts
 *  from its own (the apply has cleared the old view's lines by then). */
export function refLinePatch(current: readonly RefLine[], fresh: RefLine[], samePage: boolean): { refLines?: RefLine[] } {
  const stale = samePage && current.some((r) => r.id.startsWith(FIGURE_REF_PREFIX));
  if (!fresh.length && !stale) return {};
  return { refLines: samePage ? [...current.filter((r) => !r.id.startsWith(FIGURE_REF_PREFIX)), ...fresh] : fresh };
}

/** `{ refLines }` for a panel, or `{}` when its layer(s) draw none (a panel without lines keeps its shape). */
export function panelRefLines(figures: readonly OriginFigure[], key: string, axes?: (0 | 1)[]): { refLines?: RefLine[] } {
  const refLines = originRefLines(figures, key, axes);
  return refLines.length ? { refLines } : {};
}

/** The lines of a panel that merges a second layer as its right axis: the host's, then the merged layer's with its Y
 *  lines on `y2` (the layer's X lines stay: the pair shares one X axis). `{}` when neither layer draws any. */
export function mergedRefLines(host: readonly RefLine[] | undefined, right: readonly RefLine[] | undefined): { refLines?: RefLine[] } {
  const refLines = [...(host ?? []), ...(right ?? []).map((ln) => (ln.axis === "y" ? { ...ln, axis: "y2" as const } : ln))];
  return refLines.length ? { refLines } : {};
}
