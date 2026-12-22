import { describe, expect, it } from "vitest";

import { bracketRects, depthOfX, MIN_HIT, neighbourLayer, stripOf, stripRects, xOfDepth } from "./reflWsStrip";
import type { WsLayer, WsRepeat } from "./reflWsTypes";

const P = (value: number) => ({ value, vary: false, min: null, max: null });
const layer = (id: string, thickness: number, perSample: WsLayer["perSample"] = {}): WsLayer => ({ id, name: id, preset: "", thickness: P(thickness), sld: P(1), isld: P(0), roughness: P(3), msld: P(0), mangle: P(0), perSample });
// ambient, three films top to bottom, substrate
const stack = [layer("air", 0), layer("top", 60), layer("mid", 140), layer("low", 25), layer("si", 0)];
const frame = { left: 40, width: 600, top: 10, height: 100, min: -50, max: 250 };

describe("stripOf", () => {
  it("lays the films out from the substrate surface by their own thicknesses (not symmetric)", () => {
    const s = stripOf(stack, undefined);
    expect(s.layers.map((l) => [l.layerId, l.from, l.to])).toEqual([["si", -Infinity, 0], ["low", 0, 25], ["mid", 25, 165], ["top", 165, 225], ["air", 225, Infinity]]);
    expect(s.total).toBe(225);
  });
  it("uses the thickness of the data set's own sample", () => {
    const own = stack.map((l) => (l.id === "mid" ? { ...l, perSample: { S2: { thickness: P(100) } } } : l));
    expect(stripOf(own, undefined, "S2").total).toBe(185);
    expect(stripOf(own, undefined, "S1").total).toBe(225);
  });
  it("draws every repeat of a superlattice, from the substrate, with one bracket and a total that drift does not change", () => {
    const rows = [layer("air", 0), layer("a", 30), layer("b", 15), layer("si", 0)];
    const g: WsRepeat = { id: "repeat-1", layerIds: ["a", "b"], count: 4, drift: { on: true, thickness: P(0.4), roughness: P(0) } };
    const s = stripOf(rows, [g]);
    const films = s.layers.filter((l) => l.kind === "film");
    expect(films).toHaveLength(8);
    expect(s.total).toBeCloseTo(180, 9);
    expect(s.brackets).toEqual([{ key: "repeat-1", from: 0, to: s.total, count: 4 }]);
    // the surface-side period is thinner by the drift: 1 - 0.4/2 of the mean, the substrate-side one 1 + 0.4/2
    const a = films.filter((l) => l.layerId === "a").map((l) => l.to - l.from);
    expect(a[0]).toBeCloseTo(30 * 1.2, 9);
    expect(a[a.length - 1]).toBeCloseTo(30 * 0.8, 9);
    // each repeat has its own key, and every repeat of a row selects the same layer
    expect(new Set(films.map((l) => l.key)).size).toBe(8);
    expect(new Set(films.filter((l) => l.layerId === "a").map((l) => l.layerId)).size).toBe(1);
  });
});

describe("stripRects", () => {
  it("lines up with the plot's axis to the pixel: a layer edge sits at the pixel the axis gives its depth", () => {
    const r = stripRects(stripOf(stack, undefined), frame);
    const mid = r.find((x) => x.layer.layerId === "mid") as (typeof r)[number];
    expect(mid.x).toBeCloseTo(xOfDepth(frame, 25), 9);
    expect(mid.x + mid.w).toBeCloseTo(xOfDepth(frame, 165), 9);
    expect(depthOfX(frame, xOfDepth(frame, 77.5))).toBeCloseTo(77.5, 9);
    expect(r[0].x).toBe(frame.left); // the substrate starts at the plot area's left edge
    const last = r[r.length - 1];
    expect(last.x + last.w).toBeCloseTo(frame.left + frame.width, 9);
  });
  it("follows a zoom and cuts what is out of range", () => {
    const zoom = { ...frame, min: 20, max: 100 };
    const r = stripRects(stripOf(stack, undefined), zoom);
    expect(r.map((x) => x.layer.layerId)).toEqual(["low", "mid"]);
    expect(r[0].x).toBe(zoom.left);
    expect(r[1].x + r[1].w).toBeCloseTo(zoom.left + zoom.width, 9);
  });
  it("names a layer only where its name fits", () => {
    const r = stripRects(stripOf([...stack.slice(0, 3), layer("oxide", 4), ...stack.slice(3)], undefined), frame);
    expect(r.find((x) => x.layer.layerId === "mid")?.named).toBe(true);
    expect(r.find((x) => x.layer.layerId === "oxide")?.named).toBe(false); // 4 A is 8 px: a sliver, named on hover
  });
  it("keeps every sliver clickable: at least MIN_HIT wide, the hit areas tile the plot area, wide neighbours keep their minimum", () => {
    const thin = [layer("air", 0), layer("film", 300), layer("sliver", 1), layer("film2", 200), layer("tiny", 0.5), layer("si", 0)];
    const r = stripRects(stripOf(thin, undefined), { ...frame, width: 500, min: -50, max: 550 });
    for (const x of r) if (x.layer.kind === "film" && x.w < MIN_HIT) expect(x.hitW).toBeGreaterThanOrEqual(MIN_HIT - 1e-9);
    for (let i = 1; i < r.length; i++) expect(r[i].hitX).toBeCloseTo(r[i - 1].hitX + r[i - 1].hitW, 9);
    expect(r[0].hitX).toBeCloseTo(frame.left, 9);
    const sum = r.reduce((a, x) => a + x.hitW, 0);
    expect(sum).toBeCloseTo(500, 6);
    for (const x of r) if (x.w >= MIN_HIT * 2) expect(x.hitW).toBeGreaterThanOrEqual(MIN_HIT);
  });
});

describe("brackets and keyboard", () => {
  it("places a bracket over a group", () => {
    const rows = [layer("air", 0), layer("a", 30), layer("b", 15), layer("si", 0)];
    const g: WsRepeat = { id: "repeat-1", layerIds: ["a", "b"], count: 3 };
    const b = bracketRects(stripOf(rows, [g]), frame);
    expect(b).toHaveLength(1);
    expect(b[0].count).toBe(3);
    expect(b[0].x).toBeCloseTo(xOfDepth(frame, 0), 9);
  });
  it("moves to the neighbouring layer towards the surface or the substrate, and stops at the ends", () => {
    const s = stripOf(stack, undefined);
    expect(neighbourLayer(s, "low", 1)).toBe("mid");
    expect(neighbourLayer(s, "mid", -1)).toBe("low");
    expect(neighbourLayer(s, "air", 1)).toBe("air");
    expect(neighbourLayer(s, null, 1)).toBe("si");
  });
});
