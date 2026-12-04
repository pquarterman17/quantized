// The shape popup's draft (plan item 56, P69 to P74) and what Apply writes: pure functions between a `Shape` and the strings its
// fields hold. Line width and head sizes are in points, as the store keeps them; the head choice is written as the kind too
// (`lib/shapeStyle.ts` says why), and a fill's own opacity is the alpha of its colour (`#rrggbbaa`, which the canvas and the
// export both read natively and which an older release draws the same).
import { DEFAULT_SHAPE_WIDTH, defaultShapeOpacity } from "../../../../lib/shapeLook";
import { readShapeLook } from "../../../../lib/objectLookRead";
import { defaultHeadPt, headEnds, shapeDashId } from "../../../../lib/shapeStyle";
import type { ShapeDash } from "../../../../lib/shapeStyle";
import { isPolyKind } from "../../../../lib/shapePath";
import type { Shape } from "../../../../lib/types";

export type HeadChoice = "none" | "start" | "end" | "both";
export interface ShapeDraft {
  stroke: string | undefined;
  widthPt: string;
  dash: "solid" | "dash" | ShapeDash;
  /** Percent, of the whole shape (line and fill). */
  opacity: string;
  heads: HeadChoice;
  /** Points; the usual head size is shown until it is changed. */
  headLen: string;
  headWid: string;
  headOpen: boolean;
  /** The head's shape: the arrow, or a bar, square, circle or diamond standing on the end point. */
  headShape: "arrow" | NonNullable<NonNullable<Shape["look"]>["hk"]>;
  noFill: boolean;
  fill: string | undefined;
  /** Percent, of the fill colour itself (the colour's own alpha, times the shape's opacity). */
  fillOpacity: string;
  pin: "data" | "page";
}

const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;
const num = (s: string): number | undefined => (s.trim() !== "" && Number.isFinite(Number(s)) ? Number(s) : undefined);
const r2 = (n: number): number => Math.round(n * 100) / 100;
export const isClosedKind = (k: Shape["kind"]): boolean => k === "rect" || k === "ellipse" || k === "polygon";
export const isHeadKind = (k: Shape["kind"]): boolean => k === "arrow" || k === "line" || k === "polyline" || k === "curve" || k === "freehand";

export function headChoiceOf(s: Pick<Shape, "kind" | "look">): HeadChoice {
  const { start, end } = headEnds(s);
  return start && end ? "both" : start ? "start" : end ? "end" : "none";
}

export function draftFromShape(s: Shape): ShapeDraft {
  const fill = s.fill;
  const m = fill ? HEX.exec(fill) : null;
  const d = defaultHeadPt(s.width ?? DEFAULT_SHAPE_WIDTH);
  const k = readShapeLook(s.look);
  return {
    stroke: s.stroke && HEX.test(s.stroke) ? s.stroke.slice(0, 7) : undefined,
    widthPt: String(s.width ?? DEFAULT_SHAPE_WIDTH),
    dash: shapeDashId(s),
    opacity: String(Math.round((s.opacity ?? defaultShapeOpacity(s.kind)) * 100)),
    heads: headChoiceOf(s),
    headLen: String(k?.hl ?? d.len),
    headWid: String(k?.hw ?? d.wid),
    headOpen: !!k?.ho,
    headShape: k?.hk ?? "arrow",
    noFill: fill === "none" || fill === "transparent" || fill === "",
    fill: m ? `#${m[1]}`.toLowerCase() : undefined,
    fillOpacity: String(m?.[2] ? Math.round((parseInt(m[2], 16) / 255) * 100) : 100),
    pin: s.anchor === "page" ? "page" : "data",
  };
}

const HEAD_KEYS: (keyof ShapeDraft)[] = ["heads", "headLen", "headWid", "headOpen", "headShape"];

export function shapePatch(
  s: Shape,
  d: ShapeDraft,
  touched: ReadonlySet<keyof ShapeDraft>,
  conv?: { toPage: Pick<Shape, "x1" | "y1" | "x2" | "y2">; toData: Pick<Shape, "x1" | "y1" | "x2" | "y2"> },
): Partial<Omit<Shape, "id">> {
  const out: Partial<Omit<Shape, "id">> = {};
  if (touched.has("stroke")) out.stroke = d.stroke;
  const w = num(d.widthPt);
  if (touched.has("widthPt") && w !== undefined && w >= 0.1) out.width = r2(w);
  const op = num(d.opacity);
  if (touched.has("opacity") && op !== undefined && op >= 0 && op <= 100) out.opacity = op / 100;
  const look = { ...readShapeLook(s.look) } as NonNullable<Shape["look"]>;
  let lookTouched = false;
  if (touched.has("dash")) {
    out.dash = d.dash === "solid" ? undefined : true; // `dash: true` stays so an older release draws its one dash
    if (d.dash === "solid" || d.dash === "dash") delete look.ds;
    else look.ds = d.dash as NonNullable<Shape["look"]>["ds"];
    lookTouched = true;
  }
  if (isHeadKind(s.kind) && HEAD_KEYS.some((k) => touched.has(k))) {
    lookTouched = true;
    // A size shown as the usual one is stored only once it is typed (or was stored already).
    const hl = touched.has("headLen") || look.hl !== undefined ? num(d.headLen) : undefined;
    const hw = touched.has("headWid") || look.hw !== undefined ? num(d.headWid) : undefined;
    delete look.hd;
    delete look.hl;
    delete look.hw;
    delete look.ho;
    delete look.hk;
    const many = isPolyKind(s.kind); // a many-point shape keeps its kind and always says its ends
    const other = many || (d.heads !== "none" && d.headShape !== "arrow"); // an older release draws such a line plain, never with an arrowhead
    if (!many) out.kind = d.heads === "none" || d.heads === "start" || other ? "line" : "arrow";
    if (d.heads === "start") look.hd = "s";
    if (d.heads === "both") look.hd = "se";
    if (other && d.heads !== "none") {
      look.hd = d.heads === "start" ? "s" : d.heads === "both" ? "se" : "e";
      if (d.headShape !== "arrow") look.hk = d.headShape;
    }
    if (d.heads !== "none") {
      if (hl !== undefined && hl > 0) look.hl = r2(hl);
      if (hw !== undefined && hw > 0) look.hw = r2(hw);
      if (d.headOpen) look.ho = true;
    }
  }
  if (lookTouched) out.look = Object.keys(look).length ? look : undefined;
  if (isClosedKind(s.kind) && (touched.has("fill") || touched.has("noFill") || touched.has("fillOpacity"))) {
    const pct = num(d.fillOpacity);
    if (d.noFill) out.fill = "none";
    else if (!d.fill) out.fill = undefined;
    else {
      const alpha = pct === undefined ? 100 : Math.min(100, Math.max(0, pct));
      out.fill = alpha === 100 ? d.fill : `${d.fill}${Math.round((alpha / 100) * 255).toString(16).padStart(2, "0")}`;
    }
  }
  if (touched.has("pin") && conv && d.pin !== (s.anchor === "page" ? "page" : "data")) {
    Object.assign(out, d.pin === "page" ? { anchor: "page" as const, ...conv.toPage } : { anchor: "data" as const, ...conv.toData });
  }
  return out;
}
