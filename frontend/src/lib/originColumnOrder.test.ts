import { describe, expect, it } from "vitest";

import { originTextAnchors, sortByOriginOrder } from "./originColumnOrder";
import { originTextColumns } from "./originTextColumns";
import { applyColumnEdit, deleteColumnEdit, insertColumnEdit } from "./worksheetColumnOps";
import type { DataStruct } from "./types";
import { metadataFeaturesOf } from "./workspaceMetadataGate";

// Origin: A (X), B text, C, D, E text, F  ->  channels C, D, F (X is `.time`)
const meta = {
  x_column_name: "A",
  origin_column_names: ["C", "D", "F"],
  origin_column_order: ["A", "B", "C", "D", "E", "F"],
  origin_text_columns: { E: ["e"], B: ["b"] },
};

describe("origin column order (F-570)", () => {
  it("anchors each text column to the channel before it in Origin's order", () => {
    expect(originTextAnchors(meta, ["B", "E"], 3)).toEqual([-1, 1]);
  });
  it("sorts text columns into Origin's order, unknown names last", () => {
    const cols = [{ shortName: "E" }, { shortName: "Z" }, { shortName: "B" }];
    expect(sortByOriginOrder(meta, cols).map((c) => c.shortName)).toEqual(["B", "E", "Z"]);
  });
  it("keeps the old layout without a record, and anchors an unlisted name after the last channel", () => {
    expect(originTextAnchors({ origin_column_names: ["C"] }, ["B"], 1)).toBeNull();
    expect(originTextAnchors(meta, ["Q"], 3)).toEqual([2]);
    const bare = [{ shortName: "E" }, { shortName: "B" }];
    expect(sortByOriginOrder({}, bare)).toBe(bare);
  });
  it("orders originTextColumns from the dataset's metadata", () => {
    const data = { time: [1], values: [[1, 2, 3]], labels: ["c", "d", "f"], units: ["", "", ""], metadata: meta } as unknown as DataStruct;
    expect(originTextColumns(data).map((t) => t.shortName)).toEqual(["B", "E"]);
  });
  it("drops a deleted column from the record, so the new column inherits no place", () => {
    const data = { time: [1], values: [[1, 2, 3]], labels: ["c", "d", "f"], units: ["", "", ""], metadata: meta } as unknown as DataStruct;
    const del = applyColumnEdit(data, deleteColumnEdit(3, 1));
    expect(del.metadata?.["origin_column_names"]).toEqual(["C", "F"]);
    expect(del.metadata?.["origin_column_order"]).toEqual(["A", "B", "C", "E", "F"]);
    const ins = applyColumnEdit(del, insertColumnEdit(2, 2));
    expect(ins.metadata?.["origin_column_names"]).toEqual(["C", "F", "A"]); // the fresh name is a free letter
    expect(originTextAnchors(ins.metadata, ["E"], 3)).toEqual([0]); // E still follows C, never the new column
    expect(originTextAnchors(ins.metadata, ["B"], 3)).toEqual([-1]); // and B stays right after X
  });
  it("is a view-only key: it gates no .dwk rung, so v0.46.0 keeps it and shows the old order (safe drop)", () => {
    expect(metadataFeaturesOf({ data: { metadata: meta } })).toEqual([]);
  });
});
