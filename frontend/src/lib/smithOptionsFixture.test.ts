// The Smith chart, screen == export, pinned as a SHARED wire fixture (`tests/fixtures/wire/smith_options.json`). Per case: the exact
// request the Stage commands send (`buildStageFigureSpec`), beside where the CANVAS puts every point (`smithPixel`, the canvas' own
// function, on a unit disk, x right, y DOWN; null where nothing is drawn). The backend half (`tests/test_export_smith.py`) renders each
// request and asserts every drawn point lands in the same place, that a missing cell or a point outside the unit circle breaks the
// line and is never drawn, and that the grid, labels and caption are the ones sent.
//
// Regenerate only after a DELIBERATE change of the wire:
//   SMITH_OPTIONS_WRITE=1 npx vitest run src/lib/smithOptionsFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

import { smithPixel } from "../components/Stage/smithDraw";
import { buildStageFigureSpec } from "./figureSpecStage";
import { smithModel } from "./smithModel";
import type { SmithOptions } from "./smithOptions";
import type { Dataset, SeriesStyle } from "./types";
import { useApp } from "../store/useApp";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "smith_options.json");
const stable = (v: unknown): unknown => (Array.isArray(v) ? v.map(stable) : typeof v === "number" ? Number(v.toPrecision(14)) : v);
const N = Number.NaN;

const sheet = (rows: [number, number][]): Dataset["data"] => ({
  time: rows.map((_r, k) => 1e9 * (k + 1)), values: rows, labels: ["R", "X"], units: ["ohm", "ohm"], metadata: { x_column_name: "f" },
});
// z = match, short, 2, 1 + j, 0.5 - 0.5j (Z0 = 50)
const OHM: [number, number][] = [[50, 0], [0, 0], [100, 0], [50, 50], [25, -25]];

const CASES: { name: string; data: Dataset["data"]; options: SmithOptions; showGrid?: boolean; style?: Record<number, SeriesStyle> }[] = [
  { name: "R and X in ohm: match, short, z = 2, 1 + j, 0.5 - 0.5j, a label on every second point", data: sheet(OHM), options: { labelEvery: 2 }, style: { 0: { marker: true, markerSize: 6 } } },
  { name: "normalised r and x, the admittance grid, R < 0 and a missing cell break the line", data: sheet([[1, 1], [-0.5, 0], [2, 0], [N, 1], [0.5, -0.5]]), options: { input: "norm", admittance: true }, style: { 0: { marker: true, markerSize: 7, markerShape: "square" } } },
  { name: "S11 with |Gamma| > 1 (an active device) is not drawn, the grid off", data: sheet([[0.3, 0.4], [1.2, 0], [-0.2, -0.4], [0, 1]]), options: { input: "s11" }, showGrid: false },
  { name: "magnitude and angle in radians, Z0 75 does not matter", data: sheet([[0.5, 0], [0.5, Math.PI / 2], [0.5, Math.PI]]), options: { input: "mag", radians: true, z0: 75 } },
];

function request(c: (typeof CASES)[number]) {
  const ds = { id: "smith-ds", name: "s11.dat", data: c.data } as Dataset;
  useApp.setState({
    datasets: [ds], activeId: "smith-ds", polarMode: true, chart: { kind: "smith", ...c.options }, xKey: null, yKeys: null,
    seriesStyles: c.style ?? {}, seriesLabels: {}, showGrid: c.showGrid ?? true, pageSetup: null,
  });
  return buildStageFigureSpec(useApp.getState, ds, "smith", { fmt: "svg", style: "default", dpi: 100, title: "" });
}

function picture(c: (typeof CASES)[number]) {
  const m = smithModel({ id: "smith-ds", name: "s11.dat", data: c.data } as Dataset, null, {}, { kind: "smith", ...c.options });
  const lay = { cx: 0, cy: 0, R: 1 };
  return { points: m.points.map((p) => (p.gamma ? smithPixel(lay, p.gamma) : null)), outside: m.outside, note: m.note };
}

const fresh = () => ({ cases: CASES.map((c) => ({ name: c.name, request: request(c), ...picture(c) })) });

describe("Smith chart on the wire", () => {
  beforeEach(() => useApp.setState({ polarMode: false, chart: undefined }));

  it("sends Gamma of the true rows, the grid and the caption the canvas draws", () => {
    const sent = request(CASES[0]).polar!.smith!;
    expect(sent.gamma).toHaveLength(5);
    expect(sent.gamma[0]).toEqual([0, 0]);
    expect(sent.gamma[1]).toEqual([-1, 0]);
    expect(sent.circles).toHaveLength(5);
    expect(sent.arcs).toHaveLength(10);
    expect(sent.caption).toContain("Z0 = 50");
    expect(sent.point_labels?.map((p) => p.text)).toEqual(["1000000000", "3000000000", "5000000000"]); // rows 1, 3, 5, from the X column
  });

  it("a point outside the unit circle goes out as null and is counted, in both inputs' words", () => {
    const a = request(CASES[1]).polar!.smith!;
    const b = request(CASES[2]).polar!.smith!;
    expect(a.gamma[1]).toBeNull();
    expect(b.gamma[1]).toBeNull();
    expect(a.note).toBe("1 point outside the unit circle (R < 0, or |\u0393| > 1: an active device), not drawn");
    expect(b.note).toBe(a.note);
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = fresh();
    if (process.env.SMITH_OPTIONS_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    const committed = JSON.parse(readFileSync(FIXTURE, "utf8")) as typeof now;
    const current = JSON.parse(JSON.stringify(now)) as typeof now;
    expect(committed.cases.map((c) => c.request)).toEqual(current.cases.map((c) => c.request));
    expect(stable(committed.cases.map((c) => c.points))).toEqual(stable(current.cases.map((c) => c.points)));
    expect(committed.cases.map((c) => [c.outside, c.note])).toEqual(current.cases.map((c) => [c.outside, c.note]));
  });
});
