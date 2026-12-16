import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { mixedUnitsMessage } from "./statMixedUnits";

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const data = (units: string[]) => ({ time: [1, 2, 3], values: [[1000, 1e-4], [2000, 2e-4], [3000, 3e-4]], labels: ["Resistance", "Moment"], units, metadata: {} });

describe("mixedUnitsMessage", () => {
  it("names both units when per-channel channels differ", () => {
    const msg = mixedUnitsMessage("bar", null, [0, 1], [0, 1], data(["Ohm", "emu"]));
    expect(msg).toContain("Resistance (Ohm)");
    expect(msg).toContain("Moment (emu)");
    expect(msg).toContain("one unit");
  });
  it("covers every mode that shares one value axis across channels", () => {
    for (const mode of ["box", "violin", "strip", "ridgeline", "sideviolin", "lollipop"] as const) {
      expect(mixedUnitsMessage(mode, null, [0, 1], [], data(["Ohm", "emu"])), mode).not.toBeNull();
    }
  });
  it("accepts equal units (any case), a missing unit, a group column, and a mode with its own axes", () => {
    expect(mixedUnitsMessage("box", null, [0, 1], [], data(["Ohm", "ohm"]))).toBeNull();
    expect(mixedUnitsMessage("box", null, [0, 1], [], data(["Ohm", ""]))).toBeNull();
    expect(mixedUnitsMessage("box", 1, [0, 1], [], data(["Ohm", "emu"]))).toBeNull(); // groups are levels of ONE value column
    expect(mixedUnitsMessage("histogram", null, [0, 1], [], data(["Ohm", "emu"]))).toBeNull();
  });
});

describe("the Stat Stage with channels of different units", () => {
  const ds = (units: string[]): Dataset => ({ id: "t", name: "t.csv", data: data(units) });
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
  });
  afterEach(() => {
    // Unmount first: a stage effect still mounting after the stub is gone throws on CI.
    cleanup();
    vi.unstubAllGlobals();
  });
  const open = (units: string[]) => {
    useApp.setState({ statMode: true, datasets: [ds(units)], activeId: "t", selection: null, yKeys: [0, 1], xKey: null, seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: {}, history: [], future: [] });
    return render(<StatStage />);
  };
  it("says why nothing is drawn instead of drawing a flat channel", async () => {
    open(["Ohm", "emu"]);
    expect(await screen.findByTestId("stat-stage-error")).toHaveTextContent(/different units/);
  });
  it("draws as before when the units agree", async () => {
    open(["Ohm", "Ohm"]);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("stat-stage-error")).toBeNull();
  });
});
