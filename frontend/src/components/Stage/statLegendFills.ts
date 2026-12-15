// The swatch colour of each entry of an Origin box page's colour legend. The key must show the colour its boxes are DRAWN in: where the page
// gives the boxes of a level their own fill (`statMarks.box.seriesLooks`), that fill, else the palette's level colour (`glyphColor`). One rule for
// the screen painter and the export request (`color_legend_fills`; the export's twin is `calc.figure_stat_page_marks.legend_rows`).

import { resolveToHex } from "../../lib/color";
import { boxLooksOf } from "./statBoxLookPaint";
import { drawMarks } from "./statDrawMarks";
import type { StatDrawData } from "./statRender";

type Kind = Extract<StatDrawData, { mode: "box" | "violin" | "strip" }>;

/** `#rrggbb` (or `#rrggbbaa` below full opacity) of a looked box's fill, null when it does not resolve. */
export function fillHex(fill: string, alpha: number): string | null {
  const hex = resolveToHex(fill);
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
  return a >= 255 ? hex : hex + a.toString(16).padStart(2, "0");
}

/** Per legend entry, the fill of the first box drawn at its colour level; null where the page sets none (the level's palette colour is the swatch). */
export function legendFills(d: Kind): (string | null)[] {
  const legend = d.pageMarks?.legend;
  if (!legend || d.mode !== "box") return [];
  const looks = boxLooksOf(d, drawMarks(d));
  if (!looks) return [];
  return legend.map((r) => {
    const i = d.colorLevels?.findIndex((l) => l === r.level) ?? -1;
    const w = i >= 0 ? looks[i] : null;
    return w ? fillHex(w.fill, w.fill_alpha) : null;
  });
}

/** The export request's own-swatch field of `d`'s legend: absent where no entry has a fill of its own (the request is then byte-identical to one before). */
export function fillsWire(d: Kind): { color_legend_fills?: (string | null)[] } {
  const fills = legendFills(d);
  return fills.some(Boolean) ? { color_legend_fills: fills } : {};
}
