// A panel's title on the stage (F-1614): it comes from the layer that decodes it (the host of a merged frame), the layout makes room for it,
// and it is drawn over its own panel, never as the plot's title.
import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "../../lib/multipanel";
import { panelTitleFor } from "../../lib/panelTitleSource";
import { buildSpatialPageRequest } from "../../lib/spatialPageExport";
import { placeAgain, placeFramedPanels, textOutsets } from "./spatialFrameFit";
import { drawPanelTitles } from "./spatialPanelTitles";

const panel = (key: string, pageRect: SpatialPanel["pageRect"], title?: SpatialPanel["title"]): SpatialPanel =>
  ({ key, datasetId: "d", xKey: null, yKeys: [0], y2Keys: [], pageRect, pageAspect: 1.5, stat: {}, ...(title ? { title } : {}) }) as unknown as SpatialPanel;
const LONG = "A caption with many words that is much wider than its own panel is";
const two = (title?: string) => [
  panel("a", { left: 0.1, top: 0.02, width: 0.38, height: 0.88 }, title ? { text: title, pt: 20, tick: 20 } : undefined),
  panel("b", { left: 0.6, top: 0.02, width: 0.38, height: 0.88 }),
];
const place = (panels: SpatialPanel[]) => {
  const divs = panels.map(() => document.createElement("div"));
  return placeFramedPanels(900, 600, panels, "page", null, divs as never, panels.map(() => null) as never, "auto" as never, null, 16)!;
};

describe("a panel's title on the stage", () => {
  it("comes from the first layer of the frame that has one, with its size", () => {
    const f = (id: string, figure: object) => ({ id, figure }) as never;
    expect(panelTitleFor(["1", "2"], [f("1", {}), f("2", { plot_title: " Host ", text_pt: { plot_title: 30, tick: 20 } })])).toEqual({ text: "Host", pt: 30, tick: 20 });
    expect(panelTitleFor(["1"], [f("1", {}), f("2", { plot_title: "Other" })])).toBeUndefined();
  });

  it("lowers the frames where the title has no room, and leaves a page without titles as it was", () => {
    const plain = place(two());
    const titled = place(two(LONG));
    expect(titled[0].top).toBeGreaterThan(plain[0].top);
    expect(titled[1].top).toBe(titled[0].top); // the row stays a row
    expect(titled[0].top + titled[0].height).toBeCloseTo(plain[0].top + plain[0].height, 6);
  });

  it("draws the whole text over its panel, once", () => {
    const panels = two(LONG);
    const frames = place(panels);
    const layer = document.createElement("div");
    const out = panels.map(() => ({ l: 40, t: 10, r: 10, b: 40 }));
    for (let n = 0; n < 2; n++) drawPanelTitles(layer, panels, frames, out, 900, 16, 1, "#000");
    const els = [...layer.querySelectorAll<HTMLElement>("[data-panel-title]")];
    expect(els).toHaveLength(1);
    expect(els[0].title).toBe(LONG);
    const [left, top, width] = [els[0].style.left, els[0].style.top, els[0].style.width].map(parseFloat);
    expect(left).toBeGreaterThanOrEqual(frames[0].left - 0.01);
    expect(left + width).toBeLessThanOrEqual(frames[0].left + frames[0].width + 0.01);
    expect(top).toBeGreaterThanOrEqual(0);
  });

  it("stands under what is drawn in the band above it, not under an empty band", () => {
    const plot = (axis: object) => ({ bbox: { left: 40, top: 0, width: 100, height: 50 }, width: 160, height: 95, axes: [{ gap: 11, ticks: { size: 7, show: false }, _size: 29, _values: ["0", "10"], ...axis }] }) as never;
    const at = (axis: object, xAxisLabel: string | null | undefined) => textOutsets(plot(axis), { xAxisLabel }).b;
    expect(at({ label: "Time" }, "Time")).toBe(45); // numbers and title
    expect(at({ label: "" }, "Time (rich)")).toBe(45); // the app draws the title itself
    expect(at({ label: "" }, null)).toBe(29); // a title Origin leaves blank: the numbers only
    expect(at({ label: undefined, _values: ["", ""] }, null)).toBe(11); // the numbers left to the panel below: the tick marks only
  });

  it("is laid out again when a plot's bands settle to something else, and stops", async () => {
    const plot = { bbox: { left: 40, top: 0, width: 100, height: 50 }, width: 160, height: 95 };
    const plots = [plot as never];
    let turns = 0;
    const redo = (turn: number) => () => { turns += 1; plot.bbox = { ...plot.bbox, top: turns * 5 }; placeAgain(two("T"), () => plots, turn, redo(turn + 1)); plot.bbox = { ...plot.bbox, top: 90 - turns }; };
    placeAgain(two("T"), () => plots, 0, redo(1));
    plot.bbox = { ...plot.bbox, top: 17 }; // what the plot settles to in its own microtask
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(turns).toBe(2);
    placeAgain(two(), () => plots, 0, () => { turns += 1; }); // a page without titles is placed once, as ever
    plot.bbox = { ...plot.bbox, top: 3 };
    await Promise.resolve();
    expect(turns).toBe(2);
  });

  it("goes to the page export with its size, and says when the user placed the panel", () => {
    const data = { time: [1, 2], values: [[1], [2]], labels: ["B"], units: [""], metadata: {} } as never;
    const panels = two("T").map((p) => ({ ...p, stat: undefined, xLim: null, yLim: null }) as unknown as SpatialPanel);
    const sent = (ps: SpatialPanel[]) => buildSpatialPageRequest(ps, new Map([["d", data]]), { width: 9, height: 6, unit: "in" } as never)!.panels.map((p) => p.panel_title);
    expect(sent(panels)).toEqual([{ text: "T", pt: 20, tick: 20 }, undefined]);
    expect(sent([{ ...panels[0], placed: true }, panels[1]])[0]).toMatchObject({ text: "T", held: true });
  });
});
