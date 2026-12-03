// Worksheet audit #6/#8: ⧉ Copy and the file exports dropped text columns,
// wrote a date X as epoch seconds and put text after every number. The
// worksheet-as-a-table plan now carries every column in the FILE's order.

import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { textColumnAnchors, worksheetTableColumns, worksheetTableWire, worksheetTsvTable } from "./worksheetTable";

const T0 = Date.UTC(2026, 2, 1, 12, 0, 0) / 1000;

function mixed(extra: Partial<Dataset> = {}, meta: Record<string, unknown> = {}): Dataset {
  return {
    id: "d1",
    name: "mixed.csv",
    data: {
      time: [10, 15, 20],
      values: [[0.1, 1], [0.2, 2], [Number.NaN, 3]],
      labels: ["Signal", "Ref"],
      units: ["mV", "mV"],
      metadata: {
        x_column_name: "Temp",
        x_column_unit: "K",
        all_column_names: ["Temp (K)", "Signal (mV)", "Sample", "Ref (mV)", "Date"],
        text_columns: { Sample: ["S0", "S1", "S2"], Date: ["2026-03-01", "2026-03-02", "2026-03-03"] },
        ...meta,
      },
    },
    ...extra,
  } as Dataset;
}

describe("the worksheet as a table", () => {
  it("keeps text columns, in the file's own column order", () => {
    expect(worksheetTableColumns(mixed()).map((c) => c.name)).toEqual(["Temp", "Signal", "Sample", "Ref", "Date"]);
  });

  it("copies every column, text included, with a Name (unit) header", () => {
    const { headers, data } = worksheetTsvTable(mixed(), [0, 2]);
    expect(headers).toEqual(["Temp (K)", "Signal (mV)", "Sample", "Ref (mV)", "Date"]);
    expect(data).toEqual([
      ["10", "0.1", "S0", "1", "2026-03-01"],
      ["20", "", "S2", "3", "2026-03-03"],
    ]);
  });

  it("exports typed cells: numbers, null blanks, text, and a date X as a datetime column", () => {
    const ds = mixed({}, { time_is_datetime: true, x_column_name: "Logged", x_column_unit: "", all_column_names: undefined });
    ds.data.time = [T0, T0 + 60, T0 + 120];
    const wire = worksheetTableWire(ds, [0, 2]);
    expect(wire.map((c) => [c.name, c.kind])).toEqual([
      ["Logged", "datetime"], ["Signal", "number"], ["Ref", "number"], ["Date", "text"], ["Sample", "text"],
    ]);
    expect(wire[0].cells).toEqual([T0, T0 + 120]);
    expect(wire[1].cells).toEqual([0.1, null]);
    expect(wire[4].cells).toEqual(["S0", "S2"]); // (no recorded file order: text after numbers)
    expect(worksheetTsvTable(ds, [1]).data[0][0]).toBe("2026-03-01 12:01:00");
  });

  it("leaves out Disregard columns only when asked", () => {
    const ds = mixed({ columnDesignations: { 1: "disregard" } });
    expect(worksheetTableWire(ds, [0]).map((c) => c.name)).toContain("Ref");
    expect(worksheetTableWire(ds, [0], true).map((c) => c.name)).not.toContain("Ref");
  });
});

describe("textColumnAnchors (worksheet grid — same file order as Copy/Export)", () => {
  const textCols = [
    { shortName: "Sample", rows: ["S0", "S1", "S2"] },
    { shortName: "Date", rows: ["2026-03-01", "2026-03-02", "2026-03-03"] },
  ];

  it("anchors each text column after the channel it follows in the file", () => {
    const ds = mixed();
    // worksheetTableColumns puts them Temp, Signal, Sample, Ref, Date — so
    // Sample (channel 0 = Signal) and Date (channel 1 = Ref).
    expect(textColumnAnchors(ds.data, textCols)).toEqual([0, 1]);
  });

  it("anchors before every channel (-1) when the file puts it ahead of them all", () => {
    const ds = mixed({}, { all_column_names: ["Temp (K)", "Sample", "Signal (mV)", "Ref (mV)", "Date"] });
    expect(textColumnAnchors(ds.data, textCols)).toEqual([-1, 1]);
  });

  it("falls back to after the last channel with no recorded column order (today's old layout)", () => {
    const ds = mixed({}, { all_column_names: undefined });
    expect(textColumnAnchors(ds.data, textCols)).toEqual([1, 1]); // channel count - 1 = 1 (Ref)
  });

  it("falls back the same way for an Origin project (its own origin_column_names)", () => {
    const ds = mixed({}, { origin_column_names: ["Temp", "Signal", "Ref"] });
    expect(textColumnAnchors(ds.data, textCols)).toEqual([1, 1]);
  });

  it("returns [] for no text columns", () => {
    expect(textColumnAnchors(mixed().data, [])).toEqual([]);
  });

  describe("an Origin sheet's recorded order (F-570)", () => {
    // Origin: A (X), B text, C, D, E text, F; channels C D F
    const origin = (extra: Partial<Dataset> = {}): Dataset => ({
      id: "o1",
      name: "Book1",
      data: {
        time: [1, 2],
        values: [[1, 2, 3], [4, 5, 6]],
        labels: ["c", "d", "f"],
        units: ["", "", ""],
        metadata: {
          x_column_name: "A",
          origin_column_names: ["C", "D", "F"],
          origin_column_order: ["A", "B", "C", "D", "E", "F"],
          origin_text_columns: { E: ["e0", "e1"], B: ["b0", "b1"] },
        },
      },
      ...extra,
    }) as Dataset;

    it("Copy and Export put each text column where Origin has it, channels unrenumbered", () => {
      const ds = origin();
      expect(worksheetTableColumns(ds).map((c) => c.name)).toEqual(["A", "B", "c", "d", "E", "f"]);
      expect(worksheetTableColumns(ds).filter((c) => c.channel !== undefined).map((c) => c.channel)).toEqual([-1, 0, 1, 2]);
      expect(textColumnAnchors(ds.data, [{ shortName: "B", rows: [] }, { shortName: "E", rows: [] }])).toEqual([-1, 1]);
    });

    it("keeps a text column after a channel the Export leaves out", () => {
      const ds = origin({ columnDesignations: { 1: "disregard" } });
      expect(worksheetTableColumns(ds, true).map((c) => c.name)).toEqual(["A", "B", "c", "E", "f"]);
    });

    it("is today's layout for a book that recorded no order", () => {
      const ds = origin();
      delete (ds.data.metadata as Record<string, unknown>)["origin_column_order"];
      expect(worksheetTableColumns(ds).map((c) => c.name)).toEqual(["A", "c", "d", "f", "B", "E"]);
    });
  });
});
