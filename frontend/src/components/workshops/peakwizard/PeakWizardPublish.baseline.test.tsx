// Publishing a fit that ran on a baseline-subtracted trace must leave the fit
// on screen. The dataset write that publishing makes swaps the dataset record;
// usePeakBaseline used to re-run its estimate on that new identity, and the
// transient "no baseline yet" trace changed the model fit's input key, which
// cleared the very result that had just been published (found by hand in the
// real app with an ALS baseline; the no-baseline tests could not see it).

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { modelFitResponse } from "./modelFit.testkit";
import PeakWizardPanel from "./PeakWizardPanel";

const { findMock, alsMock } = vi.hoisted(() => ({ findMock: vi.fn(), alsMock: vi.fn() }));
vi.mock("../../../lib/api/peaks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/peaks")>()),
  findPeaks: findMock,
}));
vi.mock("../../../lib/api/baseline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/baseline")>()),
  baselineALS: alsMock,
}));

const N = 60;
const ds: Dataset = {
  id: "d1",
  name: "xrd scan",
  data: {
    time: Array.from({ length: N }, (_, i) => i / 10),
    values: Array.from({ length: N }, (_, i) => [
      0.2 + Math.exp(-((i - 20) ** 2) / 8) + 0.6 * Math.exp(-((i - 40) ** 2) / 8),
    ]),
    labels: ["I"],
    units: ["cts"],
    metadata: {},
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  findMock.mockResolvedValue({
    peaks: [
      { center: 2, height: 1, bg: 0.2, fwhm: 0.5, prominence: 1, localSNR: 20, area: null },
      { center: 4, height: 0.6, bg: 0.2, fwhm: 0.5, prominence: 0.6, localSNR: 12, area: null },
    ],
    background: [],
  });
  alsMock.mockResolvedValue({ baseline: Array.from({ length: N }, () => 0.1) });
  useApp.setState({
    datasets: [ds], activeId: "d1", peakWizardOpen: true, xKey: null, yKeys: [0], seriesOrder: null,
    peakOverlay: null, baselineOverlay: null, fitOverlay: null, history: [], future: [],
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("Peak analyzer — publish with a baseline", () => {
  it("keeps the fit result and the published note, and estimates the baseline once", async () => {
    render(<PeakWizardPanel />);
    const selects = screen.getAllByRole("combobox");
    fireEvent.change(selects[selects.length - 1], { target: { value: "als" } });
    await waitFor(() => expect(useApp.getState().baselineOverlay?.datasetId).toBe("d1"));
    fireEvent.click(screen.getByText("Find peaks", { selector: ".qzk-wizard-step" }));
    await waitFor(() => expect(screen.getAllByRole("checkbox", { name: /include peak/ })).toHaveLength(2));
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response(JSON.stringify(modelFitResponse()), { status: 200, headers: { "Content-Type": "application/json" } })));
    fireEvent.click(screen.getByText("Fit & review", { selector: ".qzk-wizard-step" }));
    await screen.findByLabelText("fit metrics");
    const runs = alsMock.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Publish to peak table" }));
    await screen.findByText(/published 2 peaks with their errors/);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByLabelText("fit metrics")).toBeInTheDocument();
    expect(screen.getByText(/published 2 peaks with their errors/)).toBeInTheDocument();
    expect(useApp.getState().fitOverlay).not.toBeNull();
    expect(alsMock.mock.calls.length).toBe(runs);
  });
});
