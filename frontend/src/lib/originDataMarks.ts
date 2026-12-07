// Floating-column rectangles and vector arrows an Origin figure carries at
// DATA coordinates (`figure.data_marks`, `io/origin_project/opju_float_vector`)
// become plot shapes: the screen draw and the matplotlib export already
// paint shapes, so no new renderer ships. Only reached from the lazy apply
// body (`store/originApplyRun`).
import type { OriginFigure, Shape } from "./types";

/** One drawn object of the page (`figure.drawn_shapes`) as a data-anchored plot shape with the style the file states.
 *  (`originSpatialPanels` builds the panels' own the same way: sharing the function would make the apply body and the
 *  panel resolver import one another's chunk, which costs eager bytes for the preload map.) */
function drawnShape(m: NonNullable<OriginFigure["drawn_shapes"]>[number], id: string): Shape {
  const { name: _name, head, ...rest } = m;
  return { id, ...rest, anchor: "data", ...(head === "both" ? { look: { hd: "se" as const } } : {}), ...(m.width ? { originWidth: m.width } : {}) }; // the export scales it while it stays Origin's (F-472)
}

/** Id prefix of the shapes an apply creates; a later apply replaces exactly these. */
export const FIGURE_MARK_PREFIX = "figmark-";

/** The plot's shapes after applying `fig`: the user's own shapes kept, any
 *  earlier figure's marks swapped for this figure's (a figure with none
 *  clears them). A mark with a non-finite end is skipped, never guessed. */
export function originDataMarkShapes(current: Shape[], fig: OriginFigure, key: string): Shape[] {
  const kept = current.filter((s) => !s.id.startsWith(FIGURE_MARK_PREFIX));
  const marks: Shape[] = [];
  (fig.data_marks ?? []).forEach((m, i) => {
    if (![m.x1, m.y1, m.x2, m.y2].every(Number.isFinite)) return;
    marks.push({
      id: `${FIGURE_MARK_PREFIX}${key}-${i}`,
      kind: m.kind,
      x1: m.x1,
      y1: m.y1,
      x2: m.x2,
      y2: m.y2,
      anchor: "data",
      ...(m.stroke ? { stroke: m.stroke } : {}),
      ...(m.width !== undefined ? { width: m.width } : {}),
    });
  });
  // The objects the user drew on the page (`figure.drawn_shapes`, io/origin_project/opju_drawn_shapes), after the marks.
  const n = fig.data_marks?.length ?? 0;
  (fig.drawn_shapes ?? []).forEach((m, i) => {
    if ([m.x1, m.y1, m.x2, m.y2].every(Number.isFinite)) marks.push(drawnShape(m, `${FIGURE_MARK_PREFIX}${key}-${n + i}`));
  });
  return [...kept, ...marks];
}

/** The store patch for applying `fig`: `{}` (no `shapes` key at all) when it
 *  has no marks and none are left over from an earlier figure. */
export function originDataMarkPatch(current: Shape[], fig: OriginFigure, key: string): { shapes?: Shape[] } {
  const stale = current.some((s) => s.id.startsWith(FIGURE_MARK_PREFIX));
  return fig.data_marks?.length || fig.drawn_shapes?.length || stale ? { shapes: originDataMarkShapes(current, fig, key) } : {};
}

/** Id prefixes of the notes and region shades an apply creates (`originFigureAnnotations`, `originRegionShades`). */
export const FIGURE_NOTE_PREFIX = "figann-";
export const FIGURE_SHADE_PREFIX = "figshade-";

/** What the plot holds after applying a page: the objects the USER added (any id without the page's prefix) stay, and
 *  the page's own are swapped for `fresh`. Applying is "bring the page back": a page note the user edited or moved is
 *  replaced by the page's own, while a note, shade or line of their own is never touched. The id prefix is the whole
 *  rule, so it holds after save and reopen (ids persist verbatim), undo and redo, and a page applied from another
 *  project of the same name. */
export function keepOwnObjects<T extends { id: string }>(current: readonly T[], prefix: string, fresh: T[]): T[] {
  return [...current.filter((o) => !o.id.startsWith(prefix)), ...fresh];
}
