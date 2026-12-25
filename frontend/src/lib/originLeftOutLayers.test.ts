import { describe, expect, it } from "vitest";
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

  it("names a layer whose color map was not read", () => {
    expect(notReadNotices("Graph6", [layer(1, "B", { map_plot_not_decoded: true }), layer(2, "C")])).toEqual([
      "Graph6: the color map of layer 1 could not be read from the file and is not drawn.",
    ]);
  });
});
