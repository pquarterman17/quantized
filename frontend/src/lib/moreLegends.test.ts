// The legends after the first: read entry by entry when used, kept through save and reopen and a copied window, remapped with the curves,
// refused where the legend is another painter's, and not carried by Copy format (their rows name this graph's curves).
import { describe, expect, it } from "vitest";

import { remapViewChannels, type ViewChannelState } from "./channelRemap";
import { captureExtras } from "./graphFormatExtras";
import { freshLegendId, MAX_MORE_LEGENDS, moreLegendRefusal, moreLegendsWire, readMoreLegends } from "./moreLegends";
import { lookKeys } from "./legendLookWire";
import { defaultPlotView, snapshotView } from "./plotview";
import { sanitizePlotView } from "./plotviewRead";

const ok = { id: "legend2", at: [0.1, 0.2], rows: [2, 0], title: "T", look: { frameWidth: 2, columns: 2 } };

describe("readMoreLegends", () => {
  it("keeps a valid entry whole", () => {
    expect(readMoreLegends([ok])).toEqual([ok]);
  });
  it("drops what is damaged, entry by entry, and keeps the neighbours", () => {
    const bad = [
      null, 3, "x", { ...ok, id: "" }, { ...ok, id: "a b" }, { ...ok, at: [0.1] }, { ...ok, at: [9, 0] }, { ...ok, at: "x" },
      { ...ok, id: "legend3", rows: "x", title: 7, look: "bold" },
      { ...ok, id: "legend4", rows: [1, 1, -2, 0.5, "x", 3], look: { frameWidth: -1, bg: "#ffffee", hide: [1], order: [2] } },
    ];
    expect(readMoreLegends(bad)).toEqual([
      { id: "legend3", at: [0.1, 0.2], rows: [] },
      { id: "legend4", at: [0.1, 0.2], title: "T", look: { bg: "#ffffee" }, rows: [1, 3] },
    ]);
  });
  it("a repeated id, a list that is too long and a value that is not a list read as less, never as a thrown error", () => {
    expect(readMoreLegends([ok, ok])).toHaveLength(1);
    expect(readMoreLegends(Array.from({ length: 20 }, (_, i) => ({ ...ok, id: `l${i}` })))).toHaveLength(MAX_MORE_LEGENDS);
    for (const v of [undefined, null, {}, "x", 3]) expect(readMoreLegends(v)).toEqual([]);
  });
  it("the next id is one no legend has", () => {
    expect(freshLegendId([])).toBe("legend1");
    const taken = readMoreLegends([{ ...ok, id: "legend1" }, { ...ok, id: "legend3" }]);
    expect(taken.some((l) => l.id === freshLegendId(taken))).toBe(false);
  });
});

describe("wire", () => {
  it("rows go as positions in the request's own series list; a box with none of its curves plotted draws nothing", () => {
    expect(moreLegendsWire([ok], [0, 2, 5], lookKeys)).toEqual([{ at: [0.1, 0.2], title: "T", frame_width: 1.5, columns: 2, rows: [1, 0] }]);
    expect(moreLegendsWire([ok], [7, 8], lookKeys)).toEqual([]);
  });
});

describe("saved files, copied windows, copied formats", () => {
  it("a list survives a save and a reopen; an old file has none", () => {
    expect(sanitizePlotView(JSON.parse(JSON.stringify({ ...defaultPlotView(), moreLegends: [ok] }))).moreLegends).toEqual([ok]);
    expect(sanitizePlotView(JSON.parse(JSON.stringify(defaultPlotView()))).moreLegends).toBeUndefined();
    expect(Object.keys(JSON.parse(JSON.stringify(defaultPlotView())))).not.toContain("moreLegends"); // absent from the file
  });
  it("a duplicated window carries it", () => {
    expect(snapshotView({ ...defaultPlotView(), moreLegends: [ok] } as never).moreLegends).toEqual([ok]);
  });
  it("Copy format does not carry the further legends: their rows name this graph's curves", () => {
    const extras = captureExtras({ ...defaultPlotView(), moreLegends: [ok] } as never, "theme");
    expect(JSON.stringify(extras)).not.toContain("legend2");
  });
  it("removing a column keeps each box's rows with their curves", () => {
    const v = (moreLegends: unknown): ViewChannelState => ({
      xKey: null, yKeys: null, y2Keys: null, groupKey: null, facetKey: null, hiddenChannels: [], seriesOrder: null, seriesStyles: {}, seriesLabels: {}, errKeys: {}, moreLegends: moreLegends as never,
    });
    const out = remapViewChannels(v([{ ...ok, rows: [3, 1, 0] }]), 1);
    expect(out.moreLegends?.[0]?.rows).toEqual([2, 0]); // channel 1 is gone, 3 became 2
  });
});

describe("where a plot cannot hold a second legend", () => {
  it("names the reason", () => {
    expect(moreLegendRefusal({})).toBeNull();
    expect(moreLegendRefusal({ statMode: true })).toMatch(/statistics/);
    expect(moreLegendRefusal({ polarMode: true })).toMatch(/polar/);
    expect(moreLegendRefusal({ facetKey: 2 })).toMatch(/Panels/);
    expect(moreLegendRefusal({ stackMode: true })).toMatch(/Panels/);
    expect(moreLegendRefusal({ xFmt: { breaks: [[1, 2]], breakLook: { one: true } } })).toMatch(/break/);
    expect(moreLegendRefusal({ breakPanels: true })).toMatch(/Break panels/);
    // saved on the axis but not drawn (no panels, not one broken axis): a second legend is fine
    expect(moreLegendRefusal({ xFmt: { breaks: [[1, 2]] } })).toBeNull();
  });
});
