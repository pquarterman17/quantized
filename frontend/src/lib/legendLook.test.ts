// The legend look: read key by key when used, rows matched by the curve's own key, carried through save and reopen, copy format and
// column removal; and the CSS / wire an untouched legend does NOT produce.
import { beforeAll, describe, expect, it } from "vitest";

import { remapViewChannels, type ViewChannelState } from "./channelRemap";
import { lookWithoutRows } from "./graphFormatExtras";
import { familyStack, legendColumnSizes, legendLookCss } from "./legendLookCss";
import { legendLookWire } from "./legendLookWire";
import { legendAutoText, legendRowLeftOut, legendRowOrder, readLegendLook } from "./legendLookRead";
import { defaultPlotView } from "./plotview";
import { sanitizePlotView } from "./plotviewRead";
import { textFontsWire } from "./exportAxisTitles";
import { loadMarks } from "./marksLoader";

beforeAll(async () => { await loadMarks(); });

describe("readLegendLook", () => {
  it("keeps what is valid and drops what is not, key by key", () => {
    expect(readLegendLook({ frameWidth: -1, bgOpacity: 3, swatch: 0, gap: NaN, bg: "red", color: "#12345", frameColor: "#ABCDEF", family: "  ", columns: 9 })).toEqual({ frameColor: "#ABCDEF" });
    expect(readLegendLook({ columns: 2.6, oneRow: "yes", family: "Georgia", hide: [1, 1, -2, 0.5, "x"], order: [] })).toEqual({ columns: 3, family: "Georgia", hide: [1] });
  });
  it("is nothing for anything that is not an object, and for an object with nothing valid", () => {
    for (const bad of [null, undefined, 3, "x", true, {}, { frameWidth: "2" }]) expect(readLegendLook(bad)).toBeUndefined();
  });
  it("a family longer than a font name is refused", () => {
    expect(readLegendLook({ family: "x".repeat(121) })).toBeUndefined();
  });
});

describe("the rows are matched by the curve's key", () => {
  const base = (n: number) => Array.from({ length: n }, (_, i) => i);
  it("no order of the user's own leaves the natural (waterfall) order alone", () => {
    expect(legendRowOrder(undefined, [0, 1, 2], [2, 1, 0])).toEqual([2, 1, 0]);
    expect(legendRowOrder({ hide: [1] }, [0, 1, 2], [2, 1, 0])).toEqual([2, 1, 0]);
  });
  it("the user's order names curves; the rest follow in drawing order", () => {
    expect(legendRowOrder({ order: [2, 0] }, [0, 1, 2], base(3))).toEqual([2, 0, 1]);
  });
  it("a curve removed or added does not move another curve's row", () => {
    const look = { order: [2, 0, 1] };
    expect(legendRowOrder(look, [1, 2], base(2))).toEqual([1, 0]); // channel 0 gone: channel 2 (position 1) still leads, channel 1 follows
    expect(legendRowOrder(look, [0, 1, 2, 3], base(4))).toEqual([2, 0, 1, 3]); // channel 3 joins at the end
    expect(legendRowOrder(look, [2, 0, 1], base(3))).toEqual([0, 1, 2]); // the plot was reordered: the rows still read c, a, b
  });
  it("a row left out is the curve's, whatever its position, and an overlay is never left out", () => {
    expect(legendRowLeftOut({ hide: [1] }, [0, 1, 2], 1)).toBe(true);
    expect(legendRowLeftOut({ hide: [1] }, [2, 1], 1)).toBe(true);
    expect(legendRowLeftOut({ hide: [1] }, [0, 1, 2], 0)).toBe(false);
    expect(legendRowLeftOut({ hide: [0] }, [0], 1)).toBe(false); // position 1 is past the plotted curves: an overlay
  });
  it("on the wire the rows are positions in the request's own series list", () => {
    expect(legendLookWire({ order: [2, 0], hide: [1] }, [1, 2])).toEqual({ rows: [1, 0], hide: [0] }); // channel 0 not plotted: ignored
    expect(legendLookWire({ order: [2, 0], hide: [1] }, [0, 1, 2])).toEqual({ rows: [2, 0, 1], hide: [1] });
    expect(legendLookWire({ hide: [7] }, [0, 1])).toEqual({}); // a row of a curve that is not there
  });
});

describe("the text colour of a legend with a background", () => {
  it("is black on a light background and white on a dark one, only when the background is mostly opaque and no colour is set", () => {
    expect(legendAutoText({ bg: "#ffffdd" })).toBe("#000000");
    expect(legendAutoText({ bg: "#101830" })).toBe("#ffffff");
    expect(legendAutoText({ bg: "#101830", bgOpacity: 0.4 })).toBeUndefined();
    expect(legendAutoText({ bg: "#101830", color: "#ff0000" })).toBeUndefined();
    expect(legendAutoText({})).toBeUndefined();
  });
  it("screen and export send the same", () => {
    expect(legendLookCss({ bg: "#101830" })).toMatchObject({ "--lg-color": "#ffffff" });
    expect(legendLookWire({ bg: "#101830" }, [0]).color).toBe("#ffffff");
    expect(legendLookCss({ bg: "#101830", color: "#ff0000" })).toMatchObject({ "--lg-color": "#ff0000" });
  });
});

describe("columns", () => {
  it("split as matplotlib splits them: the first columns take the extra rows", () => {
    expect(legendColumnSizes({ columns: 3 }, 7)).toEqual([3, 2, 2]);
    expect(legendColumnSizes({ columns: 2 }, 5)).toEqual([3, 2]);
    expect(legendColumnSizes({ columns: 4 }, 2)).toEqual([1, 1]);
    expect(legendColumnSizes({ oneRow: true }, 4)).toEqual([1, 1, 1, 1]);
  });
  it("one column or one row is the box as it was", () => {
    expect(legendColumnSizes(undefined, 5)).toBeNull();
    expect(legendColumnSizes({ columns: 1 }, 5)).toBeNull();
    expect(legendColumnSizes({ columns: 3 }, 1)).toBeNull();
  });
});

describe("what an untouched legend produces", () => {
  it("no CSS and no wire keys", () => {
    expect(legendLookCss(undefined)).toEqual({});
    expect(legendLookCss({ junk: 1 })).toEqual({});
    expect(legendLookWire(undefined, [0, 1])).toEqual({});
    expect(textFontsWire({ legendFont: undefined, titleFont: undefined, legendLook: undefined }, [0, 1])).toEqual({});
  });
  it("the font alone sends what it always sent", () => {
    expect(textFontsWire({ legendFont: { size: 16, bold: true }, titleFont: undefined, legendLook: undefined }).text_fonts).toEqual({ legend: { size: 12, bold: true } });
  });
});

describe("font families", () => {
  it("fall back to their own class", () => {
    expect(familyStack("Georgia")).toBe('"Georgia", serif');
    expect(familyStack("Times New Roman")).toBe('"Times New Roman", serif');
    expect(familyStack("Courier New")).toBe('"Courier New", monospace');
    expect(familyStack("JetBrains Mono")).toBe('"JetBrains Mono", monospace');
    expect(familyStack("Arial")).toBe('"Arial", sans-serif');
    expect(familyStack("DejaVu Sans Mono")).toBe('"DejaVu Sans Mono", monospace');
    expect(familyStack('Evil"; color: red')).not.toContain('"; color');
  });
});

describe("saved files, copied formats and column removal", () => {
  const look = { frameColor: "#336699", frameWidth: 2, bg: "#ffffee", bgOpacity: 0.5, columns: 2, family: "Georgia", color: "#112233", swatch: 3, gap: 1, hide: [1], order: [2, 0] };
  it("a look survives a save and a reopen; an old file has none", () => {
    expect(sanitizePlotView(JSON.parse(JSON.stringify({ ...defaultPlotView(), legendLook: look }))).legendLook).toEqual(look);
    expect(sanitizePlotView(JSON.parse(JSON.stringify(defaultPlotView()))).legendLook).toBeUndefined();
    expect(Object.keys(JSON.parse(JSON.stringify(defaultPlotView())))).not.toContain("legendLook"); // absent from the file
  });
  it("a damaged saved look is read as far as it is valid, when it is used", () => {
    expect(readLegendLook(sanitizePlotView({ ...defaultPlotView(), legendLook: { frameWidth: -4, bg: "#ffffee", hide: "x" } }).legendLook)).toEqual({ bg: "#ffffee" }); // kept as saved, read key by key when used
    expect(sanitizePlotView({ ...defaultPlotView(), legendLook: "bold" }).legendLook).toBeUndefined();
  });
  it("copy format carries the look and not the rows", () => {
    expect(lookWithoutRows(look)).toEqual({ frameColor: "#336699", frameWidth: 2, bg: "#ffffee", bgOpacity: 0.5, columns: 2, family: "Georgia", color: "#112233", swatch: 3, gap: 1 });
    expect(lookWithoutRows({ hide: [1], order: [0] })).toBeNull();
    expect(lookWithoutRows(undefined)).toBeNull();
  });
  it("removing a column keeps each row with its curve", () => {
    const v = (legendLook: object): ViewChannelState => ({
      xKey: null, yKeys: null, y2Keys: null, groupKey: null, facetKey: null, hiddenChannels: [], seriesOrder: null, seriesStyles: {}, seriesLabels: {}, errKeys: {}, legendLook,
    });
    const out = remapViewChannels(v({ frameWidth: 2, hide: [1, 3], order: [3, 1, 0] }), 1);
    expect(out.legendLook).toEqual({ frameWidth: 2, hide: [2], order: [2, 0] }); // channel 1 is gone; 3 became 2
    expect(remapViewChannels(v({ hide: [1] }), 1).legendLook).toEqual({});
  });
});
