// The legend swatch of one of Origin's other symbol shapes and of a symbol with an inside (item 55): the outline the canvas and the export
// draw (`symbolGeometry.KIND_OUTLINE`, `markers.markerSubpaths`) as SVG, with the interior drawn as `symbolPainter` stamps it (the body in
// the fill colour, a plus / X / line / dot or the half in the edge colour, clipped to the shape, the outline over it). Lazy: the marks chunk,
// so `LegendSample` asks `marks()?.lookSwatch(...)` and a plot with none of these pays nothing.

import { createElement as h } from "react";
import type { ReactElement, SVGProps } from "react";

import { markerSubpaths } from "./markers";
import { KIND_OUTLINE, isOpenKind, validKind } from "./symbolGeometry";
import { validInterior } from "./symbolLook";
import { isClosedShape } from "./symbolPainter";
import type { MarkerKind, SeriesStyle } from "./seriesStyleTypes";

/** The swatch of the style's shape centred at (cx, cy) with radius r, or null when it is neither a kind nor has an interior (the caller draws it). */
export function lookSwatch(style: SeriesStyle, shape: string, cx: number, cy: number, r: number, face: string | undefined, common: SVGProps<SVGElement>): ReactElement | null {
  const kind = validKind(style.markerKind) ? (style.markerKind as MarkerKind) : null;
  const name = kind ?? shape;
  const interior = validInterior(style.markerInterior) && isClosedShape(name) ? style.markerInterior : null;
  if (!kind && !interior) return null;
  const sub: [number, number][][] = kind ? [KIND_OUTLINE[kind]] : name === "circle" ? [] : markerSubpaths(name as never, 0, 0, 1);
  const pts = (poly: [number, number][]) => poly.map(([x, y]) => `${cx + x * r},${cy + y * r}`).join(" ");
  const body = (extra: object = {}) => (name === "circle" ? h("circle", { cx, cy, r, ...extra }) : h("polygon", { points: pts(sub[0]), ...extra }));
  if (kind && isOpenKind(kind)) return h("polyline", { points: pts(sub[0]), fill: "none", ...common });
  if (!interior) return body({ fill: face, ...common });
  const id = `qzk-in-${name}-${interior}-${cx}-${cy}-${r}`; // the clip has the swatch's own place and size: two swatches share an id only when they are equal
  const edge = (common.stroke as string | undefined) ?? "currentColor";
  const big = 2 * r;
  const stroke = { stroke: edge, strokeWidth: common.strokeWidth ?? 1 };
  const over: ReactElement =
    interior === "dot" ? h("circle", { cx, cy, r: r * 0.3, fill: edge })
    : interior === "smalldot" ? h("circle", { cx, cy, r: Math.max(r * 0.08, 0.5), fill: edge })
    : interior === "halfleft" ? h("rect", { x: cx, y: cy - big, width: big, height: 2 * big, fill: edge })
    : interior === "halfright" ? h("rect", { x: cx - big, y: cy - big, width: big, height: 2 * big, fill: edge })
    : interior === "halftop" ? h("rect", { x: cx - big, y: cy, width: 2 * big, height: big, fill: edge })
    : interior === "halfbottom" ? h("rect", { x: cx - big, y: cy - big, width: 2 * big, height: big, fill: edge })
    : h("path", {
        d: interior === "plus" ? `M${cx - big} ${cy}H${cx + big}M${cx} ${cy - big}V${cy + big}`
          : interior === "cross" ? `M${cx - big} ${cy - big}L${cx + big} ${cy + big}M${cx - big} ${cy + big}L${cx + big} ${cy - big}`
          : interior === "hline" ? `M${cx - big} ${cy}H${cx + big}` : `M${cx} ${cy - big}V${cy + big}`,
        fill: "none", ...stroke,
      });
  return h("g", null,
    body({ fill: face, stroke: "none" }),
    h("clipPath", { id }, body()),
    h("g", { clipPath: `url(#${id})` }, over),
    body({ fill: "none", ...common }));
}
