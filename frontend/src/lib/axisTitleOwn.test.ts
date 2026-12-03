// The pure rule: is this title the OWN name of the column that names the axis, and where does it go when another column does.
import { describe, expect, it } from "vitest";

import { autoName, channelName, followedTitle, isOwnTitle, xColumnName } from "./axisTitleOwn";
import type { Dataset } from "./types";

const ds = (labels: string[], units: string[], meta: Record<string, unknown> = {}): Dataset => ({
  id: "d", name: "Book1",
  data: { time: [0], values: [labels.map(() => 1)], labels, units, metadata: meta },
});

const book = ds(["Stress", "Stress (2)", "D"], ["MPa", "MPa", ""], {
  origin_book: "Book1", x_column_name: "A", x_column_long: "Time", x_column_unit: "s",
  origin_column_names: ["B", "C", "D"], origin_column_labels: ["Stress", "Stress", "D"],
});
const overlay = ds(["Book1: Stress", "Book2: Strain", "Book2: Strain (2)"], ["MPa", "", ""], { origin_overlay: true, x_column_name: "A" });

describe("a column's name", () => {
  it("is its long name, its short name when there is none, and its unit", () => {
    expect(channelName(book, 0)).toEqual({ long: "Stress", short: "B", unit: "MPa" });
    expect(channelName(book, 2)).toEqual({ long: "", short: "D", unit: "" }); // the label is the letter: no long name
    expect(autoName(channelName(book, 0)!)).toBe("Stress (MPa)");
    expect(autoName(channelName(book, 2)!)).toBe("D");
  });
  it("loses the \" (2)\" a repeated name gets (the file's own name, from origin_column_labels)", () => {
    expect(channelName(book, 1)?.long).toBe("Stress");
  });
  it("loses an overlay column's book prefix and its dedupe suffix", () => {
    expect(channelName(overlay, 0)).toEqual({ long: "Stress", short: "", unit: "MPa" });
    expect(channelName(overlay, 2)?.long).toBe("Strain");
  });
  it("of the X is the sheet's X column, or Row Numbers without one, nothing for a category X", () => {
    expect(xColumnName(book, null)).toEqual({ long: "Time", short: "A", unit: "s" });
    expect(xColumnName(ds(["a"], [""], {}), null)?.long).toBe("Row Numbers");
    expect(xColumnName(book, 2)?.short).toBe("D");
    expect(xColumnName(book, -3)).toBeNull();
  });
  it("a text X keeps the long name the apply read for it", () => {
    const text = ds(["Y"], [""], { x_column_name: "A", x_column_long: "Month", x_column_unit: "" });
    expect(autoName(xColumnName(text, null)!)).toBe("Month");
  });
});

describe("is this title the column's own?", () => {
  const c = channelName(book, 0)!;
  it.each(["Stress", "Stress (MPa)", "B", "B (MPa)", "(MPa)", "  Stress (MPa) "])("yes: %j", (t) => expect(isOwnTitle(t, c)).toBe(true));
  it.each(["", "Maximum Stress", "Stress / strain", "Stress (kPa)", "stress", "Open probability"])("no: %j", (t) => expect(isOwnTitle(t, c)).toBe(false));
});

describe("where a title goes", () => {
  const a = channelName(book, 0)!;
  const d = channelName(book, 2)!;
  it("follows to the new column's automatic name when it was the old column's own", () => {
    expect(followedTitle("Stress (MPa)", a, d)).toBe("D");
    expect(followedTitle("Stress", a, d)).toBe("D"); // long name alone
    expect(followedTitle("D", d, a)).toBe("Stress (MPa)");
  });
  it("stays when it says anything else (typed), or nothing changed, or there is no column", () => {
    expect(followedTitle("Maximum Stress (MPa)", a, d)).toBeNull();
    expect(followedTitle("", a, d)).toBeNull();
    expect(followedTitle("Stress (MPa)", a, a)).toBeNull();
    expect(followedTitle("Stress (MPa)", a, null)).toBeNull();
    expect(followedTitle("Stress (MPa)", null, d)).toBeNull();
  });
  it("Row Numbers follows to the first real column", () => {
    expect(followedTitle("Row Numbers", xColumnName(ds(["a"], [""], {}), null), xColumnName(book, null))).toBe("Time (s)");
  });
});
