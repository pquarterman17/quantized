// The mixed-content publication page (docs/mixed_content_page.md): a graph, a map snapshot and a values table on one
// asymmetric grid, through the real save/reopen, undo and export-request paths.

import { writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

import { coveredSlots, fitSpans, spanIssue, type PageSlot } from "../../../lib/figurepageActions";
import { revisionOf } from "../../../lib/reportFigureSource";
import { blockStatus, sanitizePageBlock, tableRevision } from "../../../lib/pageBlock";
import { parseWorkspace } from "../../../lib/workspace";
import { serializeWorkspace } from "../../../lib/workspaceSerialize";
import { featuresV034WouldDrop } from "../../../lib/workspaceForwardCompat";
import { useApp } from "../../../store/useApp";
import { buildPageSpecFromDocument } from "./panelResolve";
import { mapBlock, specimenPage, SPECIMEN_DATA, SPECIMEN_GRAPH, SPECIMEN_LAYER, specimenTable } from "./pageMixedContent.testkit";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const VIEWPORT = { width: 1600, height: 900 };

beforeEach(() => {
  useApp.setState({ datasets: [{ id: "d1", name: "rocking.dat", data: SPECIMEN_DATA }], editableFigures: [SPECIMEN_GRAPH], pages: [], history: [], future: [] } as never);
});

describe("the specimen page: save and reopen", () => {
  it("keeps the three kinds, their spans, captions' sources and the picture bytes", () => {
    const page = specimenPage(PNG);
    const text = serializeWorkspace({ datasets: [], editableFigures: [SPECIMEN_GRAPH], pages: [page] });
    const back = parseWorkspace(text, VIEWPORT).pages[0];
    expect(back.panels[0]).toMatchObject({ figureId: "fig-graph", span: { rows: 1, cols: 3 } });
    expect(back.panels[3].span).toEqual({ rows: 1, cols: 2 });
    expect(sanitizePageBlock(back.panels[3].block)).toEqual(mapBlock(PNG));
    expect(sanitizePageBlock(back.panels[5].block)).toEqual(specimenTable());
    expect(back.panels).toEqual(page.panels); // nothing added, nothing lost
  });

  it("is a v11 file (older releases refuse it rather than drop the blocks); spans alone are not", () => {
    const page = specimenPage(PNG);
    const text = serializeWorkspace({ datasets: [], editableFigures: [SPECIMEN_GRAPH], pages: [page] });
    expect(featuresV034WouldDrop(JSON.parse(text))).toEqual(["PageDocument.panels.block"]);
    expect(JSON.parse(text).version).toBe(11);
    const spansOnly = { ...page, panels: page.panels.map((p) => ({ ...p, block: undefined })) };
    expect(featuresV034WouldDrop(JSON.parse(serializeWorkspace({ datasets: [], pages: [spansOnly] })))).toEqual([]);
  });

  it("drops a malformed span and reads a malformed block as unreadable, never as another block", () => {
    const page = specimenPage(PNG);
    page.panels[0] = { ...page.panels[0], span: { rows: 9, cols: 3 } };
    page.panels[5] = { ...page.panels[5], block: { ...page.panels[5].block, rows: [[1]] } };
    const back = parseWorkspace(serializeWorkspace({ datasets: [], editableFigures: [SPECIMEN_GRAPH], pages: [page] }), VIEWPORT).pages[0];
    expect(back.panels[0].span).toBeUndefined();
    expect(sanitizePageBlock(back.panels[5].block)).toBeNull();
  });
});

describe("one undo step per edit", () => {
  it("adding the map and the table, then saving, is one history step; undo restores the page as it was", () => {
    const page = specimenPage(PNG);
    const plain = { ...page, panels: page.panels.map((p) => ({ figureId: p.figureId, label: p.label, title: p.title })) };
    useApp.getState().savePage(plain);
    const before = useApp.getState().history.length;
    useApp.getState().savePage(page); // the session's edits (blocks + spans), saved
    expect(useApp.getState().history.length).toBe(before + 1);
    expect(useApp.getState().pages[0].panels[3].block).toBeDefined();
    useApp.getState().undo();
    expect(useApp.getState().pages[0].panels.every((p) => p.block === undefined && p.span === undefined)).toBe(true);
  });
});

describe("the export request", () => {
  it("carries the graph, the map picture and the table, with their spans and printed captions", async () => {
    const spec = await buildPageSpecFromDocument(specimenPage(PNG), [SPECIMEN_GRAPH]);
    expect(spec).toMatchObject({ rows: 2, cols: 3, style: "aps_double", label_pos: "outside" });
    const [graph, map, table] = spec!.panels;
    expect(spec!.panels).toHaveLength(3);
    expect(graph).toMatchObject({ row: 0, col: 0, row_span: 1, col_span: 3 });
    expect(graph.block).toBeUndefined();
    expect(graph.figure.y_keys).toEqual([0]);
    expect(map).toMatchObject({ row: 1, col: 0, col_span: 2, block: { kind: "picture", png: PNG } });
    expect(map.block?.caption).toMatch(/^Snapshot of Reciprocal-space map\n\d{4}-\d\d-\d\d \d\d:\d\d · rev 1a2b3c4d$/);
    expect(table).toMatchObject({ row: 1, col: 2, block: { kind: "table", header: true } });
    expect(table.block).toMatchObject({ rows: SPECIMEN_LAYER.rows });
    expect(table.col_span).toBeUndefined(); // a 1 x 1 panel sends the request it always did
  });

  it("refuses an unreadable block by name instead of printing another", async () => {
    const page = specimenPage(PNG);
    page.panels[5] = { ...page.panels[5], block: { kind: "table" } };
    await expect(buildPageSpecFromDocument(page, [SPECIMEN_GRAPH])).rejects.toThrow(/block cannot be read/);
  });

  it.runIf(process.env.QZ_DUMP_PAGE_SPEC)("dumps the request for the visual check", async () => {
    const dump = process.env.QZ_DUMP_PAGE_SPEC as string;
    const png = (await import("node:fs")).readFileSync(process.env.QZ_MAP_PNG as string).toString("base64");
    const spec = await buildPageSpecFromDocument(specimenPage(png), [SPECIMEN_GRAPH]);
    writeFileSync(dump, JSON.stringify(spec));
  });
});

describe("a later source revision: a snapshot never moves, and says so", () => {
  const live = (rows: string[][]) => new Map([["win-1/lay1", { ...SPECIMEN_LAYER, rows }]]);

  it("a table snapshot reads current, then changed after the source layer is edited, and its cells are untouched", () => {
    const block = specimenTable();
    expect(blockStatus(block, live(SPECIMEN_LAYER.rows))).toBe("current");
    const edited = SPECIMEN_LAYER.rows.map((r, i) => (i === 1 ? [r[0], "9.99"] : r));
    expect(blockStatus(block, live(edited))).toBe("changed");
    expect(block.rows).toEqual(SPECIMEN_LAYER.rows);
    expect(block.source.revision).toBe(tableRevision(SPECIMEN_LAYER.rows, true));
  });

  it("a table's revision is the report blocks' (`revisionOf`) over its rows and header", () => {
    expect(tableRevision(SPECIMEN_LAYER.rows, true)).toBe(revisionOf({ rows: SPECIMEN_LAYER.rows, header: true }));
  });

  it("reads gone when the source layer was deleted, and a map snapshot is unchecked (re-add it to refresh)", () => {
    expect(blockStatus(specimenTable(), new Map())).toBe("gone");
    expect(blockStatus(mapBlock(PNG), new Map())).toBe("unchecked");
  });
});

describe("spans", () => {
  const slot = (over: Partial<PageSlot> = {}): PageSlot => ({ source: null, label: null, title: null, ...over });
  const src = { kind: "figure", id: "f", name: "f" } as const;

  it("a span covers the cells to its right and below; a span over a filled slot or past the grid is refused", () => {
    const slots = [slot({ source: src, span: { rows: 1, cols: 3 } }), slot(), slot(), slot({ source: src }), slot(), slot()];
    expect([...coveredSlots(slots, 2, 3)]).toEqual([1, 2]);
    expect(spanIssue(slots, 2, 3, 3, { rows: 1, cols: 3 })).toBeNull();
    expect(spanIssue(slots, 2, 3, 3, { rows: 2, cols: 1 })).toMatch(/past the page grid/);
    const full = [slot({ source: src }), slot({ source: src })];
    expect(spanIssue(full, 1, 2, 0, { rows: 1, cols: 2 })).toMatch(/cover another panel/);
    expect(spanIssue(slots, 2, 3, 3, { rows: 1, cols: 1 })).toBeNull();
  });

  it("shrinking the grid drops a span that no longer fits", () => {
    const slots = [slot({ source: src, span: { rows: 1, cols: 3 } }), slot(), slot()];
    expect(fitSpans(slots, 1, 2)[0].span).toBeUndefined();
    expect(fitSpans(slots, 1, 3)[0].span).toEqual({ rows: 1, cols: 3 });
  });
});
