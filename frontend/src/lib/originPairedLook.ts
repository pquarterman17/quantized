// An Origin page that draws its box layer as dots with a line per row (F-1236) as the Stat Stage's paired look: each column's marker from
// its own decoded curve record, the connect line (`OriginFigure.pair_line`), the legend key and the hidden X tick labels. Pure; lazy, like
// `figureStatState`, its caller.
//
// The marker and line sizes are Origin's points over the layer FRAME's width in points (`statPairedLook`): a share of the plot, so the page's
// proportions hold at any window and any export size. Nothing is seeded where the frame or the page size is not decoded, or where a column's
// shape, size or colour is (the importer restores the page only with all of them, `opju_connected_pairs`).

import { PAIRED_SHAPES, cleanPairedLook, type PairedImportLook, type PairedShape } from "./statPairedLook";
import type { OriginFigure } from "./originFigureTypes";

const isShape = (s: unknown): s is PairedShape => (PAIRED_SHAPES as readonly unknown[]).includes(s);

/** The frame's width in Origin points, or null where the frame or the page resolution is not decoded. */
function framePt(fig: Pick<OriginFigure, "frame" | "page">): number | null {
  const { frame, page } = fig;
  const res = page?.resx;
  if (!frame || !res || res <= 0 || frame.right <= frame.left) return null;
  return ((frame.right - frame.left) / res) * 72;
}

export function pairedImportLook(fig: OriginFigure): PairedImportLook | undefined {
  const width = framePt(fig);
  const curves = fig.curves ?? [];
  if (!fig.pair_line || width === null || curves.length < 2) return undefined;
  const marks = curves.map((c) => ({ shape: c.symbol, rel: (c.symbolSize ?? 0) / width, color: c.color ?? "" }));
  if (!marks.every((m) => isShape(m.shape))) return undefined;
  return cleanPairedLook({
    marks,
    line: { color: fig.pair_line.color, rel: fig.pair_line.width / width },
    ...(fig.show_legend === false ? {} : { key: { labels: curves.map((c) => c.y) } }), // Origin's default legend names a plot by its column
    ...((fig as OriginFigure & { tick_labels_hidden?: string[] }).tick_labels_hidden?.includes("x") ? { noXLabels: true } : {}),
  });
}
