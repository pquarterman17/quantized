// The radar chart, screen == export, pinned as a SHARED wire fixture (`tests/fixtures/wire/radar_options.json`). Per case: the exact
// request the Stage commands send (`buildStageFigureSpec`), beside where the CANVAS puts every vertex (`radarPoint`, the canvas' own
// function, on a unit disk, x right, y DOWN), the runs it draws and the names it writes. The backend half
// (`tests/test_export_radar.py`) renders each request and asserts every drawn vertex lands in the same place, that a missing cell
// breaks the line, and that the spoke names and tick labels are the ones written here.
//
// Regenerate only after a DELIBERATE change of the wire:
//   RADAR_OPTIONS_WRITE=1 npx vitest run src/lib/radarOptionsFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

import { radarPoint } from "../components/Stage/radarDraw";
import { buildStageFigureSpec } from "./figureSpecStage";
import { radarModel } from "./radarModel";
import { radarRuns, wrapName, type RadarOptions } from "./radarOptions";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "radar_options.json");
const stable = (v: unknown): unknown => (Array.isArray(v) ? v.map(stable) : typeof v === "number" ? Number(v.toPrecision(14)) : v);

const NAMES = ["Strength", "Speed", "Magnetic anisotropy energy density", "Cost", "Reliability", "Noise"];
const sheet = (a: number[], b: number[]): Dataset["data"] => ({
  time: NAMES.map((_n, k) => k + 1), values: NAMES.map((_n, k) => [a[k], b[k]]), labels: ["Alpha", "Beta"], units: ["kg", ""],
  metadata: { x_category_labels: NAMES },
});
const A = [3, 9, 4, 7, 5, 2], B = [6, 2, 8, 1, 9, 4];
const NaN_ = Number.NaN;

const CASES: { name: string; data: Dataset["data"]; options: RadarOptions; fills?: boolean; showGrid?: boolean }[] = [
  { name: "defaults: one scale, first spoke up, clockwise", data: sheet(A, B), options: {} },
  { name: "each spoke its own scale, counter-clockwise from the right, 4 rings", data: sheet(A, B), options: { scale: "own", counterClockwise: true, start: 0, rings: 4 } },
  { name: "a missing cell breaks the line and the fill", data: sheet([3, NaN_, 4, 7, 5, 2], [6, 2, 8, 1, NaN_, 4]), options: {}, fills: true },
  { name: "negative values, a typed range that does not start at zero, labels on every spoke", data: sheet([-3, 9, 4, 7, 5, 2], [6, 2, 8, 1, 9, -4]), options: { rFrom: -2, rTo: 10, rings: 6, tickLabels: "all" }, showGrid: false },
];

function request(c: (typeof CASES)[number]) {
  const ds = { id: "radar-ds", name: "radar.dat", data: c.data } as Dataset;
  useApp.setState({
    datasets: [ds], activeId: "radar-ds", polarMode: true, chart: { kind: "radar", ...c.options }, xKey: null, yKeys: null,
    seriesStyles: c.fills ? { 0: { fill: "under" } } : {}, seriesLabels: {}, showGrid: c.showGrid ?? true, pageSetup: null,
  });
  return buildStageFigureSpec(useApp.getState, ds, "radar", { fmt: "svg", style: "default", dpi: 100, title: "" });
}

function picture(c: (typeof CASES)[number]) {
  const m = radarModel({ id: "radar-ds", name: "radar.dat", data: c.data } as Dataset, null, {}, { kind: "radar", ...c.options });
  const lay = { cx: 0, cy: 0, R: 1 };
  return {
    points: m.curves.map((cu) => cu.places.map((p, k) => (p === null ? null : radarPoint(m, lay, k, p)))),
    runs: m.curves.map((cu) => radarRuns(cu.places)),
    names: m.names.map((n) => wrapName(n)),
    ring_labels: m.g.ringLabels,
  };
}

const fresh = () => ({ cases: CASES.map((c) => ({ name: c.name, request: request(c), ...picture(c) })) });

describe("radar chart on the wire", () => {
  beforeEach(() => useApp.setState({ polarMode: false, chart: undefined }));

  it("sends the geometry the canvas draws: the texts, the scales and the spoke angles", () => {
    const sent = request(CASES[1]).polar!.radar!;
    expect(sent.spoke_deg).toEqual([0, 60, 120, 180, 240, 300]);
    expect(sent.rings).toBe(4);
    expect(sent.label_spokes).toEqual([0, 1, 2, 3, 4, 5]);
    expect(sent.names).toEqual(NAMES);
    expect(sent.curve_names).toEqual(["Alpha (kg)", "Beta"]);
  });

  it("the first spoke is up and the rest follow clockwise by default", () => {
    expect(request(CASES[0]).polar!.radar!.spoke_deg).toEqual([90, 30, -30, -90, -150, -210]);
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = fresh();
    if (process.env.RADAR_OPTIONS_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    const committed = JSON.parse(readFileSync(FIXTURE, "utf8")) as typeof now;
    const current = JSON.parse(JSON.stringify(now)) as typeof now;
    expect(committed.cases.map((c) => c.request)).toEqual(current.cases.map((c) => c.request));
    expect(stable(committed.cases.map((c) => c.points))).toEqual(stable(current.cases.map((c) => c.points)));
    expect(committed.cases.map((c) => [c.runs, c.names, c.ring_labels])).toEqual(current.cases.map((c) => [c.runs, c.names, c.ring_labels]));
  });
});
