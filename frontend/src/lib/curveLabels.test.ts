// Labels per curve (wave 53): the look rules from the fixture the export reads too (`tests/fixtures/wire/curve_label_look.json`, Python half
// `tests/test_calc_figure_label_look.py`), the layout with one record per curve, the canvas painter, the export wire and the column remap.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { remapStyleChannels as remapStyleLabels } from "./styleChannelRemap";
import type { CurveLabels } from "./curveLabels";
import { cleanCurveLabels, labelLook, labelSlot } from "./pointLabelLayout";
import { pointLabelLayoutFor, pointLabelsOverride, type LabelContext } from "./figurePointLabels";
import { drawPointLabels } from "./pointLabelsDraw";
import type { DataStruct } from "./types";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/curve_label_look.json"), "utf8")) as {
  slot: { look: { position?: never; offset?: number } | null; expect: { dx: number; dy: number; ha: string; va: string } }[];
  read: { raw: unknown; expect: Record<string, unknown> | null }[];
};

describe("label look rules (shared fixture)", () => {
  for (const c of FIX.slot) {
    it(`slot of ${JSON.stringify(c.look)}`, () => {
      const s = labelSlot(c.look);
      expect({ dx: s.dx + 0, dy: s.dy + 0, ha: s.ha, va: s.va === "middle" ? "center" : s.va }).toEqual({ ...c.expect, dx: c.expect.dx + 0, dy: c.expect.dy + 0 });
    });
  }
  for (const c of FIX.read) {
    it(`reads ${JSON.stringify(c.raw)}`, () => {
      const rec = cleanCurveLabels(c.raw === null || typeof c.raw !== "object" ? c.raw : { mode: "all", ...(c.raw as object) });
      expect(rec === null ? null : labelLook(rec)).toEqual(c.expect);
    });
  }
  it("validates a saved record where it is read", () => {
    expect(cleanCurveLabels({ mode: "bogus" })).toBeNull();
    expect(cleanCurveLabels({ mode: "top", key: -1, topN: 1000, every: 1, fmt: "x", digits: 99, avoid: 3 })).toEqual({ mode: "top" });
    expect(cleanCurveLabels({ mode: "every", what: "xy", every: 4, fmt: "fixed", digits: 2, text: "Name" })).toEqual({ mode: "every", what: "xy", every: 4, fmt: "fixed", digits: 2, text: "Name" });
  });
});

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5],
  values: [[10, 20, 100], [11, 22, 101], [12, 24, 102], [13, 26, 103], [14, 28, 104], [15, 30, 105]],
  labels: ["a", "b", "id"], units: ["", "", ""], metadata: {},
};
const VIEW = { xKey: null, yKeys: [0, 1], y2Keys: null, seriesOrder: null, hiddenChannels: [] as number[], xScale: "linear" as const, yScale: "linear" as const, waterfall: 0, waterfallDx: 0, facetKey: null };
const ctx = (styles: Record<number, { labels?: CurveLabels }>, spec: null | { key: number; mode: "all" | "top" | "selected"; topN: number } = null): LabelContext => ({
  dataset: null, data: DATA, view: { ...VIEW, seriesStyles: styles }, spec, groupKey: null, encoding: undefined, selected: null,
});
const texts = (l: { points: { ch: number; text: string }[] }, ch: number) => l.points.filter((p) => p.ch === ch).map((p) => p.text);

describe("the layout with a record per curve", () => {
  it("each curve writes what its own record says", () => {
    const l = pointLabelLayoutFor(ctx({ 0: { labels: { mode: "every", what: "y", every: 2, fmt: "fixed", digits: 1 } }, 1: { labels: { mode: "top", what: "xy", topN: 2 } } }));
    expect(texts(l, 0).sort()).toEqual(["10.0", "12.0", "14.0"]);
    expect(texts(l, 1).sort()).toEqual(["(4, 28.0)".replace(".0", ""), "(5, 30)"].sort());
    const row = pointLabelLayoutFor(ctx({ 1: { labels: { mode: "top", what: "row", topN: 3 } } }));
    expect(texts(row, 1).sort()).toEqual(["4", "5", "6"]); // the worksheet's row numbers, 1-based
    expect(texts(row, 0)).toEqual([]);
    expect(pointLabelLayoutFor(ctx({ 0: { labels: { mode: "all", what: "column", key: 2 } } })).points.map((p) => p.text)).toEqual(["105", "104", "103", "102", "101", "100"]);
  });

  it("the plot-wide setting of an older file is the default of curves without a record; a record of 'off' overrides it", () => {
    const spec = { key: 2, mode: "top" as const, topN: 1 };
    expect(pointLabelLayoutFor(ctx({}, spec)).points.map((p) => `${p.ch}:${p.text}`).sort()).toEqual(["0:105", "1:105"]);
    const off = pointLabelLayoutFor(ctx({ 1: { labels: { mode: "off" } } }, spec));
    expect(off.points.map((p) => p.ch)).toEqual([0]);
  });

  it("a curve without a look draws as ever: its points carry no look", () => {
    const l = pointLabelLayoutFor(ctx({ 0: { labels: { mode: "all", what: "y" } }, 1: { labels: { mode: "all", what: "y", position: "above", size: 10 } } }));
    expect(l.points.filter((p) => p.ch === 0).every((p) => p.look === undefined)).toBe(true);
    expect(l.points.filter((p) => p.ch === 1).every((p) => p.look?.position === "above")).toBe(true);
  });

  it("the export request carries the points and each curve's look by series index, and nothing for a plot nobody labelled", () => {
    const styles = { 1: { labels: { mode: "top" as const, what: "y" as const, topN: 2, position: "below" as const, offset: 5, size: 12, color: "#0000ff", angle: 30 } } };
    const { spec, ...rest } = ctx(styles);
    const ov = pointLabelsOverride(undefined, { ...rest, spec }, false);
    expect(ov?.point_labels?.points.map((p) => [p.s, p.text])).toEqual([[1, "30"], [1, "28"]]);
    expect(ov?.point_labels?.looks).toEqual({ 1: { position: "below", offset: 5, size: 12, color: "#0000ff", angle: 30 } });
    const none = ctx({});
    expect(pointLabelsOverride(undefined, { ...none, spec: null }, false)).toBeUndefined();
  });
});

describe("the canvas painter", () => {
  function plot() {
    const calls: string[] = [];
    const c: Record<string, unknown> = {};
    const ctx2 = new Proxy(c, {
      get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => calls.push(`${k}(${a.join(",")})`)),
      set: (t, k: string, v) => { t[k] = v; if (["font", "textAlign", "textBaseline", "fillStyle"].includes(k)) calls.push(`${k}=${v}`); return true; },
    });
    const u = { ctx: ctx2, bbox: { left: 0, top: 0, width: 200, height: 100 }, series: [{}, { stroke: "#123456" }], valToPos: (v: number) => v * 10, axes: [{ font: "10px mono" }] } as unknown as uPlot;
    return { u, calls };
  }
  it("a look sets the slot, size, colour and turn; no look is the old up-and-right label", () => {
    const { u, calls } = plot();
    const layout = { points: [{ x: 1, y: 2, text: "A", row: 0, ch: 0, s: 0, look: { position: "left" as const, offset: 5, size: 20, color: "#aa0000", angle: 30 } }, { x: 3, y: 4, text: "B", row: 1, ch: 0, s: 0 }], note: null, refusal: null };
    drawPointLabels(u, layout, [0]);
    expect(calls).toContain("textAlign=right");
    expect(calls).toContain("textBaseline=middle");
    expect(calls).toContain("fillStyle=#aa0000");
    expect(calls.some((c) => /^font=20px/.test(c))).toBe(true); // 20 pt at 10 px ticks (10 pt) = 1 px per pt
    expect(calls).toContain("translate(5,20)"); // x = 10 - 5 pt, y = 20 (left: no vertical offset)
    expect(calls.filter((c) => c.startsWith("rotate"))).toHaveLength(1);
    expect(calls).toContain("fillText(B,33,37)"); // the old slot: x + 3 * k, y - 3 * k
  });
});

describe("a label column follows a column removal", () => {
  it("shifts the key, drops a record whose column went, leaves text and Y/X/row records alone", () => {
    const styles = { 0: { labels: { mode: "top" as const, what: "column" as const, key: 3 } }, 1: { labels: { mode: "top" as const, what: "column" as const, key: 1 } }, 2: { labels: { mode: "top" as const, text: "Name" } }, 3: { labels: { mode: "all" as const, what: "y" as const } } };
    const out = remapStyleLabels({ ...styles }, (c) => (c === 1 ? null : c > 1 ? c - 1 : c));
    expect(out[0]?.labels?.key).toBe(2);
    expect(out[1]).toEqual({});
    expect(out[2]?.labels).toEqual(styles[2].labels);
    expect(out[3]?.labels).toEqual(styles[3].labels);
    expect(remapStyleLabels({ ...styles }, (c) => c)).toEqual(styles);
  });
});
void vi;

describe("formats and templates", () => {
  it("a template or format does not carry a curve's labels (a label column is one sheet's layout)", async () => {
    const { portableStyle } = await import("./graphFormat");
    expect(portableStyle({ color: "#f00", labels: { mode: "top", what: "column", key: 2 } })).toEqual({ color: "#f00" });
  });
});

describe("Avoid overlaps per curve (shared fixture)", () => {
  const FIXA = (JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/curve_label_avoid.json"), "utf8")) as { x: number[]; y0: number[]; y1: number[]; styles: Record<number, { labels: CurveLabels }>; wire_points: unknown[]; wire_looks: unknown; wire_avoid: unknown });
  const data: DataStruct = { time: FIXA.x, values: FIXA.x.map((_, i) => [FIXA.y0[i], FIXA.y1[i]]), labels: ["a", "b"], units: ["", ""], metadata: {} };
  const c: LabelContext = { dataset: null, data, view: { ...VIEW, seriesStyles: FIXA.styles }, spec: null, groupKey: null, encoding: undefined, selected: null };

  it("only the curves that ask are placed: their points are flagged, the others stay plain, and the export request is the fixture's", () => {
    const l = pointLabelLayoutFor(c);
    expect(l.points.map(({ x, y, text, s, av }) => ({ x, y, text, s, ...(av ? { av } : {}) }))).toEqual(FIXA.wire_points);
    expect(l.note).toBeNull(); // the placed ones are never thinned
    const pl = pointLabelsOverride(undefined, c, false)?.point_labels;
    expect(pl?.points).toEqual(FIXA.wire_points);
    expect(pl?.looks).toEqual(FIXA.wire_looks);
    expect(pl?.avoid).toEqual(FIXA.wire_avoid);
  });

  it("all curves asking is the old plot-wide behaviour: no flags", () => {
    const styles = { 0: FIXA.styles[0], 1: { labels: { ...FIXA.styles[1].labels, avoid: FIXA.styles[0].labels.avoid } } };
    const l = pointLabelLayoutFor({ ...c, view: { ...VIEW, seriesStyles: styles } });
    expect(l.points.some((p) => p.av)).toBe(false);
    expect(l.avoid).toBeDefined();
  });

  it("the painter places the flagged points with their own size and leaves the plain ones where they are", () => {
    const calls: string[] = [];
    const store: Record<string, unknown> = { font: "" };
    const ctx2 = new Proxy(store, {
      get: (t, k: string) => (k === "measureText" ? (s: string) => ({ width: s.length * 5 }) : k in t ? t[k] : (...a: unknown[]) => calls.push(`${k}(${a.join(",")})`)),
      set: (t, k: string, v) => { t[k] = v; if (k === "font") calls.push(`font=${v}`); return true; },
    });
    const u = { ctx: ctx2, bbox: { left: 0, top: 0, width: 300, height: 200 }, series: [{}, { stroke: "#111111" }, { stroke: "#222222" }], valToPos: (v: number, s: string) => (s === "x" ? v * 40 : 200 - v * 3), axes: [{ font: "10px mono" }] } as unknown as uPlot;
    const l = pointLabelLayoutFor(c);
    drawPointLabels(u, { ...l, avoid: { leaderDistance: 1.5, leaderWidth: 0.75, leaderDashed: false } }, [0, 1]);
    const text = calls.filter((x) => x.startsWith("fillText"));
    expect(text).toHaveLength(8);
    expect(calls.some((x) => /^font=12px/.test(x))).toBe(true); // curve 1's 12 pt label, drawn plainly (translate + fillText at 0,0)
  });
});
