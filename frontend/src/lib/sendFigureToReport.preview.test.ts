// A plain "Send figure to report…" block keeps a PREVIEW picture (rendered once through the export route, as a result chart
// does) or the reason it has none, on both send paths; the export still draws the spec. A linked block that refreshes never
// keeps the picture of its old spec. Driven through the real dialog store; every wait is on dialog state.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFigureDocument } from "./figureDocument";
import { defaultPlotView } from "./plotview";
import type { ReportEntry, ReportFigureBlock } from "./report";
import { refreshFigureBlock, figureKey } from "./reportLinkFigure";
import { runSendEditableFigureToReport, runSendFigureToReportCommand } from "./sendFigureToReport";
import { useParamDialog } from "../store/paramDialog";
import { usePendingOps } from "../store/pendingOps";
import { useApp } from "../store/useApp";

const { render } = vi.hoisted(() => ({ render: vi.fn() }));
vi.mock("./api/figures", () => ({ exportFigure: vi.fn(), renderFigureBlob: render }));

const DS = { id: "d1", name: "scan.dat", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["M"], units: ["emu"], metadata: {} } };
const png = (b64: string) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" });

function seed() {
  useApp.setState({
    datasets: [DS], activeId: "d1", xKey: null, yKeys: [0], hiddenChannels: [], plotWindows: [], focusedWindowId: null,
    reports: [], openReportId: null, history: [], future: [], status: "",
    editableFigures: [createFigureDocument({ id: "fig1", name: "Loop", datasetId: "d1", view: { ...defaultPlotView(), yKeys: [0] } })],
  } as never);
}
async function answerSend() {
  await vi.waitFor(() => expect(useParamDialog.getState().title).toBe("Send figure to report"));
  const { resolve, fields, close } = useParamDialog.getState();
  close();
  resolve!(Object.fromEntries(fields.map((f) => [f.key, f.default])));
}
const sent = (): ReportFigureBlock => useApp.getState().reports[0].report.sections.flatMap((s) => s.blocks).find((b): b is ReportFigureBlock => b.type === "figure")!;

const PATHS = [
  ["the focused plot", () => runSendFigureToReportCommand(useApp.getState)],
  ["a saved Library figure", () => runSendEditableFigureToReport(useApp.getState, "fig1")],
] as const;

beforeEach(() => {
  render.mockReset();
  usePendingOps.setState({ ops: [] });
  useParamDialog.getState().close();
  seed();
});

describe.each(PATHS)("Send to report from %s", (_n, send) => {
  it("keeps the rendered picture, rendered as a 150-DPI PNG of the very spec the block carries", async () => {
    render.mockResolvedValue(png("iVBORw0K"));
    const run = send();
    await answerSend();
    expect(await run).not.toBe(false);
    const block = sent();
    expect(block.image).toEqual({ mime: "image/png", data: "iVBORw0K" });
    expect(block.previewNote).toBeUndefined();
    const body = render.mock.calls[0][0] as Record<string, unknown>;
    expect(body).toMatchObject({ fmt: "png", dpi: 150, dataset: block.spec!.dataset });
    expect(block.spec!.fmt).not.toBe("png"); // the export still draws the vector spec
  });

  it("still adds the block when the render fails, and says why", async () => {
    render.mockRejectedValue(new Error("matplotlib is unavailable"));
    const run = send();
    await answerSend();
    await run;
    expect(sent().image).toBeUndefined();
    expect(sent().previewNote).toBe("matplotlib is unavailable");
    expect(sent().spec).toBeTruthy();
  });
});

describe("a linked block that refreshes", () => {
  const OLD = { mime: "image/png", data: "T0xE" };
  function link(failRender: boolean) {
    const doc = useApp.getState().editableFigures[0];
    const pulled = figureKey({ ...doc, name: "stale" }, useApp.getState().datasets)!; // not the current key: the block is behind
    const block: ReportFigureBlock = { type: "figure", name: "Loop", image: OLD, spec: { fmt: "svg" }, link: { kind: "figure", id: "fig1", pulled, name: "Loop" } };
    const entry: ReportEntry = { id: "r", name: "R", datasetId: null, report: { title: "R", sections: [{ title: "F", blocks: [block] }] } };
    useApp.setState({ reports: [entry] } as never);
    render.mockImplementation(() => (failRender ? Promise.reject(new Error("render down")) : Promise.resolve(png("TkVX"))));
    return block;
  }

  it("gets a new picture of its new spec", async () => {
    const r = await refreshFigureBlock(useApp.getState, link(false));
    expect("block" in r && (r.block as ReportFigureBlock).image).toEqual({ mime: "image/png", data: "TkVX" });
  });

  it("never keeps the old picture when the new render fails: the reason replaces it", async () => {
    const r = await refreshFigureBlock(useApp.getState, link(true));
    if (!("block" in r)) throw new Error("expected a refreshed block");
    const b = r.block as ReportFigureBlock;
    expect(b.image).toBeUndefined();
    expect(b.previewNote).toBe("render down");
  });
});
