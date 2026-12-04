// A figure that is exported or placed without a window on it (a saved document, batch export, a page panel, a report snapshot right after
// a project opens) carries the legend look although nothing ever drew a legend: the export wire is not behind a lazy chunk a legend loads.
// Every module here is fresh (`vi.resetModules`) and no component is mounted, so the marks chunk was never asked for.
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "./types";

const DS: Dataset = {
  id: "d1", name: "cold.csv",
  data: { time: [0, 1, 2], values: [[1, 5, 9], [2, 6, 8], [3, 5, 9]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} },
};

beforeEach(() => vi.resetModules());

describe("the legend look reaches a request built from a saved document with no window", () => {
  it("through buildFigureSpecFromDocument, the marks chunk never loaded", async () => {
    const { marks } = await import("./marksLoader");
    const { createFigureDocument } = await import("./figureDocument");
    const { defaultPlotView } = await import("./plotview");
    const { buildFigureSpecFromDocument } = await import("./figureSpec");
    expect(marks()).toBeNull();
    const look = { frameColor: "#cc0000", frameWidth: 2, bg: "#ffffee", bgOpacity: 0.5, columns: 2, family: "Georgia", hide: [1], order: [2, 0, 1] };
    const doc = createFigureDocument({ id: "doc", name: "Cold", datasetId: "d1", view: { ...defaultPlotView(), yKeys: [0, 1, 2], legendLook: look } });
    const spec = buildFigureSpecFromDocument(doc, DS, "cold", { fmt: "svg", style: "default", dpi: 100 } as never);
    expect(spec.text_fonts?.legend).toMatchObject({ frame_color: "#cc0000", frame_width: 1.5, bg: "#ffffee", bg_alpha: 0.5, columns: 2, family: "Georgia", hide: [1], rows: [2, 0, 1] });
    expect(marks()).toBeNull(); // and it did not need the chunk
  });

  it("through the statistics export's font wire", async () => {
    const { textFontsWire } = await import("./exportAxisTitles");
    const { marks } = await import("./marksLoader");
    expect(textFontsWire({ legendFont: undefined, titleFont: undefined, legendLook: { frameColor: "#336699" } }).text_fonts?.legend).toEqual({ frame_color: "#336699" });
    expect(marks()).toBeNull();
  });
});
