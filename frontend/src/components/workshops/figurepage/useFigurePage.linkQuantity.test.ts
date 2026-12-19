// Page-wide Link X / Link Y through the real Figure Page hook: panels showing different quantities are not joined
// (a Q panel and a temperature panel would collapse to vertical lines), the request says which are, and a page whose
// panels agree is sent exactly as before.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useFigurePage } from "./useFigurePage";

vi.mock("../../../lib/api", () => ({
  exportFigurePage: vi.fn().mockResolvedValue(undefined),
  renderFigurePageBlob: vi.fn().mockResolvedValue(new Blob(["png"], { type: "image/png" })),
  fetchBookData: vi.fn(),
}));
vi.mock("../../../lib/clipboard", () => ({ clipboardImageSupported: vi.fn(() => true), clipboardSvgSupported: vi.fn(() => true) }));
vi.mock("../../../lib/officeClipboard", () => ({ copyOfficeGraphicFormats: vi.fn().mockResolvedValue([]) }));
vi.mock("../../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const app = () => useApp.getState();
const dataset = (id: string, xName: string, xUnit: string): Dataset => ({
  id, name: `${id}.dat`,
  data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["R"], units: ["cps"], metadata: { x_column_name: xName, x_column_unit: xUnit } },
});

function pageOf(ids: string[]) {
  const figs: string[] = [];
  ids.forEach((dsId, i) => {
    const win = app().createWindow(dsId, undefined, `Fig ${i + 1}`);
    app().focusWindow(win);
    app().setYKeys([0]);
    figs.push(app().saveFigure(win)!);
  });
  const hook = renderHook(() => useFigurePage());
  act(() => hook.result.current.setGrid(1, ids.length));
  ids.forEach((_, i) => act(() => hook.result.current.assign(i, hook.result.current.figureSources[i])));
  return hook;
}

beforeEach(() => {
  useApp.setState({
    datasets: [dataset("q1", "Qz", "1/Ang"), dataset("t1", "Temperature", "K"), dataset("q2", "Q", "Å⁻¹")],
    activeId: "q1", selectedIds: [], librarySelection: null, plotWindows: [], focusedWindowId: null, editableFigures: [],
    figureDocs: [], pages: [], pageDocSeed: null, figurePageOpen: false, techniqueViewMemory: {}, history: [], future: [], status: "",
  });
});

describe("page-wide Link X / Link Y by quantity", () => {
  it("joins the two Q panels, leaves the temperature panel out, and says so", async () => {
    const h = pageOf(["q1", "t1", "q2"]);
    act(() => h.result.current.setLayout({ linkX: true }));
    const spec = await h.result.current.buildSpec();
    expect(spec?.link_x).toBe(false);
    expect(spec?.panels.map((p) => p.link_x)).toEqual(["A", undefined, "A"]);
    await vi.waitFor(() => expect(h.result.current.linkNote).toMatch(/Link X left out panel 2 \(Temperature \(K\)\)/));
  });

  it("sends a page whose panels agree with the page-wide flag, as it always did", async () => {
    const h = pageOf(["q1", "q2"]);
    act(() => h.result.current.setLayout({ linkX: true }));
    const spec = await h.result.current.buildSpec();
    expect(spec?.link_x).toBe(true);
    expect(spec?.panels.map((p) => p.link_x)).toEqual([undefined, undefined]);
    expect(h.result.current.linkNote).toBeNull();
  });
});
