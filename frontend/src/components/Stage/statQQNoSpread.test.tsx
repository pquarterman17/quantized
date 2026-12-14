// A constant sample under the default least-squares Q-Q line: the calc answers `r_squared: null` with
// the reason "no spread" (tests/test_stat_polish32.py pins the numbers). The Statistics stage takes
// that answer without an error and shows no "NaN" anywhere.

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DS: Dataset = {
  id: "flat", name: "flat.csv",
  data: { time: [1, 2, 3, 4], values: [[5], [5], [5], [5]], labels: ["v"], units: [""], metadata: {} },
};
const bodies: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  bodies.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (_p: string, init: { body: string }) => {
    bodies.push(JSON.parse(init.body) as Record<string, unknown>);
    const res = {
      theoretical_quantiles: [-1, -0.3, 0.3, 1], sample_quantiles: [5, 5, 5, 5], slope: 0, intercept: 5,
      r_squared: null, r_squared_reason: "no spread", dist: "norm", n: 4,
    };
    return new Response(JSON.stringify(res), { status: 200, headers: { "content-type": "application/json" } });
  }));
  useApp.setState({
    theme: "dark", accent: "violet", datasets: [DS], activeId: "flat", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: { mode: "qq" }, history: [], future: [],
  });
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});

describe("Q-Q on a constant sample in the Statistics stage", () => {
  it("draws on the null R-squared without an error or a NaN", async () => {
    const { container } = render(<StatStage />);
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    expect(bodies[0]).toEqual({ data: [5, 5, 5, 5], dist: "norm" });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "line" })).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(container.textContent ?? "").not.toMatch(/NaN/);
  });
});
