// A date or time-of-day X is read as one: the importer's raw "s" is no unit of its ticks, so the automatic title has
// none (the export's twin: routes/export_figures_xtime.x_title_unit). A plain number line keeps its unit.

import { describe, expect, it, vi } from "vitest";

import { buildColumns } from "./plotdata";
import { yTimeFlags } from "./plotXTime";
import type { DataStruct } from "./types";
import { buildOpts } from "./uplotOpts";

const ds = (meta: Record<string, unknown>): DataStruct =>
  ({ time: [82_800, 86_400, 90_000], values: [[1], [2], [3]], labels: ["T"], units: ["K"], metadata: { x_column_name: "Time", x_column_unit: "s", ...meta } }) as DataStruct;
const ARGS = { width: 800, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn() } as const;
const title = (meta: Record<string, unknown>) => buildOpts(buildColumns(ds(meta)), { ...ARGS }).axes?.[0].label;

// The same on the left Y axis: a date or clock Y column (`yIsDate`) is titled without its raw "s"; a typed title or a rename is left alone.
describe("the automatic Y title", () => {
  const yds = (meta: Record<string, unknown>): DataStruct => ({ time: [1, 2, 3], values: [[3600], [7200], [10_800]], labels: ["Clk"], units: ["s"], metadata: meta }) as DataStruct;
  const yTitle = (meta: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    const d = yds(meta);
    return buildOpts({ ...buildColumns(d, null, null, [0]), ...yTimeFlags(d, [0], null) }, { ...ARGS, ...extra }).axes?.[1].label;
  };
  it("drops the seconds unit on a clock and a date Y, keeps it on a number, and never touches typed text", () => {
    expect(yTitle({ time_columns: { Clk: "clock" } })).toBe("Clk");
    expect(yTitle({ time_columns: { Clk: "datetime" } })).toBe("Clk");
    expect(yTitle({})).toBe("Clk (s)");
    expect(yTitle({ time_columns: { Clk: "clock" } }, { yAxisLabel: "Clock (s)" })).toBe("Clock (s)");
    expect(yTitle({ time_columns: { Clk: "clock" } }, { seriesLabels: ["Start (s)"] })).toBe("Start (s)");
  });
});

// The legend row of a clock or date curve reads as its axis title does: no raw "s" (the export's `series_names` agrees).
describe("the legend row of a clock series", () => {
  const rowOf = (meta: Record<string, unknown>) => {
    const d = { time: [1, 2, 3], values: [[3600], [7200], [10_800]], labels: ["Clk"], units: ["s"], metadata: meta } as DataStruct;
    return buildOpts({ ...buildColumns(d, null, null, [0]), ...yTimeFlags(d, [0], null) }, { ...ARGS }).series?.[1].label;
  };
  it("drops the seconds unit on a clock Y and keeps it on a number", () => {
    expect(rowOf({ time_columns: { Clk: "clock" } })).toBe("Clk");
    expect(rowOf({})).toBe("Clk (s)");
  });
});

describe("the automatic X title", () => {
  it("drops the seconds unit on a clock and a date X, and keeps it on a number line", () => {
    expect(title({ time_is_clock: true })).toBe("Time");
    expect(title({ time_is_datetime: true })).toBe("Time");
    expect(title({})).toBe("Time (s)");
  });
});
