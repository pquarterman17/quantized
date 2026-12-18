// A joint peak fit's model curve comes back when a project is reopened: derived from the saved peak table
// (no new saved key), through the real workspace save / parse / load path.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createFigureDocument } from "../lib/figureDocument";
import { peakDataFingerprint, peakTableFromFit } from "../lib/peakTableFit";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset, MultiFitResult } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { useApp } from "./useApp";
import { resetWindowOverlaysForTests } from "./windowOverlays";
import { loadWindowOverlays } from "./windowOverlaysLazy";

const time = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const BASE: Dataset = {
  id: "d1", name: "two.csv",
  data: { time, values: time.map((t) => [1 + 0.1 * t + 4 / (1 + 4 * (t - 2) ** 2) + 6 / (1 + 4 * (t - 6) ** 2)]), labels: ["I"], units: ["cps"], metadata: {} },
};
const FIT: MultiFitResult = {
  peaks: [
    { center: 2, fwhm: 1, height: 4, bg: 1, eta: null, area: 4, status: "fitted(global)", model: "Lorentzian" },
    { center: 6, fwhm: 1, height: 6, bg: 1, eta: null, area: 6, status: "fitted(global)", model: "Lorentzian" },
  ],
  bgCoeffs: [1, 0.1], R2: 0.99, rmse: 0.1, nPeaks: 2, model: "Lorentzian",
};
const SRC = { datasetId: "d1", datasetName: "two.csv", method: "simultaneous" as const, bgDegree: 1, linkMode: "None", constrain: false, wavelengthA: null, fingerprint: peakDataFingerprint(BASE) };
const DS: Dataset = { ...BASE, peakTable: peakTableFromFit(FIT, SRC, null) };

function plotWindow(): PlotWindow {
  const view = { ...defaultPlotView(), yKeys: [0] };
  return {
    id: "w1", kind: "plot", title: "two", datasetId: "d1", geometry: { x: 0, y: 0, w: 400, h: 300 },
    z: 0, winState: "normal", view, bg: "theme", linkGroup: null, pinned: false,
    document: createFigureDocument({ id: "fig", name: "two", datasetId: "d1", view }),
  };
}

beforeAll(async () => { await loadWindowOverlays(); });
beforeEach(() => {
  resetWindowOverlaysForTests();
  useApp.setState(useApp.getInitialState(), true);
});

async function saveAndReopen(ds: Dataset): Promise<void> {
  useApp.setState({ datasets: [ds], activeId: "d1", yKeys: [0], plotWindows: [plotWindow()], focusedWindowId: "w1", fitOverlay: null });
  const s = useApp.getState();
  const content = serializeWorkspace({ ...s, plotWindows: s.windowsForSave() });
  expect(content).not.toContain("fit: Lorentzian"); // the name is derived, never saved
  useApp.setState(useApp.getInitialState(), true);
  resetWindowOverlaysForTests();
  useApp.getState().loadWorkspace(parseWorkspace(content, { width: 5000, height: 5000 }));
}

describe("reopening a project with a Fit all together table", () => {
  it("redraws the named model curve, and Undo of the fit would take it away again", async () => {
    await saveAndReopen(DS);
    await expect.poll(() => useApp.getState().fitOverlay).not.toBeNull();
    const o = useApp.getState().fitOverlay!;
    expect(o).toMatchObject({ datasetId: "d1", curveFit: true, name: "fit: Lorentzian, 2 peaks" });
    expect(o.y[2]).toBeCloseTo(1 + 0.2 + 4 + 6 / (1 + 4 * 16), 9);
    // the table no longer describes the curve: it goes (the watcher is installed on reopen too)
    const ds = useApp.getState().datasets[0]!;
    useApp.setState({ datasets: [{ ...ds, peakTable: undefined }] });
    expect(useApp.getState().fitOverlay).toBeNull();
  });

  it("draws nothing when the data changed after the fit (stale table)", async () => {
    const edited: Dataset = { ...DS, data: { ...DS.data, values: DS.data.values.map((r, i) => (i === 3 ? [99] : r)) } };
    await saveAndReopen(edited);
    await new Promise((r) => setTimeout(r, 200));
    expect(useApp.getState().fitOverlay).toBeNull();
  });
});
