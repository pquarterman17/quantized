// Where one imported panel stands on its page (`PanelView.place`, lib/panelViews.ts): the "Arrange panels" model, pure.
//
// A place is the panel's FRAME (the plot area, Origin's layer box) as `[left, top, width, height]`, fractions of the PAGE with the
// origin at its top left: exactly the coordinates `SpatialPanel.pageRect` holds and the page export sends as `page_rect`. So there is
// one number for the screen and the file. `applyPlaces` lays the places over the import's frames inside `resolveSpatialViews`, the
// function the screen, "Export page", a kept window and the popup all read; a page with no place comes back as the same array.
//
// Rules (docs/panels_own_contract.md, section 11):
//  - a place is read like every other override: valid or ignored. Valid = a size of at least 0.5 % of the page and at most twice it,
//    the corner on the page, and at least half of the frame on it (`visiblePageRect`, the rule the export already applies);
//  - nothing is placed on a page whose panels do not ALL have a page position (the arrangement would be a guess);
//  - an inset with no place of its own keeps its spot inside its parent's frame when the parent moves or is resized;
//  - the frames' bounding box and aspect (`frameRect`, `layoutAspect`, what the "Fit" and "Fill" modes read) are then derived from
//    the places, for every panel, so those modes show the same arrangement;
//  - overlap is allowed; the one that is lower on the page, then further right, then smaller, is on top (`stackingOrder`, the order the
//    export draws them in).

import type { SpatialPanel } from "./multipanel";
import type { NormalizedFrameRect } from "./originPanels";
import { visiblePageRect } from "./panelLayout";

export type PlaceRect = [left: number, top: number, width: number, height: number];

/** The smallest and largest frame, as a share of the page, a place may hold. */
export const MIN_PLACE = 0.005;
export const MAX_PLACE = 2;

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export const placeRect = (p: PlaceRect): NormalizedFrameRect => ({ left: p[0], top: p[1], width: p[2], height: p[3] });
export const placeOfRect = (r: NormalizedFrameRect): PlaceRect => [r.left, r.top, r.width, r.height];

/** Why a rect cannot be a place, or null when it can. */
export function placeIssue(p: readonly number[]): string | null {
  if (p.length !== 4 || !p.every(fin)) return "left, top, width and height must be numbers";
  const [, , w, h] = p;
  if (w < MIN_PLACE || h < MIN_PLACE) return `a panel is at least ${MIN_PLACE * 100} % of the page wide and high`;
  if (w > MAX_PLACE || h > MAX_PLACE) return "a panel is at most twice the page wide or high";
  if (!visiblePageRect({ left: p[0], top: p[1], width: w, height: h })) return "the panel must start on the page, with at least half of its width and height on it";
  return null;
}

/** A stored place as it is read: a valid one, else undefined (never clamped). */
export const placeOf = (v: unknown): PlaceRect | undefined =>
  Array.isArray(v) && v.length === 4 && v.every(fin) && placeIssue(v) === null ? [v[0], v[1], v[2], v[3]] : undefined;

/** `a` and `b` are the same place to 9 digits (an edit that lands back on the import's frame is no override). */
export const samePlace = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1e-9);

/** Can this page be arranged: every panel has a page position and the page's aspect is known? Else the reason. */
export function arrangeRefusal(panels: readonly SpatialPanel[] | null): string | null {
  if (!panels || panels.length === 0) return "Arrange panels needs an imported page.";
  if (panels.some((p) => !p.pageRect || !p.pageAspect)) return "This page has no decoded place for every panel, so there is nothing to move them from.";
  return null;
}

/** Where an inset goes when its parent moves from `from` to `to`: the same share of the parent's frame, in its new place. */
function follow(inset: NormalizedFrameRect, from: NormalizedFrameRect, to: NormalizedFrameRect): NormalizedFrameRect {
  const sx = to.width / from.width;
  const sy = to.height / from.height;
  return { left: to.left + (inset.left - from.left) * sx, top: to.top + (inset.top - from.top) * sy, width: inset.width * sx, height: inset.height * sy };
}

/** The panels with their places laid over the import's frames; the same array when no place is set or the page cannot be arranged. */
export function applyPlaces(panels: readonly SpatialPanel[], places: readonly (PlaceRect | undefined)[]): readonly SpatialPanel[] {
  if (!places.some((p) => p !== undefined) || arrangeRefusal(panels) !== null) return panels;
  const rects: NormalizedFrameRect[] = [];
  const done: boolean[] = [];
  const at = (i: number, depth = 0): NormalizedFrameRect => {
    if (done[i]) return rects[i];
    const p = panels[i];
    let r = p.pageRect!;
    const own = places[i];
    if (own) r = placeRect(own);
    else if (p.inset && depth < 8) {
      const parent = at(p.inset.parent, depth + 1);
      const was = panels[p.inset.parent]?.pageRect;
      if (was && parent !== was) {
        const moved = follow(r, was, parent);
        if (placeIssue(placeOfRect(moved)) === null) r = moved;
      }
    }
    rects[i] = r;
    done[i] = true;
    return r;
  };
  const rs = panels.map((_p, i) => at(i));
  // the frames' bounding box: what "Fit" and "Fill" lay out, and the aspect of its box in the page's own units
  const x0 = Math.min(...rs.map((r) => r.left));
  const y0 = Math.min(...rs.map((r) => r.top));
  const bw = Math.max(...rs.map((r) => r.left + r.width)) - x0;
  const bh = Math.max(...rs.map((r) => r.top + r.height)) - y0;
  return panels.map((p, i) => {
    const r = rs[i];
    const moved = r !== p.pageRect;
    return {
      ...p,
      ...(moved ? { pageRect: r, placed: true as const } : {}),
      frameRect: { left: (r.left - x0) / bw, top: (r.top - y0) / bh, width: r.width / bw, height: r.height / bh },
      layoutAspect: (bw * p.pageAspect!) / bh,
    };
  });
}

/** Each panel's stacking value, back to front, as the export paints them (`calc/figure_page`): in order top to bottom, then left to
 *  right, the larger first on a tie (`_rect_sort_key`), the later on top; a frame that lies inside an EARLIER one (and is not the
 *  same rectangle) is an inset and is painted above all the others (`rect_inside`). */
export function stackingOrder(panels: readonly Pick<SpatialPanel, "pageRect">[]): number[] {
  const key = (i: number): [number, number, number] => {
    const r = panels[i].pageRect;
    return r ? [r.top, r.left, -r.width * r.height] : [0, 0, 0];
  };
  const order = panels.map((_p, i) => i).sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2] || a - b;
  });
  const eps = 1e-9;
  const z: number[] = [];
  order.forEach((i, pos) => {
    const r = panels[i].pageRect;
    const inside = !!r && order.slice(0, pos).some((j) => {
      const o = panels[j].pageRect;
      if (!o) return false;
      const within = r.left >= o.left - eps && r.top >= o.top - eps && r.left + r.width <= o.left + o.width + eps && r.top + r.height <= o.top + o.height + eps;
      const same = Math.abs(r.left - o.left) < eps && Math.abs(r.top - o.top) < eps && Math.abs(r.width - o.width) < eps && Math.abs(r.height - o.height) < eps;
      return within && !same;
    });
    z[i] = pos + 1 + (inside ? panels.length : 0);
  });
  return z;
}

/** The page's size in `unit`: the fraction a length of `value` is, per axis. `null` = percent. */
export interface PlaceUnits {
  unit: string | null;
  width: number;
  height: number;
}

/** A place as typed: four numbers in the units (percent when `u.unit` is null), in the order left, top, width, height. */
export const placeToUnits = (p: PlaceRect, u: PlaceUnits): [number, number, number, number] => {
  const sx = u.unit === null ? 100 : u.width;
  const sy = u.unit === null ? 100 : u.height;
  return [p[0] * sx, p[1] * sy, p[2] * sx, p[3] * sy];
};
export const placeFromUnits = (v: readonly number[], u: PlaceUnits): PlaceRect => {
  const sx = u.unit === null ? 100 : u.width;
  const sy = u.unit === null ? 100 : u.height;
  return [v[0] / sx, v[1] / sy, v[2] / sx, v[3] / sy];
};
