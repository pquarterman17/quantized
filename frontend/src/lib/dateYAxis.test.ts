// A date or time-of-day column on the left Y axis (item 54, P26): through the payload (`yTimeFlags`), the real `buildOpts`
// and a real uPlot, the cursor's readout (a date pair) and the export request (`yTimeSpec`). The tick places and the
// export's twin are pinned by `date_ticks.json` (`ycases`, `dateTicksFixture.test.ts`).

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
import { yTimeSpec } from "./figureXTime";
import { buildColumns } from "./plotdata";
import { yTimeFlags } from "./plotXTime";
import { readoutPlugin } from "./uplotPointerTools";
import { buildOpts } from "./uplotOpts";
import type { DataStruct, Dataset } from "./types";

const at = (y: number, mo: number, d: number, h = 0) => Date.UTC(y, mo - 1, d, h) / 1000;
const data = (meta: Record<string, unknown> = { time_columns: { When: "datetime", Also: "datetime" } }): DataStruct =>
  ({
    time: [1, 2, 3, 4],
    values: [[at(2026, 3, 1, 8), 10, at(2026, 4, 1), 5], [at(2026, 3, 2, 9), 20, at(2026, 4, 2), 6], [null, 30, at(2026, 4, 3), 7], [at(2026, 3, 4, 7), 40, at(2026, 4, 4), 8]],
    labels: ["When", "Temp", "Also", "Level"], units: ["", "K", "", ""], metadata: meta,
  }) as unknown as DataStruct;
const ARGS = { width: 800, height: 500, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn() } as const;
const live: uPlot[] = [];
afterEach(() => { for (const u of live.splice(0)) u.destroy(); });

describe("a date column on the left Y axis", () => {
  it("marks the payload only when every curve on the axis is one kind, with the column's pattern", () => {
    const props = { 0: { format: { kind: "date", digits: 0, pattern: "DD.MM.YYYY" } } } as never;
    expect(yTimeFlags(data(), [0], null)).toEqual({ yIsDate: true });
    expect(yTimeFlags(data(), [0], null, props)).toEqual({ yIsDate: true, yTimePattern: "DD.MM.YYYY" });
    expect(yTimeFlags(data(), [0, 2], null, props)).toEqual({ yIsDate: true }); // two patterns, and dates beside dates with times: still a date axis, as in the export
    expect(yTimeSpec({ id: "d", name: "d", data: data(), columnProps: props } as never, [0, 2], null)).toEqual({}); // both carry the importer flag: the server reads a date axis from it
    expect(yTimeFlags(data({ time_columns: { When: "datetime", Also: "clock" } }), [0, 2], null)).toEqual({});
    expect(yTimeFlags(data(), [0, 1], null)).toEqual({}); // a date and numbers: a numeric axis
    expect(yTimeFlags(data(), [1, 3], null)).toEqual({});
    expect(yTimeFlags(data(), [1, 0], [0])).toEqual({ yTimes: { 2: { is: true } } }); // the date is on Y2: the left axis holds Temp
    expect(yTimeFlags(data(), [0, 1], [1], props)).toEqual({ yIsDate: true, yTimePattern: "DD.MM.YYYY" }); // Y2 holds a number
    expect(yTimeFlags(data(), [1, 0, 2], [0, 2], props)).toEqual({ yTimes: { 2: { is: true } } }); // two dates on Y2, a number on Y1
    expect(yTimeFlags(data(), [1, 0, 3], [0, 3])).toEqual({}); // a date with a number on Y2: a numeric axis
    expect(yTimeFlags(data(), null, null)).toEqual({});
    expect(yTimeFlags(data({ time_columns: { When: "clock" } }), [0], null)).toEqual({ yIsDate: "clock" });
  });

  it("draws dates on Y, a missing cell is a gap, and Y2 and a plain plot are as before", async () => {
    await loadAxisExtras();
    const d = data();
    const payload = { ...buildColumns(d, null, null, [0]), ...yTimeFlags(d, [0], null) };
    const opts = buildOpts(payload, { ...ARGS, yFmt: { mode: "auto", digits: 2 } });
    expect(opts.scales?.y?.time).toBe(true);
    expect(opts.tzDate).toBeTypeOf("function");
    const host = document.body.appendChild(document.createElement("div"));
    const u = new uPlot(opts, payload.data as uPlot.AlignedData, host);
    live.push(u);
    await new Promise((r) => setTimeout(r, 0));
    u.redraw();
    const axis = u.axes[1] as unknown as { _values: (string | null)[]; _splits: number[] };
    expect(axis._values.length).toBeGreaterThan(2);
    expect(axis._splits[0]).toBe(u.scales.y!.min); // the first tick is the axis start (Origin's From); the jsdom canvas leaves that edge label out, so the date is read in the browser (e2e)
    expect(axis._values.some((v) => v)).toBe(true);
    expect(axis._values.every((v) => !v || /2026|^\d\d:\d\d/.test(v))).toBe(true);
    expect(u.data[1][2]).toBeNull(); // the missing cell stays a gap
    const plain = buildOpts({ ...buildColumns(d, null, null, [1]) }, { ...ARGS, yFmt: { mode: "auto", digits: 2 } });
    expect(plain.scales?.y?.time).toBe(false);
    expect(plain.tzDate).toBeUndefined();
  });

  it("the cursor reads a date, in the column's pattern, and a plain Y stays a number", async () => {
    await loadAxisExtras();
    const d = data();
    const props = { 0: { format: { kind: "date", digits: 0, pattern: "DD.MM.YYYY" } } } as never;
    const payload = { ...buildColumns(d, null, null, [0]), ...yTimeFlags(d, [0], null, props) };
    const host = document.body.appendChild(document.createElement("div"));
    const u = new uPlot(buildOpts(payload, { ...ARGS, yFmt: { mode: "auto", digits: 2 } }), payload.data as uPlot.AlignedData, host);
    live.push(u);
    const got: { x: number; rows: { y: number; text?: string }[] }[] = [];
    const hook = readoutPlugin((r) => r && got.push(r)).hooks.setCursor as (u: uPlot) => void;
    u.cursor.idx = 1;
    hook(u);
    expect(got[0].rows[0]).toMatchObject({ y: at(2026, 3, 2, 9), text: "02.03.2026" });
    const num = { ...buildColumns(d, null, null, [1]) };
    const u2 = new uPlot(buildOpts(num, { ...ARGS }), num.data as uPlot.AlignedData, host);
    live.push(u2);
    const got2: { rows: { text?: string }[] }[] = [];
    u2.cursor.idx = 1;
    (readoutPlugin((r) => r && got2.push(r)).hooks.setCursor as (u: uPlot) => void)(u2);
    expect(got2[0].rows[0].text).toBeUndefined();
  });

  it("the export request carries the kind and pattern of the axis' columns, and nothing for numbers", () => {
    const ds = (cp?: unknown): Dataset => ({ id: "d", name: "d", data: data(), ...(cp ? { columnProps: cp } : {}) }) as unknown as Dataset;
    const fmt = { kind: "date", digits: 0, pattern: "DD.MM.YYYY" };
    expect(yTimeSpec(ds({ 0: { format: fmt } }), [0], null)).toEqual({ y_time: { kind: "date", pattern: "DD.MM.YYYY" } });
    expect(yTimeSpec(ds(), [0], null)).toEqual({}); // flag only: the server reads the flag
    expect(yTimeSpec(ds({ 0: { format: fmt } }), [0, 1], null)).toEqual({}); // a mix is a number axis
    expect(yTimeSpec(ds({ 0: { format: fmt } }), [1, 0], [0])).toEqual({ y2_time: { kind: "date", pattern: "DD.MM.YYYY" } }); // the date is on Y2, Y1 holds numbers
    expect(yTimeSpec(ds({ 0: { format: fmt } }), [1, 0], null, new Set([0]))).toEqual({}); // a Y3+ axis has it: its own entry carries the kind
    expect(yTimeSpec(undefined, [0], null)).toEqual({});
  });
});
