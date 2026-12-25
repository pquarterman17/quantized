// Which unit each force-curve column is sent in: the picked pair, every pair of "Analyse all pairs", and a batch item.
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { forceAnalyze } from "../../../lib/api/forceCurve";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { runForceItem } from "./forceBatch";
import { retractUnitProblem } from "./forceGuess";
import ForcePairs from "./ForcePairs";
import { DEFAULT_SETTINGS } from "./forceRequest";
import { useForceCurve } from "./useForceCurve";

vi.mock("../../../lib/api/forceCurve", () => ({
  forceHeader: vi.fn(async () => ({ spring_constant: null, sensitivity: null, notes: [] })),
  forceAnalyze: vi.fn(),
}));

const LABELS = ["A extend", "A retract", "B extend", "B retract"];
const book = (units: string[]): Dataset => {
  const time = Array.from({ length: 10 }, (_, i) => i);
  return { id: "a", name: "a", data: { time, values: time.map((t) => [t, t, t, t]), labels: LABELS, units, metadata: { x_column_name: "Z", x_column_unit: "nm" } } } as unknown as Dataset;
};
const open = (units: string[]): void => useApp.setState({ datasets: [book(units)], activeId: "a" });
const sent = () => vi.mocked(forceAnalyze).mock.calls.map(([b]) => b.defl_unit);

beforeEach(() => {
  vi.mocked(forceAnalyze).mockReset().mockImplementation(() => new Promise(() => undefined));
});

function Pairs() {
  const g = useForceCurve();
  const col = Array.from({ length: 10 }, (_, i) => i);
  return (
    <>
      <button onClick={() => g.set({ deflUnit: "mV" })}>mV</button>
      <ForcePairs g={g} loadPairs={async (cols) => ({ z: col, cols: new Map(cols.map((c) => [c, col])) })} />
    </>
  );
}

const runAll = async (n: number): Promise<string[]> => {
  vi.mocked(forceAnalyze).mockReset().mockRejectedValue(new Error("stop"));
  fireEvent.click(screen.getByRole("button", { name: "Analyse all pairs" }));
  await waitFor(() => expect(screen.getAllByText(/^[AB]$/)).toHaveLength(2));
  await waitFor(() => expect(sent().length).toBeGreaterThanOrEqual(n));
  return sent().slice(0, n) as string[];
};

describe("force-curve units", () => {
  it("analyses every pair in the unit its own columns state", async () => {
    open(["V", "V", "nN", "nN"]);
    render(<Pairs />);
    expect(await runAll(2)).toEqual(["V", "nN"]);
  });

  it("keeps a corrected unit for the pairs that state the same one", async () => {
    open(["V", "V", "V", "V"]);
    render(<Pairs />);
    fireEvent.click(screen.getByRole("button", { name: "mV" }));
    expect(await runAll(2)).toEqual(["mV", "mV"]);
  });

  it("keeps a corrected unit when another column with the same stated unit is picked", () => {
    open(["V", "V", "V", "nN"]);
    const { result } = renderHook(() => useForceCurve());
    act(() => result.current.set({ deflUnit: "mV" }));
    act(() => result.current.setPicks({ defl: 2 }));
    expect(result.current.s.deflUnit).toBe("mV");
    act(() => result.current.setPicks({ defl: 3 }));
    expect(result.current.s.deflUnit).toBe("nN");
  });

  it("refuses an approach and a retract in different units instead of reading both as one", async () => {
    expect(retractUnitProblem("V", "nN", "V")).toMatch(/approach is in V and the retract in nN/);
    expect(retractUnitProblem("V", "volts", "V")).toBeNull();
    expect(retractUnitProblem("V", "", "V")).toBeNull();
    expect(retractUnitProblem("V", "nN", "nN")).toBeNull(); // the user's own statement for both
    await expect(runForceItem(book(["V", "nN", "V", "V"]), { z: "Z", defl: "A extend", retract: "A retract" }, { ...DEFAULT_SETTINGS, layout: "columns" })).rejects.toThrow(/pick two columns in one unit/);
    expect(forceAnalyze).not.toHaveBeenCalled();
  });

  it("runs a batch item in the unit the panel set for the same unreadable one, never for another", async () => {
    const run = async (unit: string, stated: string): Promise<string | undefined> => {
      vi.mocked(forceAnalyze).mockReset().mockRejectedValue(new Error("stop"));
      const names = { z: "Z", defl: "A extend", retract: "A retract", stated: { z: "nm", defl: stated } };
      await expect(runForceItem(book([unit, unit, unit, unit]), names, { ...DEFAULT_SETTINGS, layout: "columns", deflUnit: "mV" })).rejects.toThrow("stop");
      return sent()[0];
    };
    expect(await run("counts", "counts")).toBe("mV");
    expect(await run("counts", "V")).toBe("counts"); // the backend refuses it
    expect(await run("nN", "nN")).toBe("nN");
  });
});
