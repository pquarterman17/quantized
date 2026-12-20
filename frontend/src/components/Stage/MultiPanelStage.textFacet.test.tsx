// Plot > "Facet by column..." on a CSV TEXT column (plan item 51, groupable text columns). The plain CSV
//
//   id,grp,sub,val        (channels: 0 = val, 1 = id; `grp` and `sub` live in metadata.text_columns)
//
// is faceted through the real command (the dialog's pick), drawn by the real MultiPanelStage over a recording
// uPlot, and exported through the real request builder. Each panel is one level of the text column, equal to
// `df.groupby("grp")` (rows, in file order); a blank cell belongs to no panel; excluded rows follow the same
// partition as any facet; a column the sheet no longer has fails closed (no facet, never another column).

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runFacetByColumn } from "../../commands/plotLayoutCommands";
import { remapChannel } from "../../lib/channelRemap";
import { facetCompositionFromBinding } from "../../lib/facet";
import { createFigureDocument } from "../../lib/figureDocument";
import { buildFigureSpecFromDocument } from "../../lib/figureSpec";
import { withExcludedGhosts } from "../../lib/excludedRowsExport";
import { defaultPlotView } from "../../lib/plotview";
import { TEXT_FACET_BASE } from "../../lib/textFacet";

const textFacetKey = (entry: number) => TEXT_FACET_BASE + entry;
import type { Dataset } from "../../lib/types";
import { useActiveDataset, useApp } from "../../store/useApp";
import { GRP, SUB, TEXT_GROUP_DS, VAL } from "../workshops/textGroupFixture";
import RealMultiPanelStage from "./MultiPanelStage";
import { useEffectiveComposition } from "./useEffectiveComposition";

function MultiPanelStage() {
  const active = useActiveDataset();
  return <RealMultiPanelStage composition={useEffectiveComposition(active)} />;
}

const { created, MockUPlot } = vi.hoisted(() => {
  const created: { opts: { title?: string }; data: readonly (readonly (number | null)[])[] }[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(opts: { title?: string }, data: readonly (readonly (number | null)[])[]) { created.push({ opts, data }); }
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));
vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../../store/toasts", () => ({ toast: vi.fn() }));
const { askParams } = await import("../overlays/ParamDialog");

class MockResizeObserver { observe(): void {} disconnect(): void {} }
const OPTS = { fmt: "svg", style: "default", dpi: 100, title: "", xLabel: "", yLabel: "" };

/** `df.groupby(col)`: level -> the file rows holding it, in file order (a blank cell is no level). */
const groupby = (col: readonly string[]): Map<string, number[]> => {
  const out = new Map<string, number[]>();
  col.forEach((level, i) => { if (level !== "") out.set(level, [...(out.get(level) ?? []), i]); });
  return out;
};

const setDs = (ds: Dataset) => useApp.setState({
  datasets: [ds], activeId: ds.id, xKey: null, yKeys: [0], y2Keys: null, seriesOrder: null, stackMode: true,
  composition: null, facetKey: null, groupKey: null, seriesLabels: {}, seriesStyles: {}, hiddenChannels: [],
  folders: [], expandedFolders: [], selectedIds: [ds.id], history: [], future: [],
});

beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  setDs(TEXT_GROUP_DS);
});
afterEach(() => {
  cleanup(); // unmount while the stubs still stand: a late lazy chunk re-renders what is mounted
  vi.unstubAllGlobals();
  useApp.setState({ facetKey: null, composition: null });
});

const facetBy = async (column: string) => {
  vi.mocked(askParams).mockResolvedValue({ column });
  await runFacetByColumn(useApp.getState);
};
const grid = () => created.slice(-2);
const panelsOf = (comp: ReturnType<typeof facetCompositionFromBinding>) => (comp?.kind === "facet" ? comp.panels.map((p) => [p.label, p.rows]) : null);

describe("Facet by column on a CSV text column", () => {
  it.each([["grp", GRP, 0], ["sub", SUB, 1]] as const)("%s: one panel per level, rows equal to pandas groupby, on screen and in export", async (name, col, entry) => {
    await facetBy(name);
    const key = useApp.getState().facetKey;
    expect(key).toBe(textFacetKey(entry)); // sidecar order: grp, sub
    render(<MultiPanelStage />);
    const expected = [...groupby(col)];
    await waitFor(() => expect(grid().map((c) => c.opts.title)).toEqual(expected.map(([level]) => level)));
    // Screen: each panel's y is its level's `val` rows, x the SOURCE row times (1-based).
    expect(grid().map((c) => [[...c.data[0]], [...c.data[1]]])).toEqual(
      expected.map(([, rows]) => [rows.map((r) => r + 1), rows.map((r) => VAL[r])]),
    );
    // Export: the same panels, the same labels and rows.
    const view = { ...defaultPlotView(), xKey: null, yKeys: [0], facetKey: key };
    const doc = createFigureDocument({ id: "w", name: "w", datasetId: "tg", view, facetKey: key, mark: "line" });
    const request = buildFigureSpecFromDocument(doc, TEXT_GROUP_DS, "tg", OPTS);
    expect(request.facets?.map((f) => [f.label, f.x, f.series[0].y])).toEqual(
      expected.map(([level, rows]) => [level, rows.map((r) => r + 1), rows.map((r) => VAL[r])]),
    );
  });

  it("a blank cell belongs to no panel (pandas drops NaN keys)", async () => {
    const grp = [...GRP];
    grp[2] = "";
    setDs({ ...TEXT_GROUP_DS, data: { ...TEXT_GROUP_DS.data, metadata: { text_columns: { grp, sub: SUB } } } });
    await facetBy("grp");
    const comp = facetCompositionFromBinding(useApp.getState().datasets[0], useApp.getState().facetKey, null, [0]);
    expect(panelsOf(comp)).toEqual([...groupby(grp)]);
  });

  it("excluded rows leave their panel as for any facet, and a greyed export carries the full level", async () => {
    setDs({ ...TEXT_GROUP_DS, excludedRows: [1, 7] });
    await facetBy("grp");
    const ds = useApp.getState().datasets[0];
    const key = useApp.getState().facetKey;
    const view = { ...defaultPlotView(), xKey: null, yKeys: [0], facetKey: key };
    const doc = createFigureDocument({ id: "w", name: "w", datasetId: "tg", view, facetKey: key, mark: "line" });
    const omit = buildFigureSpecFromDocument(doc, ds, "tg", OPTS);
    const keep = (rows: number[]) => rows.filter((r) => r !== 1 && r !== 7);
    expect(omit.facets?.map((f) => [f.label, f.series[0].y])).toEqual(
      [...groupby(GRP)].map(([level, rows]) => [level, keep(rows).map((r) => VAL[r])]),
    );
    const grey = buildFigureSpecFromDocument(doc, ds, "tg", { ...OPTS, greyExcluded: withExcludedGhosts });
    expect(grey.facets?.map((f) => [f.label, f.rows])).toEqual([...groupby(GRP)]);
    expect(grey.excluded_rows).toEqual([1, 7]);
  });

  it("the key survives a column being added or removed, and fails closed when the text column is gone", async () => {
    await facetBy("sub");
    const key = useApp.getState().facetKey as number;
    expect(remapChannel(key, 0)).toBe(key); // removing real column 0 does not renumber a text key
    expect(remapChannel(key, { inserted: 0 })).toBe(key);
    const d = TEXT_GROUP_DS.data;
    const wider = { ...TEXT_GROUP_DS, data: { ...d, labels: [...d.labels, "calc"], units: [...d.units, ""], values: d.values.map((r) => [...r, 0]) } };
    expect(panelsOf(facetCompositionFromBinding(wider, key, null, [0]))).toEqual([...groupby(SUB)]);
    // A text column that is not on the sheet: no facet, never another column's.
    expect(facetCompositionFromBinding(TEXT_GROUP_DS, textFacetKey(9), null, [0])).toBeNull();
  });

  it("a real column still facets by its channel number", async () => {
    await facetBy("id");
    expect(useApp.getState().facetKey).toBe(1);
  });
});
