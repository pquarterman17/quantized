// The Q-Q colours and dashes through the real Statistics stage (F-905): the controls, the saved sparse object (the .dwk round trip
// is `cleanDist2Extra`), the request that stays as it was, the export fields and the painter's strokes.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { qqStatState } from "../../lib/originQQState";
import { cleanQQLooks } from "../../lib/statQQLooks";
import { qqExportFields } from "../../lib/statQQOpts";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { confirmExportDialog } from "./statExportDialogTestUtil";
import { drawQQ } from "./statRenderQQ";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const values = [2, 3, 1, 5, 4, 7, 6, 9, 8, 10];
const DS: Dataset = { id: "qq", name: "qq.csv", data: { time: values.map((_, i) => i), values: values.map((v) => [v]), labels: ["v"], units: [""], metadata: {} } };
const bodies: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  bodies.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (_p: string, init: { body: string }) => {
    const b = JSON.parse(init.body) as Record<string, unknown>;
    bodies.push(b);
    const theo = values.map((_, i) => -1.5 + (3 * i) / 9);
    const res = { theoretical_quantiles: theo, sample_quantiles: [...values].sort((a, c) => a - c), slope: 1, intercept: 5, r_squared: 1, dist: b.dist, n: values.length };
    return new Response(JSON.stringify(res), { status: 200, headers: { "content-type": "application/json" } });
  }));
  useApp.setState({
    statMode: true, theme: "dark", accent: "violet", datasets: [DS], activeId: "qq", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: { mode: "qq" }, history: [], future: [],
  });
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});

it("picks the colours and the line dash, saves them sparse, sends no look to the stats route and exports them", async () => {
  render(<StatStage />);
  await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
  fireEvent.change(screen.getByLabelText("Q-Q point colour"), { target: { value: "#dc1e1e" } });
  fireEvent.change(screen.getByLabelText("Q-Q line colour"), { target: { value: "#1ea03c" } });
  fireEvent.click(screen.getByRole("combobox", { name: "Q-Q line dash" }));
  fireEvent.click(screen.getByRole("option", { name: /^Dash$/ }));
  expect(useApp.getState().statPicks.dist2Extra).toEqual({ qq: { pointColor: "#dc1e1e", lineColor: "#1ea03c", lineDash: "dashed" } });
  expect(screen.queryByLabelText("Q-Q band colour")).toBeNull(); // no band, no band look
  await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
  expect(bodies.every((b) => !JSON.stringify(b).match(/Color|Dash|_color|_dash/))).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: /Export/ }));
  await confirmExportDialog();
  await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
  expect(vi.mocked(exportStatplotFigure).mock.calls[0][0].dist3).toMatchObject({ type: "qq", point_color: "#dc1e1e", line_color: "#1ea03c", line_dash: "dashed" });
  await userEvent.click(screen.getByRole("button", { name: "Q-Q point colour: back to the theme colour" }));
  await userEvent.click(screen.getByRole("button", { name: "Q-Q line colour: back to the theme colour" }));
  fireEvent.click(screen.getByRole("combobox", { name: "Q-Q line dash" }));
  fireEvent.click(screen.getByRole("option", { name: /^Solid$/ }));
  expect(useApp.getState().statPicks.dist2Extra).toBeUndefined(); // every look back at its default: nothing saved
});

it("offers the band's colour and dash once a band is chosen", async () => {
  render(<StatStage />);
  await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
  await userEvent.selectOptions(screen.getByLabelText("band"), "order");
  fireEvent.change(screen.getByLabelText("Q-Q band colour"), { target: { value: "#1e3cdc" } });
  fireEvent.click(screen.getByRole("combobox", { name: "Q-Q band dash" }));
  fireEvent.click(screen.getByRole("option", { name: /^Dot$/ })); // the band's default: dropped
  expect(useApp.getState().statPicks.dist2Extra?.qq).toEqual({ band: { method: "order", level: 0.95 }, bandColor: "#1e3cdc" });
});

it("a saved object keeps only well-formed, non-default looks (the .dwk round trip)", () => {
  const saved = { qq: { pointColor: "#ABCDEF", lineColor: "red", bandColor: "#12345", lineDash: "dashdot", bandDash: "dotted" } };
  expect(cleanDist2Extra(JSON.parse(JSON.stringify(saved))).qq).toEqual({ pointColor: "#abcdef", lineDash: "dashdot" });
  expect(cleanQQLooks({ lineDash: "custom", bandDash: "solid", lineColor: 3 })).toEqual({ bandDash: "solid" });
  expect(cleanDist2Extra({ qq: { pointColor: "#abcdef" } })).toEqual({ qq: { pointColor: "#abcdef" } });
});

it("the export fields carry only the looks that are set", () => {
  expect(qqExportFields(undefined, "norm", "v").dist3).toEqual({ type: "qq", orientation: "theory", line: "ls" });
  expect(qqExportFields({ bandColor: "#1e3cdc", bandDash: "solid" }, "norm", "v").dist3).toMatchObject({ band_color: "#1e3cdc", band_dash: "solid" });
});

function recorder() {
  const strokes: { color: unknown; dash: number[]; n: number }[] = [];
  const fills: unknown[] = [];
  const st: Record<string, unknown> = { dash: [] as number[] };
  let moves = 0;
  const ctx = new Proxy(st, {
    get: (t, k: string) => {
      if (k === "measureText") return () => ({ width: 5 });
      if (k === "setLineDash") return (d: number[]) => { t.dash = d; };
      if (k === "moveTo") return () => { moves++; };
      if (k === "stroke") return () => { strokes.push({ color: t.strokeStyle, dash: t.dash as number[], n: moves }); };
      if (k === "fill") return () => { fills.push(t.fillStyle); };
      return k in t ? t[k] : () => {};
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, strokes, fills };
}
const band = { lower: values.map((_, i) => i - 1), upper: values.map((_, i) => i + 1) };
const base = { mode: "qq" as const, theo: values.map((_, i) => i), obs: [...values].sort((a, b) => a - b), slope: 1, intercept: 0, dist: "norm", valueLabel: "v", band };
const rect = { x: 0, y: 0, w: 300, h: 200 };

it("the painter draws the opt-in colours and dashes, and the plot as it was without them", () => {
  const plain = recorder();
  drawQQ(plain.ctx, rect, base, "#fff", "#888");
  const lines = plain.strokes.slice(-3); // the axes first, then the line and the two band edges
  expect(lines.map((s) => s.color)).toEqual(["#888", "#888", "#888"]);
  expect(lines.map((s) => s.dash)).toEqual([[], [2, 3], [2, 3]]); // solid line, dotted band edges: as it always was
  const looked = recorder();
  drawQQ(looked.ctx, rect, { ...base, qqLooks: { pointColor: "#dc1e1e", lineColor: "#1ea03c", bandColor: "#1e3cdc", lineDash: "dashed", bandDash: "solid" } }, "#fff", "#888");
  const strokes = looked.strokes.slice(-3);
  expect(strokes.map((s) => s.color)).toEqual(["#1ea03c", "#1e3cdc", "#1e3cdc"]);
  expect(strokes[0]!.dash.length).toBeGreaterThan(0);
  expect(strokes[1]!.dash).toEqual([]);
  expect(new Set(looked.fills)).toContain("#dc1e1e");
});

it("an imported Origin page's looks seed the saved options, and a malformed or default one is dropped", () => {
  const out = qqStatState({ book: "Book1", x: "", y: "A" } as never, DS as never, ["A"], {
    qq: { orientation: "data", pointColor: "#dc1e1e", lineDash: "dotted", bandDash: "dotted", bandColor: "blue" },
  });
  expect(out.statPicks?.dist2Extra).toEqual({ qq: { orientation: "data", pointColor: "#dc1e1e", lineDash: "dotted" } });
});
