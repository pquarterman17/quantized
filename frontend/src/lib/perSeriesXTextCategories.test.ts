import { describe, expect, it } from "vitest";

// F-712: the numbers of a mostly-text X column (Figure_15 `Graph2`: "0-200" .. "800-1000" and a cell 1000) stay a value
// channel, but the axis is the text categories, so no Y column takes that channel as its X.
import { curveX } from "./perSeriesX";
import type { DataStruct } from "./types";

const data = (over: Record<string, unknown>): DataStruct => ({
  time: [1, 2, 3], values: [[NaN, 5], [NaN, 6], [1000, 7]], labels: ["A", "B"], units: ["", ""],
  metadata: { origin_column_names: ["A", "B"], column_designations: { A: "X", B: "Y" }, origin_text_columns: { A: ["a", "b", "c"] }, ...over },
});

describe("curveX with a text X whose numbers are a channel", () => {
  it("an unrecovered text X: its numeric channel is no X, the Y keeps the shared category axis", () => {
    expect(curveX({ data: data({ x_column_name: "" }) }, null)).toEqual([undefined, null]);
  });

  it("negative controls: a recovered X, or a numeric channel that is no text column, still binds as before", () => {
    expect(curveX({ data: data({ x_column_name: "A" }) }, null)).toEqual([undefined, 0]);
    expect(curveX({ data: data({ x_column_name: "", origin_text_columns: {} }) }, null)).toEqual([undefined, 0]);
    expect(curveX({ data: data({ x_column_name: "", origin_text_columns: { Z: [] } }) }, null)).toEqual([undefined, 0]);
  });
});
