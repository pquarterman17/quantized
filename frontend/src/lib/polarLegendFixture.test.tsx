// The polar plot's legend, screen == export, pinned as a SHARED wire fixture (`tests/fixtures/wire/polar_legend.json`). Per case: the
// plot's legend settings, what the SCREEN draws (the real polar stage: whether a legend stands, its rows in order, its title, where
// it is placed) and the request the Stage's export commands send. The backend half (`tests/test_export_polar_legend.py`) renders each
// request and reads the matplotlib legend against the same description. Regenerate only after a DELIBERATE change:
//   POLAR_LEGEND_WRITE=1 npx vitest run src/lib/polarLegendFixture.test.tsx

import { cleanup, render } from "@testing-library/react";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import PolarStage from "../components/Stage/PolarStage";
import { buildStageFigureSpec } from "./figureSpecStage";
import { loadMarks } from "./marksLoader";
import { useApp } from "../store/useApp";
import type { Dataset } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "polar_legend.json");

const ANGLES = [0, 60, 120, 180, 240, 300];
const DS: Dataset = {
  id: "pl", name: "polar.csv",
  data: { time: ANGLES, values: ANGLES.map((_a, k) => [1 + k, 2 + k / 2, 3 - k / 3]), labels: ["R1", "R2", "R3"], units: ["V", "", "A"], metadata: {} },
};

interface Case { name: string; view: Record<string, unknown> }
const CASES: Case[] = [
  { name: "the legend as it always was: auto, outside right of the circle", view: {} },
  { name: "one curve still has its legend", view: { yKeys: [1] } },
  { name: "the legend switched off", view: { showLegend: false } },
  { name: "a corner of the frame, and a title", view: { legendPos: "sw", legendTitle: "Runs" } },
  { name: "a position on the frame", view: { legendFrameXY: [0.1, 0.2] } },
  { name: "a rename, a row left out and the legend's own order", view: { seriesLabels: { 1: "second" }, legendLook: { hide: [0], order: [2, 1, 0] } } },
  { name: "two columns of rows in a bold font", view: { legendLook: { columns: 2 }, legendFont: { bold: true } } },
];

const BASE = { datasets: [DS], activeId: "pl", polarMode: true, xKey: null, yKeys: null, seriesStyles: {}, seriesLabels: {}, showGrid: true, pageSetup: null, polar: undefined, chart: undefined, showLegend: true, legendPos: "auto", legendXY: null, legendFrameXY: null, legendTitle: null, legendFont: undefined, legendLook: undefined, moreLegends: undefined, hiddenChannels: [], plotTool: "pointer", rowRange: undefined };

const request = () => buildStageFigureSpec(useApp.getState, DS, "polar", { fmt: "svg", style: "default", dpi: 100, title: "" });

/** What the screen draws: the legend's class (its place), its rows and its title; null = no legend box. */
function screen(): { place: string; rows: string[]; title: string | null; columns: number[] | null } | null {
  const { container } = render(<PolarStage />);
  const box = container.querySelector<HTMLElement>(".qzk-stage > .qzk-legend");
  if (!box) return null;
  const free = box.style.left !== "" || box.style.top !== "";
  const cols = [...box.querySelectorAll(".qzk-legend-col")].map((c) => c.querySelectorAll(".it").length);
  return {
    place: free ? "free" : (["auto", "out", "ne", "nw", "se", "sw"].find((k) => box.classList.contains(k)) ?? ""),
    rows: [...box.querySelectorAll(".qzk-legend-label")].map((e) => e.textContent ?? ""),
    title: box.querySelector(".qzk-legend-title")?.textContent ?? null,
    columns: cols.length ? cols : null,
  };
}

const ctx = new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (t[k] ??= () => undefined), set: (t, k: string, v) => ((t[k] = v), true) }) as unknown as CanvasRenderingContext2D;
let getContext: typeof HTMLCanvasElement.prototype.getContext;
beforeAll(async () => { await loadMarks(); }); // a legend look rides the marks chunk
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
});
afterEach(() => {
  cleanup();
  HTMLCanvasElement.prototype.getContext = getContext;
  vi.unstubAllGlobals();
});

const run = (c: Case) => {
  useApp.setState({ ...BASE, ...c.view } as never);
  return { screen: screen(), request: request() };
};

describe("polar legend, screen == export", () => {
  it("an untouched plot has its legend outside right on screen and in the request", () => {
    const { screen: s, request: r } = run(CASES[0]!);
    expect(s).toMatchObject({ place: "out", rows: ["R1 (V)", "R2", "R3 (A)"], title: null });
    expect(r.polar?.legend).toEqual({ show: true, loc: "auto" });
    expect(r.text_fonts).toBeUndefined();
  });

  it("the switch hides both", () => {
    const { screen: s, request: r } = run(CASES[2]!);
    expect(s).toBeNull();
    expect(r.polar?.legend).toEqual({ show: false });
  });

  it("rows keep their own position, never a hide or a move: a click on a row changes nothing", () => {
    useApp.setState({ ...BASE } as never);
    const { container } = render(<PolarStage />);
    expect(container.querySelector(".qzk-legend [role='checkbox']")).toBeNull();
    expect(container.querySelector(".qzk-legend-reorder")).toBeNull();
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = { cases: CASES.map((c) => { cleanup(); const r = run(c); return { name: c.name, screen: r.screen, request: r.request }; }) };
    if (process.env.POLAR_LEGEND_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
