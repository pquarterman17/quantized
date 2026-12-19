// Quick Fit is a live preview: moving or previewing a region creates no result, takes no undo step and changes nothing the
// store tracks. Its curve still reopens named and smooth, because the record is written into a SAVED file with the curve
// (and only then) and taken out of the result catalog again on open (lib/unlistedFitRecords.ts).

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { fitBands } from "../lib/api/fitStats";
import { serializeWorkspace } from "../lib/workspaceSerialize";
import { parseWorkspace } from "../lib/workspace";
import { heldFitRecords } from "../lib/unlistedFitRecords";
import type { Dataset } from "../lib/types";
import { lineFitRecordInput } from "../lib/fitCurveRecordInputs";
import { publishFitCurveRecord, restoreRecordedCurve } from "./fitCurveRecordStore";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/api")>()), fitModel: vi.fn() }));
vi.mock("../lib/api/fitStats", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/api/fitStats")>()), fitBands: vi.fn() }));

import { fitModel } from "../lib/api";

const xs = [0, 1, 2, 3, 4, 5];
const ds: Dataset = { id: "a", name: "a", data: { time: xs, values: xs.map((x) => [2 * x]), labels: ["I"], units: [""], metadata: {} } };

beforeAll(async () => { await useApp.getState().runQuickFit(); }); // warm the lazy compute chunk

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fitModel).mockResolvedValue({ params: [2, 0], paramNames: ["m", "b"], R2: 1, yFit: [2, 4, 6] });
  vi.mocked(fitBands).mockImplementation(async (req) => ({ yFit: (req.x as number[]).map((x) => 2 * x) }) as never);
  useApp.setState({
    datasets: [ds], activeId: "a", yKeys: null, xKey: null, hiddenChannels: [], seriesOrder: null, macroRecording: false, macroSteps: [],
    qfitRoi: null, qfitModel: "Linear", qfitBusy: false, qfitResult: null, qfitError: null, fitOverlay: null,
    analysisResults: [], history: [], future: [], plotWindows: [], focusedWindowId: null,
  });
});

describe("Quick Fit preview and its record", () => {
  it("a preview creates no result, no undo step and no change to the tracked state", async () => {
    const before = useApp.getState();
    useApp.getState().setQfitRoi([1, 3]);
    await useApp.getState().runQuickFit();
    useApp.getState().setQfitRoi([1, 4]);
    await useApp.getState().runQuickFit();
    const s = useApp.getState();
    expect(s.fitOverlay).not.toBeNull();
    expect(s.analysisResults).toBe(before.analysisResults); // same array: nothing written
    expect(s.history).toHaveLength(0);
    expect(heldFitRecords().length).toBeGreaterThan(0); // held for a save, not listed
  });

  it("the record goes into a saved file with its curve, is not in the open catalog, and names the curve on reopen", async () => {
    const win = useApp.getState().createWindow("a"); // the figure the curve is drawn on, focused before the fit
    useApp.getState().focusWindow(win);
    useApp.getState().setQfitRoi([1, 3]);
    await useApp.getState().runQuickFit();
    const overlay = useApp.getState().fitOverlay!;
    useApp.setState((st) => ({ plotWindows: st.plotWindows.map((w) => ({ ...w, datasetId: "a" })) })); // a plot window bound to the worksheet
    const s = useApp.getState();
    // The real save path: `windowsForSave` folds the focused window's live fit curve into its document.
    const text = serializeWorkspace({ ...s, plotWindows: s.windowsForSave() });
    const saved = JSON.parse(text) as { analysisResults: { producer: { id: string } }[] };
    expect(saved.analysisResults.map((r) => r.producer.id)).toContain("quick-fit-curve");
    expect(s.analysisResults).toHaveLength(0); // the store never held it

    // Opening is parse (possibly in a worker) then `loadWorkspace` on the main thread, which takes the record out of the catalog.
    const opened = parseWorkspace(text, { width: 1280, height: 800 });
    expect((opened.analysisResults ?? []).map((r) => r.producer.id)).toContain("quick-fit-curve");
    useApp.getState().loadWorkspace(opened);
    expect(useApp.getState().analysisResults.map((r) => r.producer.id)).not.toContain("quick-fit-curve");
    expect(heldFitRecords().map((r) => r.producer.id)).toContain("quick-fit-curve");
    const named = await restoreRecordedCurve(overlay, ds);
    expect(named?.name).toBe("fit: Quick Fit Linear");
    expect(named?.dense?.x.length).toBeGreaterThan(overlay.y.length);
  });

  it("a save that does not show the curve carries no record", async () => {
    useApp.getState().setQfitRoi([1, 3]);
    await useApp.getState().runQuickFit();
    const text = serializeWorkspace({ ...useApp.getState() } as never);
    expect((JSON.parse(text) as { analysisResults: unknown[] }).analysisResults).toHaveLength(0);
  });

  it("a listed record of another fit on the same curve neither hides nor is replaced by the Quick Fit record", async () => {
    const win = useApp.getState().createWindow("a");
    useApp.getState().focusWindow(win);
    // A fit the user ran earlier on this very curve (its record is listed, with other rows).
    publishFitCurveRecord(lineFitRecordInput(ds, { datasetId: "a", binding: { yKey: 0, xKey: null }, y: xs.map((x) => 2 * x + 5) }, "York", { slope: 2, intercept: 5, slopeErr: null, interceptErr: null })!);
    useApp.getState().setQfitRoi([1, 3]);
    await useApp.getState().runQuickFit();
    const overlay = useApp.getState().fitOverlay!;
    const s = useApp.getState();
    const text = serializeWorkspace({ ...s, plotWindows: s.windowsForSave() });
    const ids = (JSON.parse(text) as { analysisResults: { producer: { id: string } }[] }).analysisResults.map((r) => r.producer.id).sort();
    expect(ids).toEqual(["fit-curve", "quick-fit-curve"]);
    expect((await restoreRecordedCurve(overlay, ds))?.name).toBe("fit: Quick Fit Linear");
    expect(s.analysisResults).toHaveLength(1); // only the York record is a listed result
  });
});
