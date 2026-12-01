// The numeric Stat option fields through their real controls (pass 27 C1 / U1): each accepts exactly the
// interval the route accepts (`lib/statOptionRules`), and a value outside it is refused WITH the reason
// beside the field, the field snapped back to the value the figure draws, nothing written to the picks.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsMarginal } from "../../lib/api/statsDist2";
import { binStartRefusal, binWidthRefusal, paretoCutoffRefusal, qqLevelRefusal } from "../../lib/statOptionRules";
import type { Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import StatDist2Controls from "./StatDist2Controls";
import StatStage from "./StatStage";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const QQ: Dataset = { id: "qq", name: "qq.csv", data: { time: [1, 2, 3, 4, 5], values: [[2], [3], [1], [5], [4]], labels: ["v"], units: [""], metadata: {} } };
const PARETO: Dataset = {
  id: "pp", name: "pp.csv",
  data: { time: [1, 2, 3, 4], values: [[4, 0], [1, 1], [3, 0], [2, 1]], labels: ["cost", "kind"], units: ["", ""], metadata: {}, cat_levels: { 1: ["bolt", "nut"] } },
};
const MARG: Dataset = { id: "m", name: "m.csv", data: { time: [1, 2, 3, 4], values: [[1, 2], [2, 3], [3, 5], [4, 4]], labels: ["x", "y"], units: ["", ""], metadata: {} } };
const bodies: Record<string, unknown>[] = [];

function load(ds: Dataset, statPicks: Record<string, unknown>) {
  useApp.setState({ theme: "dark", accent: "violet", datasets: [ds], activeId: ds.id, selection: null, yKeys: [0], xKey: null, seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: statPicks as never, history: [], future: [] });
}
async function enter(box: HTMLElement, text: string) {
  await userEvent.clear(box);
  await userEvent.type(box, `${text}{Enter}`);
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  bodies.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (_p: string, init: { body: string }) => {
    const b = JSON.parse(init.body) as Record<string, unknown>;
    bodies.push(b);
    const theo = [-1.2, -0.5, 0, 0.5, 1.2];
    return new Response(JSON.stringify({
      theoretical_quantiles: theo, sample_quantiles: [1, 2, 3, 4, 5], slope: 1, intercept: 3, r_squared: 1, dist: "norm", n: 5,
      ...(b.band ? { band: { method: b.band, level: b.level, lower: theo.map((t) => t + 2), upper: theo.map((t) => t + 4) } } : {}),
    }), { status: 200, headers: { "content-type": "application/json" } });
  }));
  vi.mocked(statsMarginal).mockReset();
});

describe("the rules are the route's intervals", () => {
  it("open at both ends where the route is", () => {
    expect([0, 1, -0.5, 1.5, Number.NaN].every((v) => qqLevelRefusal(v) !== null)).toBe(true);
    expect([0.005, 0.9999, 0.5].map(qqLevelRefusal)).toEqual([null, null, null]); // 0.5 % and 99.99 %: what the old min/max flagged
    expect([0, 100, -5, 101].every((v) => paretoCutoffRefusal(v) !== null)).toBe(true);
    expect([0.001, 50, 99.999].map(paretoCutoffRefusal)).toEqual([null, null, null]);
    expect([0, -1, Number.POSITIVE_INFINITY].every((v) => binWidthRefusal(v) !== null)).toBe(true);
    expect(binWidthRefusal(1e-9)).toBeNull();
    expect([binStartRefusal(-3), binStartRefusal(Number.NaN)]).toEqual([null, expect.any(String)]);
  });
});

describe("Q-Q level field", () => {
  it("accepts 0.5 and 99.99, and refuses 101, 100, 0, -5, blank and text with a reason and no change", async () => {
    load(QQ, { mode: "qq", dist2Extra: { qq: { band: { method: "order", level: 0.95 } } } });
    render(<StatStage />);
    await waitFor(() => expect(bodies.length).toBeGreaterThan(0));
    const level = screen.getByRole("textbox", { name: "band level percent" });
    expect(level).toHaveValue("95");
    expect(level).not.toHaveAttribute("min");
    expect(level).not.toHaveAttribute("max");
    for (const [typed, level01] of [["0.5", 0.005], ["99.99", 0.9999]] as const) {
      await enter(level, typed);
      await waitFor(() => expect(bodies.at(-1)?.level).toBeCloseTo(level01, 12));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(useApp.getState().statPicks.dist2Extra?.qq?.band?.level).toBeCloseTo(level01, 12);
    }
    await enter(level, "90");
    await waitFor(() => expect(bodies.at(-1)).toMatchObject({ level: 0.9 }));
    const sent = bodies.length;
    for (const bad of ["101", "100", "0", "-5", "abc", " "]) {
      await enter(level, bad);
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(level).toHaveAttribute("aria-invalid", "true");
      expect(level).toHaveValue("90"); // snapped back to what the figure draws
      expect(useApp.getState().statPicks.dist2Extra?.qq?.band?.level).toBe(0.9);
    }
    await enter(level, "101");
    expect(screen.getByRole("alert")).toHaveTextContent("101: the level must be strictly between 0 and 100 %");
    await enter(level, "");
    expect(screen.getByRole("alert")).toHaveTextContent("enter a number");
    expect(bodies.length).toBe(sent); // no refused value reached the route
    await userEvent.clear(level);
    await userEvent.type(level, "7");
    expect(screen.queryByRole("alert")).toBeNull(); // typing clears the reason
    await userEvent.keyboard("5{Enter}");
    await waitFor(() => expect(bodies.at(-1)).toMatchObject({ level: 0.75 }));
  });
});

describe("Pareto reference percent field", () => {
  it("refuses 0, 100, 101, -5 and blank with a reason, keeps the last value, accepts 50 and 99.9", async () => {
    load(PARETO, { mode: "pareto", dist2Extra: { paretoCutoff: 80 } });
    render(<StatStage />);
    const pct = await screen.findByRole("textbox", { name: "reference percent" });
    for (const bad of ["0", "100", "101", "-5", ""]) {
      await enter(pct, bad);
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(pct).toHaveValue("80");
      expect(useApp.getState().statPicks.dist2Extra?.paretoCutoff).toBe(80);
    }
    await enter(pct, "100");
    expect(screen.getByRole("alert")).toHaveTextContent("100: the reference must be strictly between 0 and 100 %");
    await enter(pct, "50");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(useApp.getState().statPicks.dist2Extra?.paretoCutoff).toBe(50);
    await enter(pct, "99.9");
    expect(useApp.getState().statPicks.dist2Extra?.paretoCutoff).toBe(99.9);
  });
});

describe("marginal bin width and start fields", () => {
  function Toolbar() {
    const st = useStatStage({
      active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
      onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
    });
    return <StatDist2Controls st={st} />;
  }
  it("refuses a zero, negative or non-numeric width and a non-numeric start, with a reason and no change", async () => {
    load(MARG, { mode: "marginal", marginal: "histogram", histCols: [0], bins: "sturges", dist2Extra: { binX: { width: 1, start: 0 } } });
    render(<Toolbar />);
    const width = screen.getByLabelText("x bin width");
    for (const bad of ["0", "-1", "abc"]) {
      fireEvent.change(width, { target: { value: bad } });
      fireEvent.blur(width);
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(width).toHaveValue("1");
      expect(useApp.getState().statPicks.dist2Extra?.binX).toEqual({ width: 1, start: 0 });
    }
    fireEvent.change(width, { target: { value: "0" } });
    fireEvent.blur(width);
    expect(await screen.findByRole("alert")).toHaveTextContent("0: the bin width must be greater than 0");
    const start = screen.getByLabelText("x bin start");
    fireEvent.change(start, { target: { value: "x1" } });
    fireEvent.blur(start);
    expect(await screen.findByText('"x1" is not a number')).toHaveAttribute("role", "alert");
    expect(useApp.getState().statPicks.dist2Extra?.binX).toEqual({ width: 1, start: 0 });
    fireEvent.change(start, { target: { value: "-2.5" } });
    fireEvent.blur(start);
    await waitFor(() => expect(useApp.getState().statPicks.dist2Extra?.binX).toEqual({ width: 1, start: -2.5 }));
    expect(screen.queryByText('"x1" is not a number')).toBeNull(); // the start field's own reason clears on its accepted commit
  });
});

describe("a refusal's reason goes when the field holds its valid value again (wave 34 C6)", () => {
  it("an Enter refusal's reason clears when focus leaves the field, switching Count to Sum of included", async () => {
    load(PARETO, { mode: "pareto", dist2Extra: { paretoCutoff: 50 } });
    render(<StatStage />);
    const pct = await screen.findByRole("textbox", { name: "reference percent" });
    await enter(pct, "150");
    expect(screen.getByRole("alert")).toHaveTextContent("150: the reference must be strictly between 0 and 100 %");
    expect(pct).toHaveValue("50"); // snapped back, still focused: #1364's rule keeps the reason for now
    await userEvent.click(screen.getByText("Sum of"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(useApp.getState().statPicks.dist2Extra?.paretoCutoff).toBe(50);
  });
  it("a refusal made by the blur itself keeps its reason (nothing has shown it yet)", async () => {
    load(PARETO, { mode: "pareto", dist2Extra: { paretoCutoff: 50 } });
    render(<StatStage />);
    const pct = await screen.findByRole("textbox", { name: "reference percent" });
    await userEvent.clear(pct);
    await userEvent.type(pct, "150");
    await userEvent.tab();
    expect(await screen.findByRole("alert")).toHaveTextContent("150:");
  });
});

describe("marginal bins rule follows the widths set through the real fields (wave 34 U2)", () => {
  function Toolbar() {
    const st = useStatStage({
      active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
      onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
    });
    return <StatDist2Controls st={st} />;
  }
  it("x width: the rule is y's; both widths: disabled; clearing one: back to one axis", async () => {
    load(MARG, { mode: "marginal", marginal: "histogram", histCols: [0], bins: "sturges" });
    render(<Toolbar />);
    expect(screen.getByLabelText("bins")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("x bin width"), { target: { value: "2" } });
    fireEvent.blur(screen.getByLabelText("x bin width"));
    expect(await screen.findByLabelText("bins (y only)")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("y bin width"), { target: { value: "1" } });
    fireEvent.blur(screen.getByLabelText("y bin width"));
    await waitFor(() => expect(screen.getByLabelText("bins")).toBeDisabled());
    fireEvent.change(screen.getByLabelText("x bin width"), { target: { value: "" } });
    fireEvent.blur(screen.getByLabelText("x bin width"));
    expect(await screen.findByLabelText("bins (x only)")).toBeEnabled();
  });
});
