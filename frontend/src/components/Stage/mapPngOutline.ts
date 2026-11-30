// The polygon ROI's outline in a PNG map export (#1296 leftover). A PNG is the on-screen canvas, and the screen draws
// the polygon as an SVG overlay (MapPolygonOverlay), not on that canvas; so when the Export map dialog says "Polygon
// outline: Yes", the outline is stroked onto a copy of the canvas through the SAME projection the overlay uses
// (`dataToPx` on the live payload and the host's CSS size), solid with a dark halo like the PDF / SVG figure
// (calc/figure_map_polygon.py). A polygon that cannot be projected (a vertex outside the plot area) is refused with
// its reason, never exported without the outline the dialog was asked for.

import { polygonRing, polygonToPx, type Vertex } from "../../lib/roiPolygon";
import type { MapPayload } from "../../lib/mapdataFetch";
import { dataToPx } from "./mapRender";

/** The canvas the PNG saves: `src` with the closed outline over it, or the reason it cannot be drawn. `host` is the
 *  map host's CSS size (what the canvas was painted for); `make` builds the copy (a test hands its own). */
export function canvasWithOutline(
  src: HTMLCanvasElement,
  payload: MapPayload,
  points: readonly Vertex[],
  host: { w: number; h: number },
  make: () => HTMLCanvasElement = () => document.createElement("canvas"),
): HTMLCanvasElement | { problem: string } {
  const ring = polygonRing(points);
  if (!ring) return { problem: "the polygon is not a closed outline" };
  const px = polygonToPx(ring, (x, y) => dataToPx(payload, host.w, host.h, x, y));
  if (!px) return { problem: "the polygon reaches outside the plot area, so its outline cannot be drawn on the PNG (use PDF or SVG)" };
  const out = make();
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext("2d");
  if (!ctx) return { problem: "the PNG could not be drawn" };
  ctx.drawImage(src, 0, 0);
  ctx.scale(src.width / host.w, src.height / host.h); // the canvas is painted at the device pixel ratio
  ctx.lineJoin = "miter";
  ctx.beginPath();
  px.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = "black";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = "white";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  return out;
}
