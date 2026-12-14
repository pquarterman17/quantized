// The Q-Q legend (F-932): the control and its one-sentence tooltip, the saved sparse names (the .dwk round trip is
// `cleanDist2Extra`), the export field, the painter's rows, and an imported page's names.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { qqStatState } from "../../lib/originQQState";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { QQ_LEGEND_NAMES, qqExportFields } from "../../lib/statQQOpts";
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

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.stubGlobal("fetch", vi.fn(async (_p: string, init: { body: string }) => {
    const b = JSON.parse(init.body) as Record<string, unknown>;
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

it("switches the legend on with Origin's names, saves them and exports them", async () => {
  render(<StatStage />);
  const box = await screen.findByRole("checkbox", { name: "legend" });
  const tip = box.closest("label")?.getAttribute("title") ?? "";
  expect(tip.length).toBeGreaterThan(20);
  expect(tip.match(/[.!?](\s|$)/g)?.length ?? 0).toBeLessThanOrEqual(1);
  expect(box).not.toBeChecked();
  fireEvent.click(box);
  expect(useApp.getState().statPicks.dist2Extra).toEqual({ qq: { legend: QQ_LEGEND_NAMES } });
  await userEvent.click(screen.getByRole("button", { name: /Export/ }));
  await confirmExportDialog();
  await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
  expect(vi.mocked(exportStatplotFigure).mock.calls[0][0].dist3).toMatchObject({ type: "qq", legend: QQ_LEGEND_NAMES });
  fireEvent.click(screen.getByRole("checkbox", { name: "legend" }));
  expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
});

it("keeps a saved legend only when it names all four entries", () => {
  const names = ["a", "b", "c", "d"];
  expect(cleanDist2Extra({ qq: { legend: names } }).qq?.legend).toEqual(names);
  expect(cleanDist2Extra({ qq: { legend: ["a", "b"] } }).qq).toBeUndefined();
  expect(cleanDist2Extra({ qq: { legend: ["a", "", "c", "d"] } }).qq).toBeUndefined();
  expect(qqExportFields(undefined, "norm", "v").dist3).not.toHaveProperty("legend");
});

it("an imported page's names seed the saved options", () => {
  const out = qqStatState({ book: "B", x: "", y: "A" } as never, DS as never, ["A"], { qq: { orientation: "data", legend: QQ_LEGEND_NAMES } });
  expect(out.statPicks?.dist2Extra).toEqual({ qq: { orientation: "data", legend: QQ_LEGEND_NAMES } });
});

function recorder() {
  const texts: string[] = [];
  const st: Record<string, unknown> = {};
  const ctx = new Proxy(st, {
    get: (t, k: string) => (k === "measureText" ? () => ({ width: 5 }) : k === "fillText" ? (s: string) => { texts.push(s); } : k in t ? t[k] : () => {}),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}
const base = { mode: "qq" as const, theo: values.map((_, i) => i), obs: [...values].sort((a, b) => a - b), slope: 1, intercept: 0, dist: "norm", valueLabel: "v" };
const band = { lower: values.map((_, i) => i - 1), upper: values.map((_, i) => i + 1) };
const rect = { x: 0, y: 0, w: 300, h: 200 };

it("the painter names one row per artist drawn, and none without a legend", () => {
  const none = recorder();
  drawQQ(none.ctx, rect, base, "#fff", "#888");
  expect(none.texts).not.toContain("Reference Line");
  const noBand = recorder();
  drawQQ(noBand.ctx, rect, { ...base, qqLegend: QQ_LEGEND_NAMES }, "#fff", "#888");
  expect(noBand.texts).toEqual(expect.arrayContaining(["Expected Value", "Reference Line"]));
  expect(noBand.texts).not.toContain("Lower Percentiles");
  const withBand = recorder();
  drawQQ(withBand.ctx, rect, { ...base, band, qqLegend: QQ_LEGEND_NAMES }, "#fff", "#888");
  expect(withBand.texts).toEqual(expect.arrayContaining(QQ_LEGEND_NAMES));
});
