// A map snapshot on a Figure Page must never read as current once its worksheet changed (audit 2.4, "staleness for
// map snapshots"). The real path: a map sent to a report records its worksheet's fingerprint (mapReportSend), the page
// takes that snapshot (mapSnapshotsIn), the page is saved and reopened, and the worksheet is then edited or deleted in
// the store: the slot says "out of date" and the selected slot's note says what to do. Nothing is repaired or hidden.

import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { blockStatus, mapSnapshotsIn, sanitizePageBlock } from "../../../lib/pageBlock";
import { createPageDocument } from "../../../lib/pageDocumentActions";
import { dataFingerprint } from "../../../lib/dataFingerprint";
import type { ReportFigureBlock } from "../../../lib/report";
import { parseWorkspace, serializeWorkspace } from "../../../lib/workspace";
import { useApp } from "../../../store/useApp";
import { sendMapToReport } from "../../Stage/mapReportSend";
import FigurePageView from "./FigurePageView";
import { SPECIMEN_DATA } from "./pageMixedContent.testkit";

vi.mock("../../../lib/api", () => ({
  exportFigurePage: vi.fn().mockResolvedValue(undefined),
  renderFigurePageBlob: vi.fn().mockResolvedValue(new Blob(["png"], { type: "image/png" })),
  fetchBookData: vi.fn(),
}));
vi.mock("../../../lib/api/mapFigure", () => ({ renderMapFigure: vi.fn().mockResolvedValue(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" })), exportMapFigure: vi.fn() }));
vi.mock("../../../store/paramDialog", () => ({ askParams: vi.fn().mockResolvedValue({ target: "__new__", newReportName: "RSM", caption: "", style: "default" }) }));
vi.mock("../../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title}>{children}</section>,
}));
vi.mock("./StatSlotProbes", () => ({ default: () => null }));

const data = { time: [0, 1, 2], values: [[-0.2, 4.8, 1], [0, 5, 10], [0.2, 5.2, 100]], labels: ["Qx", "Qz", "I"], units: ["", "", ""], metadata: { is2D: true } };
const payload = { xAxis: [-0.2, 0, 0.2], yAxis: [4.8, 5, 5.2], zGrid: [[1, 10, 100], [2, 20, 200], [3, 30, 300]], xLabel: "Qx", xUnit: "", yLabel: "Qz", yUnit: "", zLabel: "I", zUnit: "", zMin: 1, zMax: 300 };
const readArgs = () => ({
  canvas: null, payload, stem: "rsm", setStatus: vi.fn(),
  view: { cmap: "viridis", logZ: false, colorLimits: [1, 300], contour: { on: false, levelCount: 10, scale: "linear" }, source: { data, keys: [0, 1, 2] }, marks: { slices: [], annotations: [], space: null } },
}) as never;

const PLOT_VIEW = useApp.getState().plotWindows[0].view;

/** Send the map to a report, take its snapshot onto a page, save, serialize and reopen the workspace. */
async function pageWithMapSnapshot() {
  await sendMapToReport(useApp.getState, readArgs, { windowId: "map-1", datasetId: "d1" });
  const [snap] = mapSnapshotsIn(useApp.getState().reports);
  const base = parseWorkspace(serializeWorkspace({ datasets: [], reports: useApp.getState().reports })).reports; // the .dwk boundary
  return { snap, base };
}

beforeEach(() => {
  useApp.setState({
    datasets: [{ id: "d1", name: "rsm.xrdml", data }, { id: "d2", name: "other.dat", data: SPECIMEN_DATA }], activeId: "d1", reports: [], pages: [], history: [], future: [], layers: [],
    plotWindows: [{ id: "map-1", kind: "map", title: "RSM 004", datasetId: "d1", geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 1, winState: "normal", view: PLOT_VIEW, bg: "theme", linkGroup: null, pinned: false }],
  } as never);
});

describe("map snapshot staleness", () => {
  it("a map sent to a report records its worksheet's fingerprint, and the page block carries it through a .dwk reopen", async () => {
    const { snap, base } = await pageWithMapSnapshot();
    const rev = dataFingerprint(data);
    const reported = base[0].report.sections[0].blocks[0] as ReportFigureBlock;
    expect(reported.source?.settings.dataRev).toBe(rev);
    expect(snap.source).toMatchObject({ kind: "map", datasetId: "d1", dataRev: rev });
    expect(sanitizePageBlock(JSON.parse(JSON.stringify(snap)))?.source).toEqual(snap.source);
    // half a record never reads as a check
    expect(sanitizePageBlock({ ...snap, source: { ...snap.source, dataRev: undefined } })?.source).not.toHaveProperty("datasetId");
  });

  it("is current until the worksheet's numbers change, changed after, gone when deleted, unchecked with no record", async () => {
    const { snap } = await pageWithMapSnapshot();
    const live = (d: typeof data) => new Map([["d1", d]]);
    expect(blockStatus(snap, new Map(), live(data))).toBe("current");
    expect(blockStatus(snap, new Map(), live({ ...data, values: [[-0.2, 4.8, 1], [0, 5, 10], [0.2, 5.2, 101]] }))).toBe("changed");
    expect(blockStatus(snap, new Map(), new Map())).toBe("gone");
    const { datasetId: _d, dataRev: _r, ...old } = snap.source;
    expect(blockStatus({ ...snap, source: old }, new Map(), live(data))).toBe("unchecked");
  });

  it("the open Figure Page marks the slot and the note when the worksheet is edited, and says gone when it is deleted", async () => {
    const { snap } = await pageWithMapSnapshot();
    const slot = { figureId: null, label: null, title: null, block: snap as unknown as Record<string, unknown> };
    useApp.setState({ pageDocSeed: createPageDocument({ id: "page-1", name: "P", rows: 1, cols: 2, panels: [slot, { figureId: null, label: null, title: null }] }) } as never);
    render(<FigurePageView />);
    const cell = screen.getByText(/RSM 004/, { selector: "span" }).closest("[role], div") as HTMLElement;
    fireEvent.click(cell);
    expect(screen.queryByText(/out of date/i)).not.toBeInTheDocument(); // current: no warning

    act(() => {
      useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, values: [[-0.2, 4.8, 9], ...d.data.values.slice(1)] } } : d)) }));
    });
    expect(screen.getByText(/⚠ out of date/)).toBeInTheDocument();
    expect(screen.getByText(/worksheet changed since this snapshot/)).toHaveAttribute("role", "note");

    act(() => useApp.setState((s) => ({ datasets: s.datasets.filter((d) => d.id !== "d1") })));
    expect(screen.getByText(/worksheet is gone/)).toHaveAttribute("role", "note");
  });
});
