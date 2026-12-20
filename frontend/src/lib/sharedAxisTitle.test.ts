// A Y axis carrying several series used to show no title at all. It now
// names what the series share: the quantity and unit when both are common,
// else "(unit)", else nothing. The cases live in a SHARED wire fixture
// (`tests/fixtures/wire/shared_axis_title.json`) that the export leg
// (`tests/test_export_shared_axis_title.py`) reads too.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { PlotPayload } from "./plotdata";
import { AXIS_TITLE_MAX, clipAxisTitle, sharedAxisTitle } from "./sharedAxisTitle";
import { buildOpts } from "./uplotOpts";

const FIXTURE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..", "..", "..", "tests", "fixtures", "wire", "shared_axis_title.json",
);
interface Case {
  name: string;
  series: [string, string][];
  title: string;
  source?: boolean;
}
const CASES = (JSON.parse(readFileSync(FIXTURE, "utf8")) as { cases: Case[] }).cases;

describe("sharedAxisTitle (shared wire fixture)", () => {
  it.each(CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(sharedAxisTitle(c.series.map(([label, unit]) => ({ label, unit })), c.source) ?? "").toBe(c.title);
  });

  it("no series gives no title", () => {
    expect(sharedAxisTitle([])).toBeUndefined();
  });
});

describe("buildOpts — multi-series y-axis title", () => {
  const base = { width: 400, height: 300, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: () => {} };
  const payload = (series: PlotPayload["series"]): PlotPayload => ({
    data: [[0, 1], ...series.map(() => [1, 2])],
    series,
    xLabel: "Field",
    xUnit: "Oe",
  });

  it("titles the axis with the shared quantity and unit", () => {
    const p = payload([
      { label: "Moment", unit: "emu" },
      { label: "Moment", unit: "emu" },
    ]);
    expect(buildOpts(p, base).axes?.[1]?.label).toBe("Moment (emu)");
  });

  it("names every quantity on a shared unit, and ignores legend renames", () => {
    const p = payload([
      { label: "a.dat", unit: "emu" },
      { label: "b.dat", unit: "emu" },
    ]);
    expect(buildOpts(p, { ...base, seriesLabels: ["Loop 1", "Loop 2"] }).axes?.[1]?.label).toBe("a.dat, b.dat (emu)");
  });

  it("an overlay of several sheets drops the per-sheet prefix, and a typed title is never touched", () => {
    const p = payload([
      { label: "Book7: Magnetic", unit: "emu" },
      { label: "Book2: Magnetic", unit: "emu" },
    ]);
    expect(buildOpts(p, base).axes?.[1]?.label).toBe("Magnetic (emu)");
    expect(buildOpts(p, { ...base, yAxisLabel: "Book7: Magnetic" }).axes?.[1]?.label).toBe("Book7: Magnetic");
  });

  it("builds a joint title when the units differ (gap-2 #11), and a user title still wins", () => {
    const p = payload([
      { label: "M", unit: "emu" },
      { label: "T", unit: "K" },
    ]);
    expect(buildOpts(p, base).axes?.[1]?.label).toBe("M (emu) / T (K)");
    expect(buildOpts(p, { ...base, yAxisLabel: "Signal" }).axes?.[1]?.label).toBe("Signal");
  });

  it("titles the secondary axis by the same rule", () => {
    const p = payload([
      { label: "M", unit: "emu", axis: 0 },
      { label: "T1", unit: "K", axis: 1 },
      { label: "T2", unit: "K", axis: 1 },
    ]);
    expect(buildOpts(p, base).axes?.[2]?.label).toBe("T1, T2 (K)");
  });

  it("counts only VISIBLE curves: a hidden channel, a companion or an overlay never names the axis (gap-2 #11)", () => {
    const p = payload([
      { label: "R1", unit: "ohm" },
      { label: "V", unit: "V" },
      { label: "fit", unit: "", overlay: true },
      { label: "R1 (selected)", unit: "ohm", kind: "points", selected: true },
      { label: "R1 (left out)", unit: "ohm", kind: "points", muted: true },
    ]);
    expect(buildOpts(p, { ...base, hidden: [false, true, false, false, false] }).axes?.[1]?.label).toBe("R1 (ohm)");
    expect(buildOpts(p, base).axes?.[1]?.label).toBe("R1 (ohm) / V (V)");
  });
});

interface LoneCase {
  name: string;
  series: [string, string, number][];
  axis: number;
  typed?: string;
  legend?: string;
  title: string;
}
const LONE = (JSON.parse(readFileSync(FIXTURE, "utf8")) as { lone: LoneCase[] }).lone;

describe("a lone curve's auto Y title on a multi-sheet page (shared wire fixture)", () => {
  const base = { width: 400, height: 300, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: () => {} };
  it.each(LONE.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const p: PlotPayload = {
      data: [[0, 1], ...c.series.map(() => [1, 2])],
      series: c.series.map(([label, unit, axis]) => ({ label, unit, axis })),
      xLabel: "x",
      xUnit: "",
    };
    const lone = c.series.findIndex((s) => s[2] === c.axis);
    const args = {
      ...base,
      ...(c.typed ? (c.axis ? { y2AxisLabel: c.typed } : { yAxisLabel: c.typed }) : {}),
      ...(c.legend ? { seriesLabels: c.series.map((_s, i) => (i === lone ? c.legend : undefined)) as string[] } : {}),
    };
    expect(buildOpts(p, args).axes?.[c.axis ? 2 : 1]?.label).toBe(c.title);
  });
});

describe("clipAxisTitle", () => {
  it("cuts a 5000-character title to AXIS_TITLE_MAX with an ellipsis and keeps short ones", () => {
    const out = clipAxisTitle("Y".repeat(5000)) ?? "";
    expect(out).toHaveLength(AXIS_TITLE_MAX);
    expect(out.endsWith("\u2026")).toBe(true);
    expect(clipAxisTitle("Moment (emu)")).toBe("Moment (emu)");
    expect(clipAxisTitle(undefined)).toBeUndefined();
  });
});

// The screen leg of `tests/fixtures/wire/split_axis_title.json`: a split figure's Y axis is titled from the plotted
// CHANNELS (`statAxisLabels.channelTitleOf`, `uplotOpts`' solo label), never from the split series' own names.
interface SplitCase {
  name: string;
  y_keys: number[];
  title: string;
}
const SPLIT = JSON.parse(readFileSync(FIXTURE.replace("shared_axis_title", "split_axis_title"), "utf8")) as {
  dataset: { labels: string[]; units: string[] };
  cases: SplitCase[];
};

describe("sharedAxisTitle over a split figure's channels (shared wire fixture)", () => {
  it.each(SPLIT.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const title = sharedAxisTitle(c.y_keys.map((k) => ({ label: SPLIT.dataset.labels[k], unit: SPLIT.dataset.units[k] })));
    expect(title).toBe(c.title);
  });
});
