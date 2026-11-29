// Peak analyzer recipes carry the subset range (decision 6), through the window's own controls: Save as recipe records the
// window, picking the recipe puts it back and the finder then reads exactly those points, and a recipe whose range no
// longer fits is refused with the reason (never applied on the whole data in its place).

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { DEFAULT_RECIPE, loadRecipes, saveRecipe } from "../../../lib/peakwizard";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useToasts } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import PeakWizardPanel from "./PeakWizardPanel";

const { findMock } = vi.hoisted(() => ({ findMock: vi.fn() }));
vi.mock("../../../lib/api/peaks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/peaks")>()),
  findPeaks: findMock,
}));

const N = 60;
const T = Array.from({ length: N }, (_, i) => i / 10);
const Y = Array.from({ length: N }, (_, i) => 0.2 + Math.exp(-((i - 20) ** 2) / 8));
const ds: Dataset = { id: "d1", name: "scan", data: { time: T, values: Y.map((v) => [v]), labels: ["I"], units: ["cts"], metadata: {} } };
const found = () => findMock.mock.calls.at(-1)![0] as { x: number[] };
const header = () => screen.getByTestId("peakwizard-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const chip = (name: string) => fireEvent.click(screen.getByText(name, { selector: ".qzk-wizard-step" }));
const toastText = () => useToasts.getState().toasts.map((t) => t.msg).join(" | ");
const pickRecipe = (name: string) => {
  const select = screen.getAllByRole("combobox").find((el) => within(el).queryByRole("option", { name }));
  fireEvent.change(select!, { target: { value: name } });
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useToasts.setState({ toasts: [] });
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  findMock.mockResolvedValue({ peaks: [{ center: 2, height: 1, bg: 0.2, fwhm: 0.5, prominence: 1, localSNR: 20, area: null }], background: [] });
  useApp.setState({
    datasets: [ds], activeId: "d1", peakWizardOpen: true, xKey: null, yKeys: [0], seriesOrder: null, xLim: null, plotTool: "pointer",
    regionPicked: null, qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, peakOverlay: null, baselineOverlay: null,
    fitOverlay: null, history: [], future: [],
  });
});

async function shown() {
  render(<PeakWizardPanel />);
  await screen.findByTestId("peakwizard-range");
}
function save(name: string) {
  chip("Report");
  fireEvent.change(screen.getByPlaceholderText("recipe name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

describe("Save as recipe and picking it again", () => {
  it("records the window; picking the recipe in a fresh open restores it and the finder reads exactly those points", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "1");
    type("X to", "5");
    save("ranged");
    expect(loadRecipes().find((r) => r.name === "ranged")?.subset).toEqual({ x: [1, 5] });
    cleanup(); // the window closes; a fresh open starts on the whole data
    await shown();
    expect(header()).toHaveTextContent("Peak range: all data");
    pickRecipe("ranged");
    await waitFor(() => expect(header()).toHaveTextContent("Peak range: X 1 – 5"));
    chip("Find peaks");
    await waitFor(() => expect(findMock.mock.calls.length).toBeGreaterThan(0));
    expect(found().x).toEqual(T.filter((x) => x >= 1 && x <= 5));
  });

  it("a recipe saved on the whole data carries none, and applying it leaves the window's range alone", async () => {
    await shown();
    save("whole");
    expect("subset" in loadRecipes()[0]!).toBe(false);
    chip("Range & baseline");
    fireEvent.click(header());
    type("X from", "2");
    type("X to", "4");
    pickRecipe("whole");
    await waitFor(() => expect(header()).toHaveTextContent("Peak range: X 2 – 4"));
  });

  it("refuses to save a window that reads picked rows (a recipe cannot carry them)", async () => {
    await shown();
    useAnalysisSelection.getState().updateItem("d1", { rowIds: [1, 2, 3, 4, 5, 6] }, "peakwizard");
    save("picked");
    expect(loadRecipes()).toEqual([]);
    expect(toastText()).toMatch(/recipe not saved.*selected rows/);
  });
});

describe("a recipe whose range no longer fits", () => {
  it("is refused with the reason and not applied at all", async () => {
    saveRecipe({ ...DEFAULT_RECIPE, name: "stale", subset: { x: [100, 200] }, model: { ...DEFAULT_RECIPE.model, shape: "Lorentzian" } });
    await shown();
    pickRecipe("stale");
    await waitFor(() => expect(toastText()).toMatch(/recipe "stale" not applied — The saved peak range cannot be replayed: The peak range holds 0 points/));
    expect(header()).toHaveTextContent("Peak range: all data");
  });
});
