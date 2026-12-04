// The path the user takes: a column with a display pattern, through the payload (`xTimeFlags`), the lazy-load need, the
// real `buildOpts` and the axis' own `values`, and through the export request (`xTimeSpec`, `withLiveTickHints`).

import { describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { plotDecorNeeds } from "../components/Stage/useLazyPlotParts";
import { loadAxisExtras } from "./axisExtrasHook";
import { xTimeSpec } from "./figureXTime";
import { buildColumns } from "./plotdata";
import { xTimeFlags } from "./plotXTime";
import { buildOpts } from "./uplotOpts";
import type { DataStruct, Dataset } from "./types";

const at = (y: number, mo: number, d: number, h = 0) => Date.UTC(y, mo - 1, d, h) / 1000;
const data = (meta: Record<string, unknown>): DataStruct =>
  ({ time: [at(2026, 3, 1), at(2026, 3, 5), at(2026, 3, 9)], values: [[1], [2], [3]], labels: ["T"], units: ["K"], metadata: meta }) as DataStruct;
const ds = (meta: Record<string, unknown>, pattern?: string): Dataset =>
  ({ id: "d", name: "d", data: data(meta), ...(pattern ? { columnProps: { [-1]: { format: { kind: "date", digits: 0, pattern } } } } : {}) }) as unknown as Dataset;
const ARGS = { width: 800, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn() } as const;

describe("a date column with a display pattern", () => {
  it("marks the payload only when the user chose a pattern, and asks for the extras chunk", () => {
    const d = ds({ time_is_datetime: true }, "DD.MM.YYYY");
    expect(xTimeFlags(d.data, null, d.columnProps)).toMatchObject({ xIsDate: "date", xTimePattern: "DD.MM.YYYY" });
    expect(xTimeFlags(data({ time_is_datetime: true }), null, undefined).xTimePattern).toBeUndefined(); // today's look
    expect(plotDecorNeeds([], { series: [], xIsDate: "date", xTimePattern: "YYYY" }, [], 0).clock).toBe(true);
    expect(plotDecorNeeds([], { series: [], xIsDate: "date" }, [], 0).clock).toBe(true); // a date axis fits its labels in the extras
    expect(plotDecorNeeds([], { series: [] }, [], 0).clock).toBeUndefined();
  });

  it("draws its ticks in the pattern, once the extras are in; a plot without a pattern is the automatic one", async () => {
    await loadAxisExtras();
    const d = ds({ time_is_datetime: true }, "DD.MM.YYYY");
    const payload = { ...buildColumns(d.data), ...xTimeFlags(d.data, null, d.columnProps) };
    const axis = buildOpts(payload, { ...ARGS, xFmt: { mode: "auto", digits: 2 } }).axes?.[0];
    const splits = [at(2026, 3, 2), at(2026, 3, 4), at(2026, 3, 6)];
    const texts = (axis?.values as (u: uPlot, s: number[]) => string[])(undefined as never, splits);
    expect(texts).toEqual(["02.03.2026", "04.03.2026", "06.03.2026"]);
    const plain = buildOpts({ ...buildColumns(d.data) }, { ...ARGS, xFmt: { mode: "auto", digits: 2 } }).axes?.[0];
    expect((plain?.values as (u: uPlot, s: number[], i: number, sp: number, inc: number) => string[])(undefined as never, splits, 0, 50, 172800)[0]).not.toBe("02.03.2026");
  });

  it("the export request carries the pattern, also for an importer-flagged column", () => {
    expect(xTimeSpec(ds({ time_is_datetime: true }, "DD.MM.YYYY"), null)).toEqual({ x_time: { kind: "date", pattern: "DD.MM.YYYY" } });
    expect(xTimeSpec(ds({ time_is_datetime: true }), null)).toEqual({}); // flag only: the request stays as it was
  });
});
