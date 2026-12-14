// A result chart on a Figure Page (#1683): it is listed beside the map snapshots, placed in a slot, goes into the export
// request as a figure panel (its spec, so the page stays vector), survives save and reopen with non-finite cells decoded,
// gates the file at v12 like every block, and reads out of date once its saved result moved. Real store + panel path.

import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import type { AnalysisResult } from "../../../lib/analysisResult";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { PageSlot } from "../../../lib/figurepageActions";
import { blockStatus, resultChartsIn, sanitizePageBlock } from "../../../lib/pageBlock";
import { createPageDocument } from "../../../lib/pageDocumentActions";
import type { ReportEntry } from "../../../lib/report";
import { resultRevision } from "../../../lib/resultSnapshotStatus";
import { parseWorkspace } from "../../../lib/workspace";
import { featuresV034WouldDrop } from "../../../lib/workspaceForwardCompat";
import { serializeWorkspace } from "../../../lib/workspaceSerialize";
import { slotBlockStatus } from "../../../store/pageTableLayers";
import { useApp } from "../../../store/useApp";
import { PageBlockSources } from "./PageBlockSources";
import { buildPageSpecFromDocument } from "./panelResolve";
import { usePageBlocks } from "./usePageBlocks";
import type { PageSessionApi } from "./usePageSession";

const DS = { id: "s", name: "scan", data: { time: [0, 1], values: [[1], [2]], labels: ["Y"], units: [""], metadata: {} } };
const RESULT: AnalysisResult = {
  version: 1, id: "res", name: "Response by treatment", producer: { id: "fit-y-by-x", label: "Fit Y by X", version: 1 },
  sources: [{ datasetId: "s", role: "input" }], outputs: [], tables: [{ title: "T", columns: ["a"], rows: [["x"]] }],
  warnings: [], createdAt: "2026-12-12T00:00:00Z", sourceFingerprint: analysisDataFingerprint(DS),
};
const SPEC = { fmt: "svg", dpi: 300, dataset: { time: [0, 1], values: [[1, 10], [2, Number.NaN]], labels: ["g", "m"], units: ["", ""], metadata: {} }, x_cat: { values: [0, 1], labels: ["A", "B"] } };
const ENTRY: ReportEntry = {
  id: "rep", name: "R", datasetId: null,
  report: { title: "R", sections: [{ title: "F", blocks: [{
    type: "figure", name: "chart", spec: SPEC, image: { mime: "image/png", data: "iVBORw==" },
    source: { kind: "analysis-result", id: "res", name: "Response by treatment", mode: "snapshot", revision: "0", at: "2026-12-12T00:00:00Z", settings: { resultRev: resultRevision(RESULT) } },
  }] }] },
};
const empty = (): PageSlot => ({ source: null, label: null, title: null });

beforeEach(() => {
  useApp.setState({ datasets: [DS], analysisResults: [RESULT], reports: [ENTRY], plotWindows: [], layers: [], editableFigures: [], pages: [], history: [], future: [] } as never);
});

describe("a result chart as a page block", () => {
  it("is listed under Snapshot blocks and placed in a slot by clicking it", async () => {
    const { result } = renderHook(() => {
      const [slots, setSlots] = useState([empty(), empty()]);
      const [selected, setSelected] = useState<number | null>(null);
      // the session's `edit` over plain state (as usePageBlocks.test.ts does)
      const edit: PageSessionApi["edit"] = (_label, _key, change) => setSlots((prev) => change({} as never, prev).slots ?? prev);
      return { slots, blocks: usePageBlocks(slots, edit, 1, 2, selected, setSelected, () => undefined) };
    });
    render(<PageBlockSources onAdd={(b) => act(() => result.current.blocks.addBlock(b))} />);
    await userEvent.click(screen.getByRole("button", { name: /Response by treatment/ }));
    expect(result.current.slots[0].source).toMatchObject({ kind: "block", name: "Response by treatment" });
    expect(sanitizePageBlock(result.current.slots[0].block)).toMatchObject({ kind: "figure", png: "iVBORw==" });
  });

  it("exports through its spec as a figure panel: vector, no picture, no block body", async () => {
    const [chart] = resultChartsIn(useApp.getState().reports);
    const page = createPageDocument({ id: "p", name: "P", rows: 1, cols: 1, panels: [{ figureId: null, label: null, title: null, block: chart as unknown as Record<string, unknown> }], output: { format: "pdf", stylePreset: "default", dpi: 300, labelFormat: "(a)", labelPos: "nw" } });
    const spec = await buildPageSpecFromDocument(page, []);
    expect(spec!.panels).toHaveLength(1);
    expect(spec!.panels[0].figure).toMatchObject({ fmt: "svg", x_cat: { labels: ["A", "B"] } });
    expect(spec!.panels[0].block).toBeUndefined();
    // a vector panel has no caption slot of its own: the page's snapshot caption rides beside it for the backend to hang under the X title
    expect(spec!.panels[0].caption).toMatch(/^Snapshot of Response by treatment\n\d{4}-\d\d-\d\d \d\d:\d\d . rev 0$/);
    expect(JSON.stringify(spec)).not.toContain("iVBORw"); // the preview never rides the export
  });

  it("survives save and reopen with its NaN cell decoded, and is v12 under the block gate", () => {
    const [chart] = resultChartsIn(useApp.getState().reports);
    const page = createPageDocument({ id: "p", name: "P", rows: 1, cols: 1, panels: [{ figureId: null, label: null, title: null, block: chart as unknown as Record<string, unknown> }], output: { format: "pdf", stylePreset: "default", dpi: 300, labelFormat: "(a)", labelPos: "nw" } });
    const text = serializeWorkspace({ datasets: [], pages: [page] });
    expect(featuresV034WouldDrop(JSON.parse(text))).toEqual(["PageDocument.panels.block"]);
    expect(JSON.parse(text).version).toBe(12);
    const back = sanitizePageBlock(parseWorkspace(text, { width: 1600, height: 900 }).pages[0].panels[0].block);
    expect(back).toMatchObject({ kind: "figure", source: { kind: "analysis-result", resultRev: resultRevision(RESULT) } });
    const values = ((back as unknown as { spec: { dataset: { values: number[][] } } }).spec.dataset.values);
    expect(Number.isNaN(values[1][1])).toBe(true);
  });

  it("rejects a figure block with no spec, or whose source is not a result", () => {
    const [chart] = resultChartsIn(useApp.getState().reports);
    expect(sanitizePageBlock({ ...chart, spec: undefined })).toBeNull();
    expect(sanitizePageBlock({ ...chart, source: { ...chart.source, kind: "map" } })).toBeNull();
  });

  it("reads current, then changed (result rerun) and gone (deleted); no record is unchecked", () => {
    const [chart] = resultChartsIn(useApp.getState().reports);
    const slot: PageSlot = { source: { kind: "block", id: chart.id, name: chart.name }, label: null, title: null, block: chart as unknown as Record<string, unknown> };
    expect(slotBlockStatus(slot)).toBe("current");
    useApp.setState({ analysisResults: [{ ...RESULT, tables: [{ title: "T", columns: ["a"], rows: [["z"]] }] }] } as never);
    expect(slotBlockStatus(slot)).toBe("changed");
    useApp.setState({ analysisResults: [] } as never);
    expect(slotBlockStatus(slot)).toBe("gone");
    const noRec = { ...chart, source: { ...chart.source, resultRev: undefined } };
    expect(blockStatus(noRec, new Map(), new Map(), { datasets: [DS], results: [RESULT] })).toBe("unchecked");
    expect(blockStatus(chart, new Map())).toBe("unchecked"); // no live context: never "current"
  });
});
