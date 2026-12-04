// The Comments row of an exported worksheet (W4): sent to the writer only when the user asks, from the same
// cell the header editor shows (the user's own comment, else the book's), line breaks kept.

import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { worksheetTableWire } from "./worksheetTable";

const sheet = (): Dataset => ({
  id: "w",
  name: "Book1",
  data: {
    time: [1, 2],
    values: [[10, 20], [11, 21]],
    labels: ["Temp", "Field"],
    units: ["K", "Oe"],
    metadata: { origin_column_names: ["B", "C"], x_column_name: "A", column_comments: { A: "clock", B: "book note\nsecond line" } },
  },
  columnProps: { 1: { comment: "mine\nover two lines" } },
});

describe("worksheetTableWire comments", () => {
  it("sends none unless asked, so the default export is unchanged", () => {
    expect(worksheetTableWire(sheet(), [0, 1]).some((c) => "comment" in c)).toBe(false);
  });
  it("sends each column's comment: the user's over the book's, X from the book, line breaks kept", () => {
    const wire = worksheetTableWire(sheet(), [0, 1], false, true);
    expect(wire.map((c) => c.comment)).toEqual(["clock", "book note\nsecond line", "mine\nover two lines"]);
  });
  it("a column with no comment sends no key", () => {
    const d = sheet();
    d.columnProps = undefined;
    d.data.metadata = { ...d.data.metadata, column_comments: {} };
    expect(worksheetTableWire(d, [0], false, true).some((c) => "comment" in c)).toBe(false);
  });
});
