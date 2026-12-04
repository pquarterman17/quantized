// The legend swatch of one of Origin's other symbol shapes (item 55): the outline the canvas and the export draw
// (`symbolGeometry.KIND_OUTLINE`) as an SVG polygon, or a polyline for the two bars. Lazy: the marks chunk, so `LegendSample`
// asks `marks()?.kindSwatch(...)` and a plot with none of these shapes pays nothing.

import { createElement as h } from "react";
import type { ReactElement, SVGProps } from "react";

import type { MarkerKind } from "./seriesStyleTypes";
import { KIND_OUTLINE, isOpenKind, validKind } from "./symbolGeometry";

/** The swatch of `kind` centred at (cx, cy) with radius r, or null for a kind this build does not draw. */
export function kindSwatch(kind: unknown, cx: number, cy: number, r: number, face: string | undefined, common: SVGProps<SVGElement>): ReactElement | null {
  if (!validKind(kind)) return null;
  const points = KIND_OUTLINE[kind as MarkerKind].map(([x, y]) => `${cx + x * r},${cy + y * r}`).join(" ");
  return isOpenKind(kind) ? h("polyline", { points, fill: "none", ...common }) : h("polygon", { points, fill: face, ...common });
}
