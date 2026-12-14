// The Q-Q options through the real Statistics stage: the X axis, line and band controls, the level
// field and Export, driven the way a user does (the numbers and the request are pinned by
// statQQParity.test.ts and tests/test_stat_qq.py).

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { confirmExportDialog } from "./statExportDialogTestUtil";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DS: Dataset = {
  id: "qq", name: "qq.csv",
  data: { time: [1, 2, 3, 4, 5], values: [[2], [3], [1], [5], [4]], labels: ["v"], units: [""], metadata: {} },
};
const bodies: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  bodies.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (_p: string, init: { body: string }) => {
    const b = JSON.parse(init.body) as Record<string, unknown>;
    bodies.push(b);
    const theo = [-1.2, -0.5, 0, 0.5, 1.2];
    const res = {
      theoretical_quantiles: theo, sample_quantiles: [1, 2, 3, 4, 5], slope: 1, intercept: 3, r_squared: 1, dist: "norm", n: 5,
      ...(b.band ? { band: { method: b.band, level: b.level, lower: theo.map((t) => t + 2), upper: theo.map((t) => t + 4) } } : {}),
    };
    return new Response(JSON.stringify(res), { status: 200, headers: { "content-type": "application/json" } });
  }));
  useApp.setState({
    statMode: true,
    theme: "dark", accent: "violet", datasets: [DS], activeId: "qq", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: { mode: "qq" }, history: [], future: [],
  });
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});

describe("Q-Q options in the Statistics stage", () => {
  it("picks the axis, line, band and level, sends them, saves them sparse and exports them", async () => {
    render(<StatStage />);
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    expect(bodies[0]).toEqual({ data: [2, 3, 1, 5, 4], dist: "norm" }); // the default request is unchanged
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "X axis" }), "data");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "line" }), "quartile");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "band" }), "order");
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ qq: { orientation: "data", line: "quartile", band: { method: "order", level: 0.95 } } });
    await waitFor(() => expect(bodies.at(-1)).toMatchObject({ line: "quartile", band: "order", level: 0.95 }));

    const level = screen.getByRole("textbox", { name: "band level percent" });
    await userEvent.clear(level);
    await userEvent.type(level, "90");
    await userEvent.tab();
    await waitFor(() => expect(bodies.at(-1)).toMatchObject({ level: 0.9 }));

    await userEvent.click(screen.getByRole("button", { name: /Export/ }));

    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0];
    expect(spec).toMatchObject({ kind: "qq", x_label: "Sample quantiles (v)", y_label: "Theoretical quantiles (norm)" });
    expect(spec.dist3).toEqual({ type: "qq", orientation: "data", line: "quartile", band: "order", level: 0.9 });

    // the normal-theory band is derived for the mean-and-SD line: choosing it switches the line, visibly
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "line" }), "ls");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "band" }), "wald");
    expect(useApp.getState().statPicks.dist2Extra?.qq).toMatchObject({ line: "moment", band: { method: "wald" } });
    expect(screen.getByRole("combobox", { name: "line" })).toHaveValue("moment");

    // back to every default: the saved object disappears (sparse)
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "X axis" }), "theory");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "line" }), "ls");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "band" }), "none");
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });
});
