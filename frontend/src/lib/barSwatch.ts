// The legend swatch of a bar or an area that has a look (wave 50): a filled box with its border and its pattern, as the canvas
// (`lib/barLook.ts`) and the export (matplotlib's own legend handler on the same patch) draw them. Lazy: the marks chunk, so
// `LegendSample` asks `marks()?.barSwatch(...)` and a plot with no look pays nothing. The fill is not contrast-guarded (the author's
// white bar with a border stays white); the border is the colour the canvas draws.

import { createElement as h, useId } from "react";
import type { ReactElement } from "react";

import { LEGEND_SWATCH_INSET } from "./legendSwatchInset";
import { barLookSpec, type BarLook } from "./barLook";
import { cleanGradient, gradientAxis, gradientStopList } from "./barGradient";
import { DEFAULT_PATTERN_GAP, DEFAULT_PATTERN_WIDTH, dotRadius, snappedGap } from "./fillPattern";
import type { SeriesStyle } from "./seriesStyleTypes";

const css = (c: string): string => (c.startsWith("--") ? `var(${c})` : c);

/** The swatch lines of one tile of side `g` (SVG user units = points). */
function tileLines(pattern: string, g: number): string {
  const d: string[] = [];
  if (pattern === "forward" || pattern === "cross") for (const c of [0, g, 2 * g]) d.push(`M${c} 0L${c - g} ${g}`);
  if (pattern === "backward" || pattern === "cross") for (const c of [0, g, 2 * g]) d.push(`M${g - c} 0L${2 * g - c} ${g}`);
  if (pattern === "horizontal" || pattern === "grid") d.push(`M0 ${g / 2}H${g}`);
  if (pattern === "vertical" || pattern === "grid") d.push(`M${g / 2} 0V${g}`);
  return d.join("");
}

interface SwatchProps {
  style: SeriesStyle;
  color: string;
  /** The legend look's swatch length in ems (`LegendSample`'s `lenEm`); absent = 24 units. */
  lenEm?: number;
}

/** A histogram series with no look of its own: the plain translucent box in its colour, as the export draws it. */
const PLAIN: BarLook = { patternWidth: DEFAULT_PATTERN_WIDTH, patternGap: DEFAULT_PATTERN_GAP };
/** A bar curve with no look of its own: the export's plain bar, a box in the curve's colour at 0.7 with no border. */
const PLAIN_BAR: BarLook = { ...PLAIN, edge: "none" };

/** The swatch as a component (it needs a unique id for its pattern). */
export function BarSwatch({ style, color, lenEm }: SwatchProps): ReactElement | null {
  const id = useId();
  const look = barLookSpec(style) ?? (style.hist ? PLAIN : style.bars ? PLAIN_BAR : null);
  if (!look) return null;
  const alpha = look.alpha ?? 0.7;
  const fill = look.fill === "none" ? "none" : css(look.fill ?? color);
  const bars = !!style.bars || !!style.hist; // an area has no border of its own: the box is edged with its line; a histogram's bars have
  const edge = bars && look.edge === "none" ? "none" : css((bars && look.edge) || color);
  const w = (bars ? look.edgeWidth : null) ?? Math.min(2, style.width ?? 1.5);
  const g = snappedGap(look.patternGap);
  const ink = css(look.patternColor ?? (edge !== "none" ? edge : color));
  const wide = lenEm ? Math.round(lenEm * 15) : 24;
  const box = { x: LEGEND_SWATCH_INSET, y: 1.5, width: wide - 2 * LEGEND_SWATCH_INSET, height: 9 }; // as long as the line's swatch (LegendSample draws it from x = 1)
  // A bar shaded by a colour map or a lightness ramp (F-1360 / F-1390, F-1440): Origin's swatch holds the bar's own ramp over the swatch's box, same direction and
  // stops (fitted on 40 of its specimens, rms 0.6 to 8 of 255), opaque like the bar; the pattern's lines and the border go over it as on a plain swatch.
  const gradient = bars ? cleanGradient(style.fillGradient) : undefined;
  const kids: ReactElement[] = [];
  if (gradient) {
    const gid = `qzk-grad${id.replace(/:/g, "")}`;
    const a = gradientAxis(gradient.dir);
    kids.push(h("defs", { key: "gd" }, h("linearGradient", { id: gid, x1: a.x0, y1: a.y0, x2: a.x1, y2: a.y1 }, ...gradientStopList(gradient).map(([o, c]) => h("stop", { key: o, offset: o, stopColor: c })))));
    kids.push(h("rect", { key: "f", ...box, fill: `url(#${gid})`, stroke: "none" }));
  } else kids.push(h("rect", { key: "f", ...box, fill, fillOpacity: fill === "none" ? 0 : alpha, stroke: "none" }));
  if (look.pattern) {
    const pid = `qzk-pat${id.replace(/:/g, "")}`;
    const inner = look.pattern === "dots"
      ? h("circle", { cx: g / 2, cy: g / 2, r: dotRadius(look.patternGap, look.patternWidth), fill: ink })
      : h("path", { d: tileLines(look.pattern, g), stroke: ink, strokeWidth: Math.max(0.5, look.patternWidth), fill: "none" });
    kids.push(h("defs", { key: "d" }, h("pattern", { id: pid, patternUnits: "userSpaceOnUse", width: g, height: g }, inner)));
    kids.push(h("rect", { key: "p", ...box, fill: `url(#${pid})`, stroke: "none" }));
  }
  if (edge !== "none" && w > 0) kids.push(h("rect", { key: "e", ...box, fill: "none", stroke: edge, strokeWidth: Math.min(2.5, w), strokeDasharray: !bars && style.line === "dotted" ? "1.5 2" : undefined }));
  return h("svg", { className: "ln qzk-legend-sample", viewBox: `0 0 ${wide} 12`, "aria-hidden": true, "data-bar": "true", "data-line": "false", "data-marker": "none" }, ...kids);
}

/** The swatch element of a bar / area series that has a look, else null (the plain swatch is drawn). */
export function barSwatch(style: SeriesStyle | undefined, color: string, lenEm?: number): ReactElement | null {
  if (!style || !(style.bars || style.hist || (style.fill && style.fill !== "none")) || !(barLookSpec(style) || style.hist || style.bars)) return null;
  return h(BarSwatch, { style, color, lenEm });
}
