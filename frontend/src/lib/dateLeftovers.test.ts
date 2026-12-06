// The date leftovers of #1591: a Y2 or Y3+ date axis drops the raw "s" from its title (one rule with X and Y1), a time-of-day
// Y2 reads as a clock, and a stacked or faceted panel keeps the date X and date Y of the plot it was cut from.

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
import { facetPayloads } from "./facet";
import { exportExtraYAxes } from "./multiYWire";
import { multiYView, newExtraYAxis } from "./multiY";
import { splitPayload } from "./multipanel";
import { buildColumns } from "./plotdata";
import type { DataStruct, Dataset } from "./types";
import { buildOpts } from "./uplotOpts";

const at = (d: number, h = 0) => Date.UTC(2026, 2, d, h) / 1000;
// X: dates (the sheet's own time), 0 Temp, 1 Clock (time of day, "s"), 2 Level, 3 Run (the facet column).
const data = (): DataStruct => ({
  time: [at(1), at(2), at(3), at(4), at(5), at(6)],
  values: [[20, 6 * 3600, 5, 1], [21, 8 * 3600, 6, 2], [22, 10 * 3600, 7, 1], [23, 12 * 3600, 8, 2], [24, 14 * 3600, 9, 1], [25, 16 * 3600, 10, 2]],
  labels: ["Temp", "Clock", "Level", "Run"], units: ["C", "s", "mm", ""],
  metadata: { time_is_datetime: true, time_columns: { Clock: "clock" } },
}) as unknown as DataStruct;
const fmt = { mode: "auto", digits: 2 } as const;
const live: uPlot[] = [];
afterEach(() => { for (const u of live.splice(0)) u.destroy(); });
const ARGS = { width: 800, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(), yFmt: fmt } as const;

async function mount(payload: Parameters<typeof buildOpts>[0], extra: object = {}) {
  await loadAxisExtras();
  const host = document.body.appendChild(document.createElement("div"));
  const u = new uPlot(buildOpts(payload, { ...ARGS, ...extra }), payload.data as uPlot.AlignedData, host);
  live.push(u);
  await new Promise((r) => setTimeout(r, 0));
  u.redraw();
  u.redraw();
  return u;
}
const axis = (u: uPlot, scale: string) => (u.axes as (uPlot.Axis & { _values: (string | null)[] })[]).find((a) => a.scale === scale)!;
const shown = (a: { _values: (string | null)[] }) => a._values.filter((v): v is string => !!v);

describe("a Y2 date axis title", () => {
  it("drops the raw seconds unit of a time-of-day Y2, and keeps a number Y2's own unit", async () => {
    const clock = await mount(buildColumns(data(), [1], null, [0, 1]));
    expect(axis(clock, "y2").label).toBe("Clock");
    const num = await mount(buildColumns(data(), [2], null, [0, 2]));
    expect(axis(num, "y2").label).toBe("Level (mm)");
  });

  it("reads its ticks as a clock, the same HH:MM the left Y of a clock column draws", async () => {
    const u = await mount(buildColumns(data(), [1], null, [0, 1]));
    expect(shown(axis(u, "y2")).length).toBeGreaterThan(2);
    for (const t of shown(axis(u, "y2"))) expect(t).toMatch(/^\d\d:\d\d(:\d\d)?$/);
  });
});

describe("a Y3+ date axis title", () => {
  const ds = { id: "d", name: "d", data: data() } as unknown as Dataset;
  const wire = (keys: number[]) => {
    const view = { yAxes: [newExtraYAxis()], yAxisOf: Object.fromEntries(keys.map((k) => [k, 3])), yScale: "linear" as const, yFmt: fmt, seriesLabels: {} };
    return exportExtraYAxes(view, [0, 1, 2], ds.data, false, ds).wire?.[0]?.label;
  };
  it("is sent to the export without the raw unit when the axis reads dates, and with its unit when it reads numbers", () => {
    expect(wire([1])).toBe("Clock");
    expect(wire([2])).toBe("Level (mm)");
  });
  it("the screen axis reads the same title", async () => {
    const view = { yAxes: [newExtraYAxis()], yAxisOf: { 1: 3 }, yScale: "linear" as const, yFmt: fmt, groupKey: null, y2Keys: null, active: ds, multiPanel: false };
    const { payload, axes } = multiYView(buildColumns(ds.data, null, null, [0, 1]), [0, 1], view as never);
    const u = await mount(payload!, { yAxes: axes });
    expect(axis(u, "y3").label).toBe("Clock");
  });
});

describe("a panel cut from a date plot", () => {
  it("a stacked panel keeps the date X and its curve's own date Y", async () => {
    const [temp, level] = splitPayload(buildColumns(data(), null, null, [0, 2]));
    expect(temp.xIsDate).toBeTruthy();
    expect(temp.yIsDate).toBeUndefined();
    expect(level.xIsDate).toBeTruthy();
    const [clock] = splitPayload(buildColumns(data(), null, null, [1]));
    expect(clock.yIsDate).toBe("clock");
    const u = await mount(clock);
    expect(axis(u, "x")._values.filter(Boolean).every((t) => /^\d{4}-\d\d-\d\d/.test(t!))).toBe(true);
    expect(axis(u, "y").label).toBe("Clock");
    expect(shown(axis(u, "y")).every((t) => /^\d\d:\d\d/.test(t))).toBe(true);
  });

  it("a stacked panel on Y2 reads its Y2 date flag as its own left Y", () => {
    const [, clock] = splitPayload(buildColumns(data(), [1], null, [0, 1]));
    expect(clock.yIsDate).toBe("clock");
    expect(clock.series[0].axis).toBe(0);
  });

  it("a facet panel keeps the dates, and the user's Format on a number column makes it one", () => {
    const [p] = facetPayloads(data(), 3, null, [0, 1]);
    expect(p.payload.xIsDate).toBeTruthy();
    expect(p.payload.yIsDate).toBeUndefined();
    const plain = { ...data(), metadata: {} } as DataStruct;
    expect(facetPayloads(plain, 3, null, [0])[0].payload.xIsDate).toBeUndefined();
    const props = { [-1]: { format: { kind: "date", digits: 0 } } } as unknown as Dataset["columnProps"];
    expect(facetPayloads(plain, 3, null, [0], props)[0].payload.xIsDate).toBeTruthy();
  });
});
