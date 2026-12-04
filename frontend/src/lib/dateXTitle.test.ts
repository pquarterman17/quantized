// A date or time-of-day X is read as one: the importer's raw "s" is no unit of its ticks, so the automatic title has
// none (the export's twin: routes/export_figures_xtime.x_title_unit). A plain number line keeps its unit.

import { describe, expect, it, vi } from "vitest";

import { buildColumns } from "./plotdata";
import type { DataStruct } from "./types";
import { buildOpts } from "./uplotOpts";

const ds = (meta: Record<string, unknown>): DataStruct =>
  ({ time: [82_800, 86_400, 90_000], values: [[1], [2], [3]], labels: ["T"], units: ["K"], metadata: { x_column_name: "Time", x_column_unit: "s", ...meta } }) as DataStruct;
const ARGS = { width: 800, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn() } as const;
const title = (meta: Record<string, unknown>) => buildOpts(buildColumns(ds(meta)), { ...ARGS }).axes?.[0].label;

describe("the automatic X title", () => {
  it("drops the seconds unit on a clock and a date X, and keeps it on a number line", () => {
    expect(title({ time_is_clock: true })).toBe("Time");
    expect(title({ time_is_datetime: true })).toBe("Time");
    expect(title({})).toBe("Time (s)");
  });
});
