import { render } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { draftFromView, lookFromDraft } from "../components/overlays/figuredialogs/legend/legendDraft";
import { commitLegendBounds } from "../store/legendResize";
import { useApp } from "../store/useApp";
import { inColumns } from "./legendColumns";
import { legendLookWire } from "./legendLookWire";
import { originLegendState } from "./originLegendState";
import { legendXYOrNull } from "./plotviewDecor";
import { frameAnchorStyle } from "./uplotFrameVars";

const FIG = { x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, legend_pos: { x: 0.6, y: 1.1 } } as const;

describe("a legend Origin draws above the frame", () => {
  it("is applied as a place only, [align, -1], not snapped into a corner of the frame", () => {
    expect(originLegendState({ ...FIG, legend_above: 0.5, legend_columns: 4 }).legendFrameXY).toEqual([0.5, -1]);
    expect(originLegendState({ ...FIG, legend_above: 0.9106 }).legendFrameXY).toEqual([1, -1]);
    expect(originLegendState({ ...FIG }).legendFrameXY).toBeNull();
  });

  it("holds the columns, above or inside the frame, in the look, read row by row", () => {
    for (const above of [0, undefined]) {
      expect(originLegendState({ ...FIG, legend_above: above, legend_columns: 3 }).legendLook).toEqual({ columns: 3, byRow: true });
    }
    expect(originLegendState({ ...FIG, legend_columns: 8 }).legendLook?.columns).toBe(6);
    expect(originLegendState({ ...FIG, legend_above: 0 }).legendLook).toBeUndefined();
  });

  it("stands over the frame on screen", () => {
    const s = frameAnchorStyle([1, -1]);
    expect(s["--lg-a"]).toBe(1);
    expect(s.top).toBe(frameAnchorStyle([1, 0]).top);
    expect(frameAnchorStyle([0.2, 0.1])["--lg-a"]).toBeUndefined();
  });

  // finding 2: a drag, a resize and a corner clear the place; the columns are not in it
  it("keeps its columns when the place is cleared", () => {
    useApp.setState(originLegendState({ ...FIG, legend_above: 0.5, legend_columns: 4 }));
    useApp.getState().setLegendXY([0.1, 0.1]);
    expect(useApp.getState().legendLook?.columns).toBe(4);
    commitLegendBounds(() => [0.2, 0.2, 0, 0], [200, 60]);
    expect(useApp.getState().legendLook?.columns).toBe(4);
  });

  // findings 1 and 5: screen rows, the popup and the export wire read the same columns
  it("reads row by row on screen, shows its columns in the popup and sends them to the export", () => {
    const look = originLegendState({ ...FIG, legend_above: 0.5, legend_columns: 2 }).legendLook;
    const rows = ["a", "b", "c"].map((k) => createElement("div", { className: "it", key: k }, k));
    const grid = render(createElement("div", null, inColumns(look, rows))).container.querySelector<HTMLElement>(".qzk-legend-grid")!;
    expect([...grid.children].map((e) => e.textContent)).toEqual(["a", "b", "c"]);
    expect(grid.style.getPropertyValue("--lg-n")).toBe("2");
    const draft = draftFromView({ showLegend: true, legendPos: "ne", legendTitle: null, legendFont: undefined, legendLook: look, seriesLabels: {} }, [0, 1, 2]);
    expect(draft.columns).toBe("2");
    expect(lookFromDraft({ ...draft, columns: "3" }, [0, 1, 2])).toEqual({ columns: 3, byRow: true });
    expect(legendLookWire(look)).toEqual({ columns: 2, by_row: true });
    expect(legendLookWire(lookFromDraft({ ...draft, columns: "row" }, [0, 1, 2]))).toEqual({ one_row: true, by_row: true });
  });

  it("survives a saved project, where any other negative place is clamped", () => {
    expect(legendXYOrNull([1, -1], true)).toEqual([1, -1]);
    expect(legendXYOrNull([1, -0.2], true)).toEqual([1, 0]);
    expect(legendXYOrNull([1, -1])).toEqual([1, 0]);
  });
});
