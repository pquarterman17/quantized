// The page's colour legend and significance stars of an Origin box / violin / strip page as Stat Stage picks (`StatPicks.dist2Extra`,
// F-420 to F-429). Pure; `statAxisSeed` calls it.
//
//  - The legend entries ride only on a page that groups by Comments (`stat_group_row`): without sub-group colours there is nothing for
//    them to name. The stage re-checks the count against the drawn colours (`statPageMarks.pageLegend`).
//  - The stars ride only where the importer proved box k sits at x = k (`stat_boxes_at_k`), each with its binding: the dataset the page
//    was imported on and the channel of every curve in order. A curve whose column is not in the dataset (or two on one column)
//    refuses the whole set: a binding with a hole proves nothing.
import { cleanLegendLabels, cleanStars, STAR_TEXT, type StarSet } from "./statPageMarks";
import type { OriginFigure } from "./originFigureTypes";
import type { Dataset } from "./types";

type MarksFig = Pick<OriginFigure, "curves" | "legend_labels" | "annotation_marks" | "stat_group_row" | "stat_boxes_at_k">;

function starSet(fig: MarksFig, ds: Dataset): StarSet | undefined {
  if (!fig.stat_boxes_at_k) return undefined;
  const meta = (ds.data.metadata ?? {}) as Record<string, unknown>;
  const letters = Array.isArray(meta.origin_column_names) ? (meta.origin_column_names as unknown[]).map(String) : [];
  const xName = String(meta.x_column_name ?? "");
  const known = (y: string) => (xName !== "" && y === xName ? true : letters.includes(y));
  if (!(fig.curves ?? []).every((c) => known(c.y))) return undefined; // a curve off this dataset: a binding with a hole proves nothing
  const chs = (fig.curves ?? []).map((c) => (xName !== "" && c.y === xName ? -1 : letters.indexOf(c.y)));
  if (new Set(chs).size !== chs.length) return undefined;
  const notes = (fig.annotation_marks ?? []).flatMap((m) =>
    m.anchor && STAR_TEXT.test(m.text) ? [{ x: m.x, y: m.y, text: m.text, anchor: m.anchor }] : []);
  return cleanStars({ ds: ds.id, chs, notes });
}

/** Where the sheet's X column sits among the page's boxes (Origin plots column A of a sheet as the first box; the Y list cannot hold it):
 *  its index in the curve order, only when every other curve is a column of this dataset (else the page is not drawn whole: no claim). */
function xBoxAt(fig: MarksFig, ds: Dataset): number | undefined {
  const meta = (ds.data.metadata ?? {}) as Record<string, unknown>;
  const xName = String(meta.x_column_name ?? "");
  const letters = Array.isArray(meta.origin_column_names) ? (meta.origin_column_names as unknown[]).map(String) : [];
  const curves = fig.curves ?? [];
  const at = xName === "" ? -1 : curves.findIndex((c) => c.y === xName);
  const others = curves.filter((_, i) => i !== at);
  const own = curves.every((c) => c.x === "" || c.x === xName);
  return at >= 0 && own && others.every((c) => letters.includes(c.y)) && new Set(curves.map((c) => c.y)).size === curves.length ? at : undefined;
}

export function statMarksSeed(fig: MarksFig, ds: Dataset): { legendLabels?: string[]; stars?: StarSet; xBoxAt?: number } {
  const at = xBoxAt(fig, ds);
  const legendLabels = fig.stat_group_row ? cleanLegendLabels(fig.legend_labels) : undefined;
  const stars = starSet(fig, ds);
  return { ...(legendLabels ? { legendLabels } : {}), ...(stars ? { stars } : {}), ...(at !== undefined ? { xBoxAt: at } : {}) };
}
