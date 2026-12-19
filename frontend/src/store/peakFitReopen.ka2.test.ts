// A joint fit made with a Kα1 + Kα2 doublet is redrawn WITH its Kα2 copies when the project is reopened: the doublet
// the fit used is the peak table's `provenance.ka2`, written only when one was used (the key is a safe-drop for
// older releases, see the note in lib/workspaceForwardCompat.ts). Through the real workspace save / parse / load path.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createFigureDocument } from "../lib/figureDocument";
import { ka2Center, ka2Of } from "../lib/peakComposite";
import { peakDataFingerprint, peakTableFromFit } from "../lib/peakTableFit";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset, MultiFitResult } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { useApp } from "./useApp";
import { resetWindowOverlaysForTests } from "./windowOverlays";
import { loadWindowOverlays } from "./windowOverlaysLazy";

const CU = { ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.5 };
const time = Array.from({ length: 401 }, (_, i) => 30 + i * 0.1);
const lor = (x: number, c: number, fw: number, h: number): number => h / (1 + (4 * (x - c) ** 2) / fw ** 2);
const BASE: Dataset = {
  id: "d1", name: "film.xrdml",
  data: { time, values: time.map((t) => [2 + lor(t, 40, 0.3, 100) + lor(t, 60, 0.3, 80)]), labels: ["I"], units: ["cps"], metadata: {} },
};
const FIT: MultiFitResult = {
  peaks: [
    { center: 40, fwhm: 0.3, height: 100, bg: 2, eta: null, area: 1, status: "fitted(global)", model: "Lorentzian" },
    { center: 60, fwhm: 0.3, height: 80, bg: 2, eta: null, area: 1, status: "fitted(global)", model: "Lorentzian" },
  ],
  bgCoeffs: [2], R2: 0.99, rmse: 0.1, nPeaks: 2, model: "Lorentzian",
};
const SRC = {
  datasetId: "d1", datasetName: "film.xrdml", method: "simultaneous" as const, bgDegree: 0, linkMode: "None",
  constrain: false, wavelengthA: 1.540598, fingerprint: peakDataFingerprint(BASE), now: new Date("2026-12-19T00:00:00Z"),
};

function plotWindow(): PlotWindow {
  const view = { ...defaultPlotView(), yKeys: [0] };
  return {
    id: "w1", kind: "plot", title: "film", datasetId: "d1", geometry: { x: 0, y: 0, w: 400, h: 300 },
    z: 0, winState: "normal", view, bg: "theme", linkGroup: null, pinned: false,
    document: createFigureDocument({ id: "fig", name: "film", datasetId: "d1", view }),
  };
}

beforeAll(async () => { await loadWindowOverlays(); });
beforeEach(() => {
  resetWindowOverlaysForTests();
  useApp.setState(useApp.getInitialState(), true);
});

async function saveAndReopen(ds: Dataset): Promise<string> {
  useApp.setState({ datasets: [ds], activeId: "d1", yKeys: [0], plotWindows: [plotWindow()], focusedWindowId: "w1", fitOverlay: null });
  const s = useApp.getState();
  const content = serializeWorkspace({ ...s, plotWindows: s.windowsForSave() });
  useApp.setState(useApp.getInitialState(), true);
  resetWindowOverlaysForTests();
  useApp.getState().loadWorkspace(parseWorkspace(content, { width: 5000, height: 5000 }));
  return content;
}

/** The reopened curve at the Kα2 position of the 40 deg reflection, and the curve's value there without a doublet. */
async function atKa2(ds: Dataset): Promise<{ y: number; plain: number }> {
  await saveAndReopen(ds);
  await expect.poll(() => useApp.getState().fitOverlay).not.toBeNull();
  const o = useApp.getState().fitOverlay!;
  const c2 = ka2Center(40, ka2Of(CU)!);
  const i = time.findIndex((t) => Math.abs(t - c2) < 0.051);
  return { y: o.y[i] as number, plain: 2 + lor(time[i], 40, 0.3, 100) + lor(time[i], 60, 0.3, 80) };
}

describe("reopening a doublet fit", () => {
  it("draws the Kα2 copies again when the table recorded the doublet", async () => {
    const withKa = { ...BASE, peakTable: peakTableFromFit(FIT, { ...SRC, ka2: CU }, null) };
    const { y, plain } = await atKa2(withKa);
    expect(y - plain).toBeGreaterThan(0.4 * 100); // the Kα2 copy of the 40 deg peak: half its height, still on its flank
  });

  it("draws no Kα2 copies for a table without the key (a file saved before it, or a fit without a doublet)", async () => {
    const { y, plain } = await atKa2({ ...BASE, peakTable: peakTableFromFit(FIT, SRC, null) });
    expect(y).toBeCloseTo(plain, 6);
  });

  it("writes the key only when a doublet was used, and does not move the file version", async () => {
    const none = await saveAndReopen({ ...BASE, peakTable: peakTableFromFit(FIT, SRC, null) });
    const nullKa = await saveAndReopen({ ...BASE, peakTable: peakTableFromFit(FIT, { ...SRC, ka2: null }, null) });
    const used = await saveAndReopen({ ...BASE, peakTable: peakTableFromFit(FIT, { ...SRC, ka2: CU }, null) });
    expect(none).not.toContain("ka2");
    expect(nullKa).not.toContain("ka2");
    expect(used).toContain('"ka2_a"');
    expect(JSON.parse(used).version).toBe(JSON.parse(none).version); // safe-drop: not a gated field, no new rung
  });

  it("keeps the doublet through a second save of the reopened project", async () => {
    await saveAndReopen({ ...BASE, peakTable: peakTableFromFit(FIT, { ...SRC, ka2: CU }, null) });
    expect(useApp.getState().datasets[0]!.peakTable!.provenance.ka2).toEqual(CU);
  });
});
