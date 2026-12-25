import { describe, expect, it } from "vitest";
import { figureLayerFamily, type OriginFigureEntry } from "./originFigures";
import { layerName, notReadNotices, tooManyAxesNotice } from "./originLeftOutLayers";
import type { OriginFigure } from "./types";

const layer = (n: number, ys: string, extra: Partial<OriginFigure> = {}): OriginFigure =>
  ({ layer: n, curves: [...ys].map((y) => ({ book: "Book3", x: "A", y })), ...extra }) as OriginFigure;

describe("layerName", () => {
  it("names one layer, or the layers read as one", () => {
    expect(layerName(layer(2, "B"))).toBe("layer 2");
    expect(layerName(layer(2, "B", { layers_joined: [2, 4] }))).toBe("layers 2 and 4");
    expect(layerName(layer(1, "B", { layers_joined: [1, 2, 4] }))).toBe("layers 1, 2 and 4");
  });
});

describe("tooManyAxesNotice", () => {
  it("names each layer and its curves", () => {
    expect(tooManyAxesNotice("Graph2", [])).toBeNull();
    expect(tooManyAxesNotice("Graph2", [layer(3, "D")])).toContain("Graph2: layer 3 (Book3 column D) is not drawn.");
    expect(tooManyAxesNotice("Graph2", [layer(3, "D"), layer(4, "EFGH")])).toContain(
      "layer 3 (Book3 column D) and layer 4 (Book3 column E, Book3 column F, Book3 column G and 1 more) are not drawn.",
    );
  });
});

describe("notReadNotices", () => {
  it("is silent for a page that was read whole", () => {
    expect(notReadNotices("Graph1", [layer(1, "B"), layer(2, "C")])).toEqual([]);
  });

  it("names the layers that were not read once, though every layer of the page carries them", () => {
    const page = [layer(2, "B", { layers_not_read: [1, 4] }), layer(3, "C", { layers_not_read: [1, 4] })];
    expect(notReadNotices("Graph1", page)).toEqual(["Graph1: layers 1 and 4 could not be read from the file and are not drawn."]);
  });

  it("takes a layer of text labels only out of the page and names it", () => {
    const label = { book: "Colors", x: "A", y: "B", recorded: "", reason: "only_text_labels" };
    const text = layer(7, "", { curve_sheet_omitted: [label, label] });
    expect(notReadNotices("ColorPage1", [layer(1, "B"), text])).toEqual(["ColorPage1: layer 7 holds only text labels, which this app does not draw."]);
    const page = [layer(1, "B"), text, layer(8, "", { curve_sheet_omitted: [label, { ...label, reason: "x_not_a_column" }] }), layer(9, "", { ...text, layer: 9, drawn_shapes: [{}] as never })];
    const all = page.map((figure, i) => ({ id: `${i}`, stem: "P", siblingIds: ["d"], figure: { ...figure, name: "G" } }) as unknown as OriginFigureEntry);
    // NEG: a layer with another curve left out keeps its cell, and one with a drawn object keeps that
    expect(figureLayerFamily(all[0], all).map((e) => e.figure.layer)).toEqual([1, 8, 9]);
    expect(figureLayerFamily(all[1], all)).toEqual([all[1]]); // opened by its own row, it says why
  });

  it("names a layer whose color map was not read", () => {
    expect(notReadNotices("Graph6", [layer(1, "B", { map_plot_not_decoded: true }), layer(2, "C")])).toEqual([
      "Graph6: the color map of layer 1 could not be read from the file and is not drawn.",
    ]);
  });
});
