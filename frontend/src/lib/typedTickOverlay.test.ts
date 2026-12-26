import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { axisDraft, axisPatch } from "./axisDialogModel";
import type { AxisFormat, CustomTicks } from "./axisFormat";
import { sanitizeAxisExtras } from "./axisFormatRead";
import { captureGraphFormat, graphFormatPatch, sanitizeGraphFormat } from "./graphFormat";
import { defaultPlotView } from "./plotview";
import { applyTypedOverlay, crowdedLabels } from "./typedTickOverlay";

// Figure_3's X axis: increment 813, "10" at 10, "300" at 285, no number at the begin
const F3: CustomTicks = { at: [0, 10, 285], labels: ["", "10", "300"], origin: true };

/** The ticks and labels of a 400 px X axis over [min, max] whose fixed increment is `step`. */
function drawn(min: number, max: number, step: number, incr: number, custom = F3): Record<number, string> {
  const axis = {
    font: "12px sans-serif",
    splits: () => Array.from({ length: 20 }, (_, k) => (Math.ceil(min / step) + k) * step).filter((v) => v <= max),
  } as unknown as uPlot.Axis;
  applyTypedOverlay(axis, custom, "linear", () => true);
  const u = { axes: [{ scale: "x", side: 2 }], scales: { x: { min, max } }, valToPos: (v: number) => ((v - min) / (max - min)) * 400 } as unknown as uPlot;
  const at = (axis.splits as unknown as (...a: unknown[]) => number[])(u, 0, min, max, incr, 50);
  const text = (axis.values as unknown as (...a: unknown[]) => (string | null)[])(u, at, 0, 50, incr);
  return Object.fromEntries(at.map((v, i) => [v, text[i] ?? ""]));
}

describe("typed ticks over the automatic ones (screen)", () => {
  it("keeps the automatic majors of the imported view and adds the typed ones", () => {
    expect(drawn(0, 813, 813, 200)).toEqual({ 0: "", 10: "10", 285: "300", 813: "813" });
  });

  it.each([[50, 250, 40], [300, 800, 100]])("numbers a zoomed view %i..%i that holds no typed tick", (lo, hi, incr) => {
    const got = drawn(lo, hi, 813, incr);
    expect(Object.keys(got).length).toBeGreaterThanOrEqual(3);
    for (const [v, t] of Object.entries(got)) expect(t).toBe(v);
  });

  it("lets an automatic number that runs into a typed one give way, and keeps its tick", () => {
    const got = drawn(0, 100, 20, 20, { at: [21], labels: ["typed"], origin: true });
    expect(got[20]).toBe("");
    expect(got[21]).toBe("typed");
    expect(got[40]).toBe("40");
  });

  it("drops the later of two typed labels that would overlap", () => {
    const items = [{ pos: 10, text: "abc", typed: true }, { pos: 14, text: "def", typed: true }];
    expect([...crowdedLabels(items, 12, false)]).toEqual([1]);
  });

  it("keeps the lower VALUE of two typed labels whichever way the pixels run", () => {
    const items = [{ pos: 14, text: "0.93", typed: true }, { pos: 10, text: "1.0", typed: true }];
    expect([...crowdedLabels(items, 12, true)]).toEqual([1]);
  });
});

describe("the importer mark of a typed list travels with the axis format", () => {
  const yFmt: AxisFormat = { mode: "auto", digits: 2, custom: { at: [0, 0.002, 0.004], labels: ["", "0.5", "1.0"], origin: true } };
  const view = { ...defaultPlotView(), yFmt };
  const applied = (edit: Partial<ReturnType<typeof axisDraft>>) =>
    (axisPatch(view, "y", { ...axisDraft(view, "y"), ...edit }).yFmt as AxisFormat).custom;

  it("stays after an axis dialog apply that did not touch the ticks", () => {
    expect(applied({})).toEqual(yFmt.custom);
    expect(applied({ size: "14" })).toEqual(yFmt.custom);
  });

  it("becomes the user's list once a tick position or label is edited", () => {
    expect(applied({ tickLabels: ", a, b" })).toEqual({ at: [0, 0.002, 0.004], labels: ["", "a", "b"] });
    expect(applied({ tickAt: "0, 0.001, 0.004" })?.origin).toBeUndefined();
  });

  it("survives save and reopen, copy format, paste and templates", () => {
    const reopened = sanitizeAxisExtras(JSON.parse(JSON.stringify(yFmt)) as AxisFormat);
    expect(reopened.custom).toEqual(yFmt.custom);
    const format = sanitizeGraphFormat(JSON.parse(JSON.stringify(captureGraphFormat(view, []))));
    expect(format?.yFmt.custom).toEqual(yFmt.custom);
    expect((graphFormatPatch(format!, [], {}, defaultPlotView()).yFmt as AxisFormat).custom).toEqual(yFmt.custom);
  });
});

describe("a log axis' own label filter under typed ticks (screen)", () => {
  it("keeps every typed tick and still judges the automatic ones alone", () => {
    const splits = [1, 2, 3, 10, 20];
    const seen: number[][] = [];
    const axis = {
      font: "12px sans-serif",
      splits: () => splits,
      filter: (_u: uPlot, at: number[]) => (seen.push(at), at.map((v) => (v === 1 || v === 10 ? v : null))),
    } as unknown as uPlot.Axis;
    applyTypedOverlay(axis, { at: [3.5, 40], labels: ["a", "b"], origin: true }, "log", (v) => v > 0);
    const u = { axes: [{ scale: "y", side: 3 }], scales: { y: { min: 1, max: 100 } } } as unknown as uPlot;
    const at = (axis.splits as unknown as (...a: unknown[]) => number[])(u, 0, 1, 100, 1, 30);
    const kept = (axis.filter as unknown as (...a: unknown[]) => (number | null)[])(u, at, 0, 30, 1);
    expect(seen[0]).toEqual(splits);
    expect(kept).toEqual([1, null, null, 3.5, 10, null, 40]);
  });

  it("judges an automatic tick that carries a typed label too, so typed decades do not add 2 and 5", () => {
    const seen: number[][] = [];
    const axis = { splits: () => [1, 2, 10, 100], filter: (_u: uPlot, at: number[]) => (seen.push(at), at) } as unknown as uPlot.Axis;
    applyTypedOverlay(axis, { at: [1, 100], labels: ["one", "hundred"], origin: true }, "log", (v) => v > 0);
    const u = { axes: [{ scale: "y", side: 3 }], scales: { y: { min: 1, max: 100 } } } as unknown as uPlot;
    const at = (axis.splits as unknown as (...a: unknown[]) => number[])(u, 0, 1, 100, 1, 30);
    (axis.filter as unknown as (...a: unknown[]) => unknown)(u, at, 0, 30, 1);
    expect(seen[0]).toEqual([1, 2, 10, 100]);
  });
});
