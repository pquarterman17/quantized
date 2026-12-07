// A statistics figure on a Figure Page slot is sent as the panel's `stat` (the Stat stage's own request), never drawn as an
// XY plot of its sheet; with no stage to ask it fails closed with a reason (never an empty or line-plot panel).

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFigureDocument } from "../../../lib/figureDocument";
import { defaultPlotView } from "../../../lib/plotview";
import { registerStatPanelExporter, statPanelSpec } from "../../../lib/statPanelExport";
import type { StatStageExporter } from "../../../lib/statStageBridge";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { statLibraryRefusal, statSlotKey } from "../../../lib/figurePageStatSlots";
import { useFigurePage } from "./useFigurePage";

vi.mock("../../../lib/api", () => ({
  exportFigurePage: vi.fn().mockResolvedValue(undefined),
  renderFigurePageBlob: vi.fn().mockResolvedValue(new Blob(["png"], { type: "image/png" })),
  fetchBookData: vi.fn(),
}));
vi.mock("../../../lib/clipboard", () => ({ clipboardImageSupported: vi.fn(() => true), clipboardSvgSupported: vi.fn(() => true) }));
vi.mock("../../../lib/officeClipboard", () => ({ copyOfficeGraphicFormats: vi.fn().mockResolvedValue([]) }));

const DATA: DataStruct = { time: [0, 1, 2], values: [[1, 9], [2, 8], [3, 7]], labels: ["A", "B"], units: ["u", "v"], metadata: {} };
const statFigure = () => createFigureDocument({ id: "fig-stat", name: "Boxes", datasetId: "d1", view: { ...defaultPlotView(), statMode: true, plotTitle: "My boxes" } });
const SPEC = { kind: "box", data: [[1, 2, 3]], labels: ["A"] };

beforeEach(() => {
  useApp.setState({
    datasets: [{ id: "d1", name: "scan.dat", data: DATA }],
    activeId: "d1", focusedWindowId: null, plotWindows: [], figureDocs: [], pageDocSeed: null, status: "",
    editableFigures: [statFigure(), createFigureDocument({ id: "fig-xy", name: "Lines", datasetId: "d1", view: defaultPlotView() })],
  });
});

describe("a statistics figure on a Figure Page", () => {
  it("is sent as a stat panel from its own stage's request, titled by its own figure", async () => {
    const exporter: StatStageExporter = async (_fmt, out) => { await out?.deliver?.({ route: "statplot", spec: SPEC as never }); return true; };
    const off = registerStatPanelExporter(statSlotKey(0, "fig-stat"), exporter);
    const { result } = renderHook(() => useFigurePage());
    act(() => { result.current.assign(0, { kind: "figure", id: "fig-stat", name: "Boxes" }); });
    const spec = await result.current.buildSpec();
    off();
    expect(spec?.panels[0].figure).toEqual({});
    expect(spec?.panels[0].stat).toMatchObject({ kind: "box", title: "My boxes" });
  });

  it("fails closed when the stage's request is a bar chart, naming the way out", async () => {
    const off = registerStatPanelExporter("k", async (_f, out) => { await out?.deliver?.({ route: "categorical", spec: {} as never }); return true; });
    const r = await statPanelSpec("k");
    off();
    expect(r).toMatchObject({ refusal: expect.stringContaining("bar chart") });
  });

  it("refuses with a reason when no stage is mounted for it", async () => {
    expect(await statPanelSpec("none")).toMatchObject({ refusal: expect.stringContaining("not on screen") });
  });

  it("a saved page exported from the Library refuses a statistics figure rather than drawing lines", () => {
    expect(statLibraryRefusal(statFigure())).toContain("open the page");
    expect(statLibraryRefusal(createFigureDocument({ id: "x", name: "x", datasetId: "d1", view: defaultPlotView() }))).toBeNull();
  });
});
