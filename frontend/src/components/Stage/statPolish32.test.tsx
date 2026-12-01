// Wave 32 polish, through the real Statistics stage: the Q-Q level field shows a value that round-trips and
// reads plain decimals only, a Pareto whose total overflows says why, and a mostly blank text column is not
// offered as a category.

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { textGroupColumns } from "../../lib/groupableColumns";
import { textCellsLineUp, textColumnOffered } from "../../lib/originTextColumnCells";
import { levelPercent, plainNumber, qqLevelRefusal } from "../../lib/statOptionRules";
import { PARETO_OVERFLOW_REASON, paretoSeries } from "../../lib/statPareto";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const QQ: Dataset = { id: "qq", name: "qq.csv", data: { time: [1, 2, 3, 4, 5], values: [[2], [3], [1], [5], [4]], labels: ["v"], units: [""], metadata: {} } };

function load(ds: Dataset, statPicks: Record<string, unknown>) {
  useApp.setState({ theme: "dark", accent: "violet", datasets: [ds], activeId: ds.id, selection: null, yKeys: [0], xKey: null, seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: statPicks as never, history: [], future: [] });
}
async function enter(box: HTMLElement, text: string) {
  await userEvent.clear(box);
  await userEvent.type(box, `${text}{Enter}`);
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("fetch", vi.fn(async (_p: string, init: { body: string }) => {
    const b = JSON.parse(init.body) as Record<string, unknown>;
    const theo = [-1.2, -0.5, 0, 0.5, 1.2];
    return new Response(JSON.stringify({
      theoretical_quantiles: theo, sample_quantiles: [1, 2, 3, 4, 5], slope: 1, intercept: 3, r_squared: 1, dist: "norm", n: 5,
      ...(b.band ? { band: { method: b.band, level: b.level, lower: theo.map((t) => t + 2), upper: theo.map((t) => t + 4) } } : {}),
    }), { status: 200, headers: { "content-type": "application/json" } });
  }));
});

describe("plainNumber", () => {
  it("reads plain decimal and scientific notation, nothing else", () => {
    expect(["95", " 0.5 ", "-3", "+2.", ".25", "1e-7", "1E3", "2.5e+2"].map(plainNumber)).toEqual([95, 0.5, -3, 2, 0.25, 1e-7, 1000, 250]);
    for (const bad of ["0x10", "0b11", "0o7", "Infinity", "-Infinity", "1_0", "1e", "e5", "", " ", "1,5", "abc", "1 2", "NaN"]) {
      expect(Number.isNaN(plainNumber(bad)), bad).toBe(true);
    }
  });
});

describe("levelPercent", () => {
  it("is the shortest percent that divides back to the level, and never a refused value", () => {
    for (const level of [0.95, 0.9, 0.99, 0.9999, 0.9999999, 1e-7, 0.005, 0.123456789, 0.5, 1 - 1e-12]) {
      const p = levelPercent(level);
      expect(p / 100, String(level)).toBeCloseTo(level, 14);
      expect(Math.abs(p / 100 - level), String(level)).toBeLessThanOrEqual(level * 4 * Number.EPSILON);
      expect(qqLevelRefusal(p / 100), String(level)).toBeNull();
      expect(p > 0 && p < 100, String(level)).toBe(true);
    }
    expect([levelPercent(0.95), levelPercent(0.9999999), levelPercent(1e-7)]).toEqual([95, 99.99999, 0.00001]);
  });
});

describe("Q-Q level field", () => {
  it("shows a saved 0.9999999 as 99.99999 and 1e-7 as 0.00001, and accepts what it shows", async () => {
    for (const [saved, shown] of [[0.9999999, "99.99999"], [1e-7, "0.00001"]] as const) {
      load(QQ, { mode: "qq", dist2Extra: { qq: { band: { method: "order", level: saved } } } });
      const { unmount } = render(<StatStage />);
      const box = await screen.findByRole("textbox", { name: "band level percent" });
      expect(box).toHaveValue(shown);
      await enter(box, shown);
      expect(screen.queryByRole("alert")).toBeNull(); // retyping the shown text is accepted
      expect(box).toHaveValue(shown);
      expect(useApp.getState().statPicks.dist2Extra?.qq?.band?.level).toBeCloseTo(saved, 14);
      unmount();
    }
  });

  it("refuses hex, binary and Infinity text with the not-a-number reason and changes nothing", async () => {
    load(QQ, { mode: "qq", dist2Extra: { qq: { band: { method: "order", level: 0.9 } } } });
    render(<StatStage />);
    const box = await screen.findByRole("textbox", { name: "band level percent" });
    for (const bad of ["0x10", "0b11", "Infinity"]) {
      await enter(box, bad);
      expect(screen.getByRole("alert")).toHaveTextContent(`"${bad}" is not a number`);
      expect(box).toHaveValue("90");
      expect(useApp.getState().statPicks.dist2Extra?.qq?.band?.level).toBe(0.9);
    }
    await enter(box, "8e1");
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(useApp.getState().statPicks.dist2Extra?.qq?.band?.level).toBeCloseTo(0.8, 12));
  });
});

describe("a Pareto whose total overflows", () => {
  it("is refused with the reason by the series, and by the stage", async () => {
    expect(() => paretoSeries(["a", "a", "b"], [1e308, 1e308, 1])).toThrow(PARETO_OVERFLOW_REASON);
    const ok = paretoSeries(["a", "b"], [1e308, 1]);
    expect([...ok.percent, ...ok.cumulative].every(Number.isFinite)).toBe(true);
    const ds: Dataset = {
      id: "big", name: "big.csv",
      data: { time: [1, 2, 3], values: [[1e308, 0], [1e308, 0], [1, 1]], labels: ["cost", "kind"], units: ["", ""], metadata: {}, cat_levels: { 1: ["a", "b"] } },
    };
    load(ds, { mode: "pareto" });
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
    await userEvent.click(screen.getByRole("radio", { name: "Sum of" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "value" }), "cost");
    await waitFor(() => expect(screen.getByTestId("stat-stage-error")).toHaveTextContent("more than the largest number"));
  });
});

describe("a mostly blank short text column", () => {
  const sheet = (n: number) => ({ time: Array.from({ length: n }, (_, i) => i + 1), values: Array.from({ length: n }, (_, i) => [i]), labels: ["v"], units: [""] });
  const d = (n: number, cells: unknown[]) => ({ ...sheet(n), metadata: { origin_text_columns: { A: cells } } }) as never;

  it("is offered only with two filled cells covering half the rows; a full-length column always is", () => {
    expect(textGroupColumns(d(6, ["a"]))).toEqual([]); // one cell: one level
    expect(textGroupColumns(d(6, ["a", "b"]))).toEqual([]); // 2 of 6: under half
    expect(textGroupColumns(d(6, ["a", "b", "a"])).map((c) => c.label)).toEqual(["A"]); // 3 of 6
    expect(textGroupColumns(d(6, ["a", "", "nan", " ", "b"]))).toEqual([]); // 5 cells but only 2 filled
    expect(textGroupColumns(d(6, ["a", "", "b", "", "a"])).map((c) => c.label)).toEqual(["A"]); // 3 filled
    expect(textGroupColumns(d(6, ["a", "", "", "", "", ""])).map((c) => c.label)).toEqual(["A"]); // full length: as before
    expect(textColumnOffered(d(2, ["a"]), ["a"])).toBe(false); // not OFFERED: one level
    expect(textCellsLineUp(d(2, ["a"]), ["a"])).toBe(true); // but a reader still reads a column chosen before
    expect(textCellsLineUp(d(6, []), ["a", "b", "c", "d", "e", "f", "g"])).toBe(false); // never longer
  });

  it("is not offered as a Pareto category, while the half-filled one in the F-180 layout still is", async () => {
    const cost = [4, 1, 3, 2, 5, 6, 7];
    const ds: Dataset = {
      id: "ts", name: "ts.csv",
      data: { time: cost.map((_, i) => i + 1), values: cost.map((v) => [v]), labels: ["cost"], units: [""], metadata: { origin_text_columns: { NOTE: ["x"], KIND: ["bolt", "nut", "", "bolt", "nut"] } } },
    };
    load(ds, { mode: "pareto" });
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    const names = [...screen.getByRole("combobox", { name: "category" }).querySelectorAll("option")].map((o) => o.textContent);
    expect(names).toContain("KIND");
    expect(names).not.toContain("NOTE");
  });
});
