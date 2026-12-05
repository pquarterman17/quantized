// Text outside a plot area stands on the PAGE colour, not on the plot background: on a page with a colour of its own its ink is
// chosen by that colour's luminance (the contrast rule of the cell labels, `contrastTextColor`), black-ish on a light page and
// light on a dark one, whatever the theme. "Export page" reads the same rule (`calc/figure_page_ink.py`, pinned by
// `tests/fixtures/wire/page_ink.json`). A colour the user set on a text wins; no page colour = no change.

import { contrastTextColor } from "./cellLabels";
import { resolvePlotBg } from "./uplotOpts";

/** `"dark"` ink on a light page, `"light"` ink on a dark page; null for a missing or malformed colour (`#rrggbb`). */
export function pageInkKind(background: string | undefined): "dark" | "light" | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(background ?? "");
  if (!m) return null;
  return contrastTextColor(parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)) === "#000000" ? "dark" : "light";
}

/** The screen's ink for text outside the plot areas of a page coloured `background` (the tick numbers and titles' dim ink, or the full ink). */
export function pageInkColor(background: string | undefined, full = false): string | undefined {
  const kind = pageInkKind(background);
  if (!kind) return undefined;
  const t = resolvePlotBg(kind === "dark" ? "light" : "dark");
  return full ? t.inkColor : t.inkDimColor;
}
