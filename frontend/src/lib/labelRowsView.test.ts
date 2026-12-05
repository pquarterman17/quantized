import { describe, expect, it } from "vitest";

import { availableLabelRows, defaultLabelKeys, drawnLabelRows, shownLabelRows } from "./labelRowsView";
import { withParamCell } from "./userParams";
import type { DataStruct } from "./types";

const base = (): DataStruct => ({ time: [0], values: [[1, 2]], labels: ["A", "B"], units: ["K", ""], metadata: {} });
const withParam = (name: string, col: number, text: string): DataStruct => {
  const d = base();
  return { ...d, metadata: { label_rows: withParamCell(d.metadata, name, col, text, 2) } };
};

describe("label rows", () => {
  it("lists long name, units, comments, each parameter and the sparkline, in that order; the sparkline is off by default", () => {
    const data = withParam("T", 0, "5");
    expect(availableLabelRows({ data }).map((r) => r.key)).toEqual(["longName", "units", "comments", "param:T", "spark"]);
    expect(defaultLabelKeys({ data })).toEqual(["longName", "units", "comments", "param:T"]);
  });

  it("reads each kind's text per column; the X column has no long name, unit or parameter here", () => {
    const rows = availableLabelRows({ data: withParam("T", 1, "7"), columnProps: { 0: { comment: "c0" } } });
    const text = (k: string, c: number) => rows.find((r) => r.key === k)!.text(c);
    expect([text("longName", 1), text("units", 0), text("comments", 0), text("comments", 1), text("param:T", 1), text("param:T", 0)]).toEqual(["B", "K", "c0", "", "7", ""]);
  });

  it("F(x): a sheet that keeps a column formula offers the row, before Comments, with the text the header's Comments row shows", () => {
    const colFormulas = { 1: { expr: "A * 2", mode: "auto" as const } };
    const rows = availableLabelRows({ data: base(), colFormulas });
    expect(rows.map((r) => r.key)).toEqual(["longName", "units", "fx", "comments", "spark"]);
    expect([rows[2].text(0), rows[2].text(1)]).toEqual(["", "ƒ = A * 2 · automatic"]);
    expect(availableLabelRows({ data: base() }).some((r) => r.key === "fx")).toBe(false); // none kept: no row
  });

  it("an absent list is the default view; a saved list is validated when read", () => {
    const data = withParam("T", 0, "5");
    expect(shownLabelRows({ data }).custom).toBe(false);
    const got = shownLabelRows({ data, labelRows: ["param:T", "nope", "param:Gone", "param:T", 7 as unknown as string, "units"] });
    expect(got.custom).toBe(true);
    expect(got.rows.map((r) => r.key)).toEqual(["param:T", "units"]);
  });

  it("holds at most 200 entries of a hand-edited list", () => {
    const keys = Array.from({ length: 5000 }, (_, i) => `param:p${i}`);
    expect(shownLabelRows({ data: base(), labelRows: keys }).rows).toHaveLength(0);
  });

  it("a line row empty in every column is not drawn in a customised view; the title and role rows always are", () => {
    const data = withParam("T", 0, "5");
    const drawn = drawnLabelRows({ data, labelRows: ["longName", "comments", "param:T"] }, [0, 1]);
    expect(drawn.rows.map((r) => r.key)).toEqual(["longName", "param:T"]);
    expect(drawnLabelRows({ data }, [0, 1]).custom).toBe(false);
  });
});
