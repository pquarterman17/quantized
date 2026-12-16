// "X column 'Ctrl' is not drawn" (`statXColumnNote`): when the stage offers to plot a plain sheet's X column as a group, and the
// binding `withXBox` reads back for a sheet that has no Origin short names.
import { describe, expect, it } from "vitest";

import { sanitizeStatPicks } from "../../lib/plotviewSanitize";
import type { Dataset } from "../../lib/types";
import { withXBox } from "./statXColumnBox";
import { xColumnNote, xColumnOffer } from "./statXColumnNote";

const meta = { x_column_name: "Ctrl", x_column_unit: "", technique: "generic" };
const DS: Dataset = {
  id: "g1", name: "groups.csv",
  data: { time: [5.1, 4.8, 5.5], values: [[6.2, 7.9], [6.8, 8.1], [6.0, 7.4]], labels: ["Drug1", "Drug2"], units: ["", ""], metadata: meta },
};
const withMeta = (m: Record<string, unknown>, over: Partial<Dataset["data"]> = {}): Dataset => ({ ...DS, data: { ...DS.data, ...over, metadata: m } });

describe("xColumnOffer", () => {
  it("offers the first numeric column of a plain sheet, bound before the first plotted column", () => {
    expect(xColumnOffer(DS, "box", null, [0, 1], {})).toEqual({ name: "Ctrl", box: { ds: "g1", x: "Ctrl", at: 0, left: null, right: "Drug1" } });
    expect(xColumnNote("Ctrl")).toBe("X column 'Ctrl' is not drawn");
    for (const mode of ["violin", "strip"]) expect(xColumnOffer(DS, mode, null, [0, 1], {})).not.toBeNull();
  });

  it("offers nothing where the X column is not a group to draw", () => {
    expect(xColumnOffer(DS, "box", 1, [0, 1], {})).toBeNull(); // grouped by a column: the plotted columns are not the groups
    expect(xColumnOffer(DS, "histogram", null, [0, 1], {})).toBeNull();
    expect(xColumnOffer(DS, "bar", null, [0, 1], {})).toBeNull();
    expect(xColumnOffer(DS, "box", null, [-1, 0, 1], {})).toBeNull(); // already drawn
    expect(xColumnOffer(DS, "box", null, [], {})).toBeNull(); // nothing to stand before
    expect(xColumnOffer(null, "box", null, [0], {})).toBeNull();
  });

  it("fails closed on an Origin sheet, a sheet with no named X, and one binding it cannot name", () => {
    expect(xColumnOffer(withMeta({ ...meta, origin_book: "Book1" }), "box", null, [0, 1], {})).toBeNull(); // an Origin page owns what it draws
    expect(xColumnOffer(withMeta({ ...meta, origin_column_names: ["B", "C"] }), "box", null, [0, 1], {})).toBeNull();
    expect(xColumnOffer(withMeta({ technique: "generic" }), "box", null, [0, 1], {})).toBeNull();
    expect(xColumnOffer(withMeta(meta, { labels: ["Drug", "Drug"] }), "box", null, [0, 1], {})).toBeNull(); // the first plotted name is ambiguous
    expect(xColumnOffer(withMeta(meta, { labels: ["x".repeat(81), "Drug2"] }), "box", null, [0, 1], {})).toBeNull(); // a name the saved binding cannot hold
    expect(xColumnOffer(withMeta(meta, { time: [NaN, NaN, NaN] }), "box", null, [0, 1], {})).toBeNull(); // X holds no numbers
    expect(xColumnOffer(DS, "box", null, [0, 1], { xBox: { ds: "g1", x: "Ctrl", at: 0, left: null, right: "Drug1" } })).toBeNull(); // already chosen (or hidden)
  });

  it("does not offer a column whose unit differs from the plotted ones (one value axis would refuse it)", () => {
    const units = withMeta({ ...meta, x_column_unit: "Oe" }, { units: ["emu", "emu"] });
    expect(xColumnOffer(units, "box", null, [0, 1], {})).toBeNull();
    expect(xColumnOffer(withMeta({ ...meta, x_column_unit: "emu" }, { units: ["emu", "emu"] }), "box", null, [0, 1], {})).not.toBeNull();
  });
});

describe("the choice is read back for a plain sheet", () => {
  const box = { ds: "g1", x: "Ctrl", at: 0, left: null, right: "Drug1" };
  const labels = ["Drug1", "Drug2"];
  it("puts X (-1) first, only for this dataset, this X column and the columns it stood before", () => {
    expect(withXBox([0, 1], "box", { xBox: box }, "g1", meta, labels)).toEqual([-1, 0, 1]);
    expect(withXBox([0, 1], "box", { xBox: box }, "other", meta, labels)).toEqual([0, 1]);
    expect(withXBox([1], "box", { xBox: box }, "g1", meta, labels)).toEqual([1]); // other Y columns picked
    expect(withXBox([0, 1], "box", { xBox: box }, "g1", { ...meta, x_column_name: "Dose" }, labels)).toEqual([0, 1]); // another column is X now
    expect(withXBox([0, 1], "box", { xBox: box }, "g1", meta, ["Drug2", "Drug1"])).toEqual([0, 1]); // the sheet's columns moved
    expect(withXBox([0, 1], "box", { xBox: box, xBoxHidden: true }, "g1", meta, labels)).toEqual([0, 1]); // taken out
    expect(withXBox([0, 1], "bar", { xBox: box }, "g1", meta, labels)).toEqual([0, 1]);
  });

  it("is saved with the plot and read back whole (an older release drops the key and draws without it)", () => {
    expect(sanitizeStatPicks(JSON.parse(JSON.stringify({ dist2Extra: { xBox: box } }))).dist2Extra?.xBox).toEqual(box);
  });
});
