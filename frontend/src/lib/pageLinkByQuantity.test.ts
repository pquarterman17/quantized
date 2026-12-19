import { describe, expect, it } from "vitest";

import type { FigurePageSpec, PagePanelSpec } from "./api/figurePage";
import type { DataStruct } from "./types";
import { normalizeUnit, withLinksByQuantity } from "./pageLinkByQuantity";

const data = (xName: string, xUnit: string, yName: string, yUnit: string): DataStruct => ({
  time: [1, 2, 3], values: [[1], [2], [3]], labels: [yName], units: [yUnit],
  metadata: { x_column_name: xName, x_column_unit: xUnit },
});
const panel = (d: DataStruct, extra: Partial<PagePanelSpec["figure"]> = {}, place: Partial<PagePanelSpec> = {}): PagePanelSpec => ({
  figure: { dataset: d, y_keys: [0], ...extra }, row: 0, col: 0, ...place,
});
const page = (panels: PagePanelSpec[], link: { x?: boolean; y?: boolean }): FigurePageSpec => ({
  rows: 1, cols: panels.length, panels, link_x: link.x ?? false, link_y: link.y ?? false,
});
const Q = data("Qz", "1/Ang", "R", "");
const Q2 = data("Q", "Å⁻¹", "R", "");
const T = data("Temperature", "K", "Moment", "emu");

describe("withLinksByQuantity", () => {
  it("leaves a page whose panels all agree exactly as it was", () => {
    const spec = page([panel(Q), panel(Q2)], { x: true });
    const out = withLinksByQuantity(spec);
    expect(out.spec).toBe(spec);
    expect(out.notes).toEqual([]);
  });

  it("does not join a Q panel and a temperature panel, and says which were left out", () => {
    const spec = page([panel(Q), panel(T), panel(Q2)], { x: true });
    const { spec: out, notes } = withLinksByQuantity(spec);
    expect(out.link_x).toBe(false);
    expect(out.panels.map((p) => p.link_x)).toEqual(["A", undefined, "A"]);
    expect(notes).toEqual([expect.stringMatching(/Link X left out panel 2 \(Temperature \(K\)\)/)]);
  });

  it("links Y by the left-axis unit, and says when nothing matches", () => {
    const a = page([panel(data("x", "", "R", "")), panel(T), panel(data("x", "", "M", "A/m"))], { y: true });
    const { spec: out, notes } = withLinksByQuantity(a);
    expect(out.panels.map((p) => p.link_y)).toEqual([undefined, undefined, undefined]);
    expect(notes[0]).toMatch(/no two panels show the same quantity/);
  });

  it("keeps different scales and units apart, and a panel without a readable axis out", () => {
    const spec = page([panel(T), panel(T, { x_scale: "log" }), panel(T), panel(data("Temperature", "C", "m", "emu"))], { x: true });
    const out = withLinksByQuantity(spec).spec;
    expect(out.panels.map((p) => p.link_x)).toEqual(["A", undefined, "A", undefined]);
    const withBlock = page([panel(T), { ...panel(T), block: { kind: "table", rows: [], header: true, caption: "" } }, panel(T)], { x: true });
    expect(withLinksByQuantity(withBlock).spec.panels.map((p) => p.link_x)).toEqual(["A", undefined, "A"]);
  });

  it("does nothing when the link is off (an explicit per-panel group stays)", () => {
    const spec = page([panel(Q, {}, { link_x: "B" }), panel(T, {}, { link_x: "B" })], {});
    const out = withLinksByQuantity(spec);
    expect(out.spec).toBe(spec);
    expect(out.spec.panels.map((p) => p.link_x)).toEqual(["B", "B"]);
  });

  it("leaves a page nothing can be read from as it was", () => {
    const blocks = page([{ ...panel(T), block: { kind: "table", rows: [], header: true, caption: "" } }, { ...panel(T), stat: {} as never }], { x: true });
    expect(withLinksByQuantity(blocks).spec).toBe(blocks);
  });

  it("spells units one way", () => {
    expect(["1/Å", "Å⁻¹", "ang^-1", "1/Ang"].map(normalizeUnit)).toEqual(Array(4).fill("ang^-1"));
    expect(normalizeUnit("°")).toBe("deg");
  });
});
