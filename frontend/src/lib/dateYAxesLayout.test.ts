// A date axis on Y2 or Y3+ keeps its labels inside the band its slot gives them: the longest label (measured with the
// axis' own font on a real uPlot layout, not the sizes the code assigned) plus the tick and its gap fits the tick band, and
// an inner axis' band plus its title still fits its slot, so the next axis' ticks never run into these labels.

import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const w = window as unknown as Record<string, unknown>;
  w.matchMedia ??= (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  const g = globalThis as unknown as Record<string, unknown>;
  g.Path2D ??= class { moveTo() {} lineTo() {} rect() {} arc() {} closePath() {} bezierCurveTo() {} addPath() {} };
});

import uPlot from "uplot";

import "./uplotPaths";

import { loadAxisExtras } from "./axisExtrasHook";
import { MULTI_Y_DATE_SLOT_PT, MULTI_Y_SLOT_PT, multiYView, newExtraYAxis } from "./multiY";
import { buildColumns } from "./plotdata";
import type { DataStruct } from "./types";
import { buildOpts } from "./uplotOpts";

const at = (y: number, mo: number, d: number, h = 0) => Date.UTC(y, mo - 1, d, h) / 1000;
// Elapsed time on X; 0 Level, 1 Stamp (dates over three days, with a clock), 2 Shipped (dates over three months).
const data = (): DataStruct => ({
  time: [0, 1, 2, 3],
  values: [[1, at(2026, 3, 1, 8), at(2026, 4, 1)], [2, at(2026, 3, 2, 9), at(2026, 5, 2)], [3, at(2026, 3, 3, 7), at(2026, 6, 3)], [4, at(2026, 3, 4, 7), at(2026, 7, 4)]],
  labels: ["Level", "Stamp", "Shipped"], units: ["mm", "", ""], metadata: { time_columns: { Stamp: "datetime", Shipped: "datetime" } },
}) as unknown as DataStruct;
const live: uPlot[] = [];
afterEach(() => { for (const u of live.splice(0)) u.destroy(); });
const px = (pt: number) => (pt * 96) / 72;

type Ax = uPlot.Axis & { _size: number; _values: (string | null)[]; _pos: number; _show: boolean };
async function layout(y2Keys: number[] | null, yAxisOf: Record<number, number>, yAxes: number) {
  await loadAxisExtras();
  const ds = data();
  const fmt = { mode: "auto", digits: 2 } as const;
  const raw = buildColumns(ds, y2Keys, null, [0, 1, 2]);
  const { payload, axes } = multiYView(raw, [0, 1, 2], { yAxes: Array.from({ length: yAxes }, newExtraYAxis), yAxisOf, yScale: "linear", yFmt: fmt, groupKey: null, y2Keys, active: { id: "d", name: "d", data: ds } as never, multiPanel: false });
  const opts = buildOpts(payload!, { width: 1000, height: 500, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(), yFmt: fmt, ...(axes.length ? { yAxes: axes } : {}) });
  const host = document.body.appendChild(document.createElement("div"));
  const u = new uPlot(opts, payload!.data as uPlot.AlignedData, host);
  live.push(u);
  await new Promise((r) => setTimeout(r, 0));
  u.redraw();
  u.redraw();
  return u;
}

/** Per right axis: the width its longest label needs (tick + gap + text) against the band it was given, and band + title against its slot. */
function measure(u: uPlot, scale: string) {
  const a = (u.axes as Ax[]).find((x) => x.scale === scale)!;
  const font = Array.isArray(a.font) ? a.font[0] : (a.font as string);
  const before = u.ctx.font;
  u.ctx.font = font;
  const text = Math.max(...a._values.filter((v): v is string => !!v).map((v) => u.ctx.measureText(v).width));
  u.ctx.font = before;
  const pxr = uPlot.pxRatio;
  return { need: (a.ticks?.size ?? 10) + (a.gap ?? 5) + text / pxr, band: a._size, title: a.labelSize ?? 30 };
}

describe("a date axis on the right keeps its labels inside its band", () => {
  it("Y2 alone is the outermost axis: its band is measured from its own labels", async () => {
    const u = await layout([2], {}, 0);
    const m = measure(u, "y2");
    expect(m.need).toBeGreaterThan(60); // a date label is wider than a number's band
    expect(m.band).toBeGreaterThanOrEqual(m.need - 1);
  });

  it("an inner date axis (Y2 with a Y3 beyond it) takes the date slot, wide enough for its labels and its title", async () => {
    const u = await layout([2], { 1: 3 }, 1);
    const y2 = measure(u, "y2");
    expect(y2.band + y2.title).toBeCloseTo(px(MULTI_Y_DATE_SLOT_PT), 0);
    expect(y2.band).toBeGreaterThanOrEqual(y2.need - 1);
    const y3 = measure(u, "y3");
    expect(y3.band).toBeGreaterThanOrEqual(y3.need - 1); // the outermost: measured
  });

  it("a Y3 date axis with a Y4 beyond it does the same, and a number Y2 keeps the narrow slot", async () => {
    const u = await layout([0], { 2: 3, 1: 4 }, 2);
    const y3 = measure(u, "y3");
    expect(y3.band + y3.title).toBeCloseTo(px(MULTI_Y_DATE_SLOT_PT), 0);
    expect(y3.band).toBeGreaterThanOrEqual(y3.need - 1);
    const y2 = measure(u, "y2");
    expect(y2.band + y2.title).toBeCloseTo(px(MULTI_Y_SLOT_PT), 0);
  });
});
