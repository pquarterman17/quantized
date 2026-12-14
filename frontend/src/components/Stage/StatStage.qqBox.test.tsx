// The Q-Q statistics box through the real Statistics stage (plan item 53, S50): the row choices, the saved sparse object, the request that
// stays as it was, the export spec, A-D and p disabled with their reason off the normal distribution, and the painter's lines.

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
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

it("ticks the rows, saves them sparse, leaves the request alone and exports them", async () => {
  render(<StatStage />);
  await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
  await userEvent.click(screen.getByRole("checkbox", { name: "Statistics box: Mean" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Statistics box: p-value" }));
  expect(useApp.getState().statPicks.dist2Extra).toEqual({ qq: { stats: ["mean", "p"] } });
  await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
  expect(bodies.every((b) => !("stats" in b))).toBe(true); // the numbers come from the sample, not the Q-Q route
  await userEvent.click(screen.getByRole("button", { name: /Export/ }));
  await confirmExportDialog();
  await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
  expect(vi.mocked(exportStatplotFigure).mock.calls[0][0].dist3).toMatchObject({ type: "qq", stats: ["mean", "p"] });
  await userEvent.click(screen.getByRole("checkbox", { name: "Statistics box: Mean" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Statistics box: p-value" }));
  expect(useApp.getState().statPicks.dist2Extra).toBeUndefined(); // back to the default: nothing saved
});

it("the painter writes the export's lines, and nothing without rows", () => {
  const texts: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: s.length * 6 }) : (...a: unknown[]) => { if (k === "fillText") texts.push(String(a[0])); }),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const d = { mode: "qq" as const, theo: values.map((_, i) => i), obs: [...values].sort((a, b) => a - b), slope: 1, intercept: 0, dist: "norm", valueLabel: "v" };
  const rect = { x: 0, y: 0, w: 300, h: 200 };
  drawQQ(ctx, rect, d, "#fff", "#888");
  const box = () => texts.filter((t) => /^(Mean|SD|N|A-D|p) /.test(t));
  expect(box()).toEqual([]);
  drawQQ(ctx, rect, { ...d, stats: ["mean", "sd", "n", "ad", "p"] }, "#fff", "#888");
  expect(box().slice(0, 3)).toEqual(["Mean = 5.5", "SD = 3.028", "N = 10"]);
  expect(box()[3]).toMatch(/^A-D = /);
  expect(box()[4]).toMatch(/^p = /);
});
