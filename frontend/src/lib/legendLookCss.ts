// The legend box's look as CSS: the ONE place the screen reads `PlotView.legendLook` (through `readLegendLook`), for the live legend,
// a background window's and a panel's. The export reads the same object through `legendLookWire`; the two are pinned against each
// other by `tests/fixtures/wire/legend_look.json`. Nothing set draws nothing extra: the legend is the one it always was.
import type { CSSProperties } from "react";

import { legendAutoText, readLegendLook, type LegendLook } from "./legendLookRead";

/** A family name as a CSS font stack: quoted, with a fallback of its OWN class (a serif name falls back to serif, a fixed-width one to
 *  monospace), so a font that is not installed still draws as the kind the user chose. The export names the same classes
 *  (`calc/figure_legend_look.py`). */
const SERIF = /serif|times|georgia|garamond|cambria|palatino|book antiqua|baskerville|constantia/i;
const MONO = /mono|courier|consolas|menlo|monaco|lucida console/i;
export function familyStack(name: string): string {
  const kind = MONO.test(name) ? "monospace" : /sans/i.test(name) ? "sans-serif" : SERIF.test(name) ? "serif" : "sans-serif";
  return `"${name.replace(/["\\]/g, "")}", ${kind}`;
}

const rgba = (hex: string, a: number): string => `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;

/** The box's inline style for `look` (read here). A frame colour or width puts the line on (1 px when no width), width 0 takes it off; a
 *  background replaces the glass (and its blur) with the colour at its opacity; family, colour, swatch and gap ride custom properties. */
export function legendLookCss(raw: unknown): CSSProperties {
  const l = readLegendLook(raw);
  if (!l) return {};
  const css: Record<string, string | number> = {};
  if (l.frameWidth !== undefined || l.frameColor) {
    css.borderWidth = l.frameWidth ?? 1;
    css.borderStyle = l.frameWidth === 0 ? "none" : "solid";
    if (l.frameColor) css.borderColor = l.frameColor;
  }
  if (l.bg) {
    css.background = rgba(l.bg, l.bgOpacity ?? 1);
    css.backdropFilter = "none";
  }
  if (l.family) css.fontFamily = familyStack(l.family);
  const ink = l.color ?? legendAutoText(l);
  if (ink) css["--lg-color"] = ink;
  if (l.swatch) {
    css["--lg-sw"] = `${l.swatch}em`;
    css["--lg-sh"] = "auto";
  }
  if (l.gap !== undefined) css["--lg-gap"] = `${l.gap}em`;
  return css as CSSProperties;
}

/** How the rows split into columns, as matplotlib splits them (`calc/figure_legend_look.column_sizes`: the first columns take the
 *  extra rows); null = one column, the box as it was. `oneRow` makes a column of each row. */
export function legendColumnSizes(l: LegendLook | undefined, n: number): number[] | null {
  const cols = l?.oneRow ? n : l?.columns ?? 1;
  if (cols < 2 || n < 2) return null;
  const c = Math.min(cols, n);
  const [rows, big] = [Math.floor(n / c), n % c];
  return Array.from({ length: c }, (_, k) => rows + (k < big ? 1 : 0));
}

