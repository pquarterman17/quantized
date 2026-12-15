// An imported page whose layer positions did not decode (the ordinal page) used to be refused by Export figure / Export page. It now
// exports at the screen's proportions through the same page route: equal rows, the shared-x seam, the dialog's one-line notice.
// The dialog is mocked; the command, the layout and the request are real.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportFigurePage } from "./api";
import { exportFigure } from "./api/figures";
import { spatialComposition } from "./composition";
import { runExportFigureCommand } from "./exportFigureCommand";
import { runExportSpatialPageCommand } from "./exportPageCommand";
import { fallbackBox, isOrdinalPage, ordinalPage, ORDINAL_NOTE, screenStageBox } from "./ordinalPageExport";
import type { SpatialPanel } from "./multipanel";
import { usePendingOps } from "../store/pendingOps";
import { useApp } from "../store/useApp";

vi.mock("./api", async (orig) => ({ ...(await orig<typeof import("./api")>()), exportFigurePage: vi.fn().mockResolvedValue(undefined) }));
vi.mock("./api/figures", async (orig) => ({ ...(await orig<typeof import("./api/figures")>()), exportFigure: vi.fn().mockResolvedValue(undefined) }));
const ask = vi.hoisted(() => vi.fn());
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: ask }));
vi.mock("../store/confirmDialog", () => ({ askConfirm: vi.fn() }));

/** Three ordinal layers (one column, no frame, no page rect); rows 0 and 1 share their x range, row 2 differs. */
function panelsOf(over: Partial<SpatialPanel> = {}): SpatialPanel[] {
  const xl: [number, number][] = [[0, 3], [0, 3], [0, 9]];
  return xl.map((x, i): SpatialPanel => ({
    datasetId: "d1", xKey: null, yKeys: [i], xLim: x, yLim: [0, 5], xLog: false, yLog: false, row: i, col: 0,
    ...(i === 2 ? over : {}),
  }));
}

function seed(over: Partial<SpatialPanel> = {}): void {
  useApp.setState({
    datasets: [{ id: "d1", name: "book", data: { time: [0, 1, 2], values: [[1, 2, 3], [2, 3, 4], [3, 4, 5]], labels: ["a", "b", "c"], units: ["", "", ""], metadata: {} } }],
    activeId: "d1", composition: spatialComposition(panelsOf(over)), pageSetup: null, stackMode: true, status: "",
  });
}

const sizes = (w: unknown, h: unknown) => (_t: string, fields: { key: string; default?: unknown }[]) =>
  Object.fromEntries(fields.map((f) => [f.key, f.key === "width" ? w : f.key === "height" ? h : f.default]));

beforeEach(() => {
  vi.clearAllMocks();
  usePendingOps.setState({ ops: [] });
  ask.mockImplementation(async (...a: [string, { key: string; default?: unknown }[]]) => sizes("", "")(...a));
  seed();
});

describe("an ordinal page exports at the screen's proportions", () => {
  it("is recognised: no frame, no page position", () => {
    expect(isOrdinalPage(panelsOf())).toBe(true);
    expect(isOrdinalPage([{ ...panelsOf()[0], pageRect: { left: 0, top: 0, width: 1, height: 1 } }])).toBe(false);
  });

  it("Export figure sends N equal rows through the page route, with the shared seam and no refusal", async () => {
    await runExportFigureCommand(useApp.getState, undefined, "pdf");
    expect(exportFigure).not.toHaveBeenCalled();
    expect(exportFigurePage).toHaveBeenCalledTimes(1);
    const spec = vi.mocked(exportFigurePage).mock.calls[0][0];
    expect(spec.fmt).toBe("pdf");
    expect(spec.rows).toBe(3);
    expect(spec.cols).toBe(1);
    const r = spec.panels.map((p) => p.page_rect!);
    expect(r).toHaveLength(3);
    expect(r.every((x) => x[0] === r[0][0] && x[2] === r[0][2])).toBe(true); // one column
    expect(spec.panels.map((p) => p.hide_x)).toEqual([true, undefined, undefined]); // rows 0 and 1 share x: row 0 prints none
    expect(spec.panels[0].page_rect![1] + spec.panels[0].page_rect![3]).toBeCloseTo(spec.panels[1].page_rect![1], 9); // flush seam
    expect(useApp.getState().status).not.toContain("refused");
  });

  it("the dialog carries the one-line notice that the layout was not stored in the file", async () => {
    await runExportFigureCommand(useApp.getState, undefined, "pdf");
    const fields = ask.mock.calls[0][1] as { key: string; hint?: string }[];
    expect(fields.find((f) => f.key === "width")?.hint).toContain(ORDINAL_NOTE);
  });

  it("Export page has no true page to draw: it refuses and points to Export figure", async () => {
    await runExportSpatialPageCommand(useApp.getState);
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(useApp.getState().status).toContain("use Export figure");
  });

  it("a size typed in the dialog is honoured; one side alone follows the screen's aspect", async () => {
    const box = { w: 800, h: 600 };
    const p = panelsOf();
    const both = ordinalPage(p, box, 5, 8)!;
    expect([both.pageSetup.width, both.pageSetup.height]).toEqual([5, 8]);
    const wide = ordinalPage(p, box, 8, null)!;
    expect(wide.pageSetup.height).toBeCloseTo(6, 9); // 800:600
    expect(wide.aspect).toBeCloseTo(4 / 3, 9);
  });

  it("with no window the aspect is the documented default: 1.6 : 1 per row, gaps as the stage", () => {
    const b = fallbackBox(panelsOf());
    expect(b.w).toBe(640);
    expect(b.h).toBe(3 * 400 + 8); // one seam of 8 px (rows 0-1 are flush)
  });

  it("a seam the stage does not fuse keeps a gap: one column sharing x is not enough (its y numbers met the panel below's)", () => {
    const mk = (row: number, col: number, xl: [number, number]): SpatialPanel => ({
      datasetId: "d1", xKey: null, yKeys: [0], xLim: xl, yLim: [0, 5], xLog: false, yLog: false, row, col,
    });
    const grid = [mk(0, 0, [0, 3]), mk(1, 0, [0, 3]), mk(0, 1, [0, 3]), mk(1, 1, [0, 9])];
    const out = ordinalPage(grid, { w: 800, h: 600 }, 8, 6)!;
    const r = out.panels.map((p) => p.pageRect!);
    expect(r[1].top).toBeGreaterThan(r[0].top + r[0].height + 0.02); // visible gap, not flush
    expect(r[0].height).toBeCloseTo(r[2].height, 9); // both columns' top panels are the same height
    expect(r[0].top).toBeCloseTo(r[2].top, 9);
  });

  it("Export page on a plot that is not a panel page refuses and points to Export figure too", async () => {
    useApp.setState({ composition: null, status: "" });
    await runExportSpatialPageCommand(useApp.getState);
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(useApp.getState().status).toContain("use Export figure");
  });

  it("negative control: a layer that plots nothing is still refused, as before", async () => {
    seed({ yKeys: [], emptyNote: "Left out of this page: Book1 column J" });
    await runExportFigureCommand(useApp.getState, undefined, "pdf");
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(useApp.getState().status).toContain("Left out of this page");
  });

  it("the screen's box is the host of the page's panel divs; a host with another panel count is not it", () => {
    const host = document.createElement("div");
    Object.defineProperty(host, "clientWidth", { value: 900 });
    Object.defineProperty(host, "clientHeight", { value: 700 });
    for (let i = 0; i < 3; i++) {
      const d = document.createElement("div");
      d.className = "qzk-spatial-panel";
      host.appendChild(d);
    }
    document.body.appendChild(host);
    try {
      expect(screenStageBox(document, 3)).toEqual({ w: 900, h: 700 });
      expect(screenStageBox(document, 2)).toBeNull();
      const twin = host.cloneNode(true) as HTMLElement; // a second window with as many panels: ambiguous, fail closed
      Object.defineProperty(twin, "clientWidth", { value: 400 });
      Object.defineProperty(twin, "clientHeight", { value: 900 });
      document.body.appendChild(twin);
      expect(screenStageBox(document, 3)).toBeNull();
      twin.remove();
    } finally {
      host.remove();
    }
  });

  it("measured proportions reach the request: the figure is as wide as high as the screen", async () => {
    const host = document.createElement("div");
    Object.defineProperty(host, "clientWidth", { value: 800 });
    Object.defineProperty(host, "clientHeight", { value: 1000 });
    for (let i = 0; i < 3; i++) {
      const d = document.createElement("div");
      d.className = "qzk-spatial-panel";
      host.appendChild(d);
    }
    document.body.appendChild(host);
    try {
      ask.mockImplementation(async (...a: [string, { key: string; default?: unknown }[]]) => sizes(6, "")(...a));
      await runExportFigureCommand(useApp.getState, undefined, "pdf");
      const spec = vi.mocked(exportFigurePage).mock.calls[0][0];
      expect(spec.width_in! / spec.height_in!).toBeCloseTo(0.8, 6);
    } finally {
      host.remove();
    }
  });
});
