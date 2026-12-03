// Origin page labels on a spatial page (F-366, F-368): the "(a)" Origin pins to the PAGE above and left of a panel. Each
// is `{u, v}`, its top-left corner as fractions of its OWN panel's frame (u from the frame's left edge, v down from its top
// edge; negative above / left of it), so it stays beside that panel in every fit mode, after a resize and in both exports.
// `pageLabelXY` is the ONE position function: the stage's text layer calls it with the panel's frame in pixels, and the
// export's `calc/figure_page_labels.page_label_xy` is the same arithmetic on the page-normalised frame. Both are pinned by
// `tests/fixtures/wire/page_labels.json`. Lazy: only the spatial stage, its apply and the page export reach this.
import { hasMarkup } from "./richtext";

/** A frame rectangle in any unit with a top-left origin. */
export interface FrameRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** One label of a spatial panel. `figureId` and `index` name where it lives (the figure entry's `page_notes`). */
export interface PageLabel {
  text: string;
  u: number;
  v: number;
  figureId: string;
  index: number;
}

/** The label's corner in `frame`'s own units: `left + u * width`, `top + v * height`. */
export const pageLabelXY = (frame: FrameRect, l: Pick<PageLabel, "u" | "v">): { x: number; y: number } => ({
  x: frame.left + l.u * frame.width,
  y: frame.top + l.v * frame.height,
});

type Source = { id: string; figure: { page_notes?: { text: string; u: number; v: number }[] } };

/** The labels of one panel: the notes of every figure entry it stands for. A label whose text holds the `$...$` markup is
 *  not drawn (the layer shows plain text), and neither is one with a non-finite position. */
export function pageLabelsFor(figureIds: readonly string[] | undefined, entries: readonly Source[]): PageLabel[] {
  const out: PageLabel[] = [];
  for (const id of figureIds ?? []) {
    entries.find((e) => e.id === id)?.figure.page_notes?.forEach((n, index) => {
      if (n.text.trim() && !hasMarkup(n.text) && Number.isFinite(n.u) && Number.isFinite(n.v)) {
        out.push({ text: n.text, u: n.u, v: n.v, figureId: id, index });
      }
    });
  }
  return out;
}
