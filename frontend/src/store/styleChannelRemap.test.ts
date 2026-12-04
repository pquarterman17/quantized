// Every field of a SeriesStyle that names a column follows a column removal, insert or move, in the live view, a plot window and a saved
// figure, and the export request built after it names the same columns (wave 53). A removed column drops only what cannot be drawn without
// it. Truth is the column LABEL: a reference must name the column it named before.
import { beforeEach, describe, expect, it } from "vitest";

import { buildExportStyles } from "../lib/exportStyles";
import { createFigureDocument } from "../lib/figureDocument";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset, SeriesStyle } from "../lib/types";
import { remapLegacyFigureConfig } from "../lib/channelRemapDocs";
import type { FigureConfig } from "../lib/figuredoc";
import { useApp } from "./useApp";
import { deleteColumns, insertColumn, moveColumn } from "./worksheetColumns";

const L = ["Y", "EX", "EY", "SZ", "CL", "TX", "AN"];
const ds = (): Dataset => ({
  id: "d", name: "d",
  data: { time: [0, 1], values: [L.map((_, c) => c), L.map((_, c) => c + 10)], labels: [...L], units: L.map(() => ""), metadata: {} },
});
const styles = (): Record<number, SeriesStyle> => ({
  0: {
    sizeBy: 3, colorBy: 4, markerTextFrom: 5, fill: { vs: 2 },
    labels: { mode: "all", what: "column", key: 5 },
    vectors: { form: "xyxy", x2: 1, y2: 2, colorBy: 3 },
  },
  6: { vectors: { form: "xyam", angle: 6, mag: 3 } },
});
const st = () => useApp.getState();
const label = (ref: number | null | undefined): string | undefined => (ref == null ? undefined : st().datasets[0].data.labels[ref]);
/** The names of every column reference of a curve's style. */
function names(s: SeriesStyle | undefined) {
  return {
    sizeBy: label(s?.sizeBy), colorBy: label(s?.colorBy), text: label(typeof s?.markerTextFrom === "number" ? s.markerTextFrom : undefined),
    vs: label(typeof s?.fill === "object" ? s.fill.vs : undefined), labelKey: label(s?.labels?.key),
    x2: label(s?.vectors?.x2), y2: label(s?.vectors?.y2), angle: label(s?.vectors?.angle), mag: label(s?.vectors?.mag), vcolor: label(s?.vectors?.colorBy),
  };
}
/** The style of the curve on column `name`: a curve's record is keyed by its own channel, which moves with the column. */
const on = (s: Record<number, SeriesStyle>, name: string): SeriesStyle => s[st().datasets[0].data.labels.indexOf(name)];
const every = (fn: (s: Record<number, SeriesStyle>) => void) => {
  fn(st().seriesStyles);
  fn(st().plotWindows[0].view.seriesStyles);
  fn(st().editableFigures[0].plot.view.seriesStyles);
};

beforeEach(() => {
  const win: PlotWindow = {
    id: "w", kind: "plot", title: "W", datasetId: "d", geometry: { x: 0, y: 0, w: 300, h: 200 }, z: 1, winState: "normal",
    view: { ...defaultPlotView(), yKeys: [0, 6], seriesStyles: styles() }, bg: "theme", linkGroup: null, pinned: false,
  };
  const fig = createFigureDocument({ id: "f", name: "F", datasetId: "d", view: { ...defaultPlotView(), yKeys: [0, 6], seriesStyles: styles() } });
  useApp.setState({ datasets: [ds()], activeId: "d", yKeys: [0, 6], seriesStyles: styles(), plotWindows: [win], focusedWindowId: null, editableFigures: [fig], history: [], future: [] });
});

const FULL0 = { sizeBy: "SZ", colorBy: "CL", text: "TX", vs: "EY", labelKey: "TX", x2: "EX", y2: "EY", angle: undefined, mag: undefined, vcolor: "SZ" };

describe("a column named by a style follows the worksheet", () => {
  it("insert: every reference keeps its column, in the live view, a window and a saved figure", () => {
    insertColumn("d", 1);
    expect(st().datasets[0].data.labels).toHaveLength(8);
    every((s) => {
      expect(names(on(s, "Y"))).toEqual(FULL0);
      expect(names(on(s, "AN"))).toMatchObject({ angle: "AN", mag: "SZ" }); // the curve's own key follows too
    });
  });
  it("move: a column moved left, then right, keeps every reference", () => {
    moveColumn("d", 5, 0);
    every((s) => expect(names(on(s, "Y"))).toEqual(FULL0));
    moveColumn("d", 0, 4);
    every((s) => expect(names(on(s, "Y"))).toEqual(FULL0));
  });
  it("remove a column no reference names: the others shift down and keep their column", () => {
    deleteColumns("d", [6]); // AN: the XYAM curve (key 6) goes with it, nothing of curve 0 does
    every((s) => expect(names(on(s, "Y"))).toEqual(FULL0));
    expect(st().seriesStyles[6]).toBeUndefined();
  });
  it("remove the colour column: only colorBy goes", () => {
    deleteColumns("d", [4]);
    every((s) => expect(names(on(s, "Y"))).toMatchObject({ colorBy: undefined, sizeBy: "SZ", x2: "EX", y2: "EY", vcolor: "SZ", text: "TX" }));
  });
  it("remove the arrows' colour column: only vectors.colorBy goes", () => {
    deleteColumns("d", [3]); // SZ is also the size column: that goes too
    every((s) => {
      expect(on(s, "Y").vectors).toMatchObject({ form: "xyxy" });
      expect(on(s, "Y").vectors?.colorBy).toBeUndefined();
      expect(on(s, "Y").sizeBy).toBeUndefined();
      expect(names(on(s, "Y"))).toMatchObject({ x2: "EX", y2: "EY", colorBy: "CL" });
    });
  });
  it("remove an end column: the whole vectors goes, so the curve draws plainly; its neighbours stay", () => {
    deleteColumns("d", [1]);
    every((s) => {
      expect(on(s, "Y").vectors).toBeUndefined();
      expect(names(on(s, "Y"))).toMatchObject({ sizeBy: "SZ", colorBy: "CL", text: "TX" });
    });
    deleteColumns("d", [5]); // AN, now column 5: the XYAM curve loses its angle
    expect(st().seriesStyles[6]).toBeUndefined(); // its own column went too
    every((s) => expect(Object.values(s).some((x) => x.vectors?.form === "xyam")).toBe(false));
  });
  it("an XYAM curve loses its vectors when its magnitude column goes, and keeps its curve", () => {
    deleteColumns("d", [3]);
    every((s) => {
      expect(on(s, "AN").vectors).toBeUndefined();
      expect(Object.keys(s)).toContain("5");
    });
  });
  it("remove the text, size and fill columns: each drops only its own field, labels go with their column", () => {
    deleteColumns("d", [5]);
    every((s) => expect(names(on(s, "Y"))).toMatchObject({ text: undefined, labelKey: undefined, sizeBy: "SZ", colorBy: "CL", vs: "EY" }));
    expect(on(st().seriesStyles, "Y").labels).toBeUndefined();
    deleteColumns("d", [2]);
    every((s) => expect(on(s, "Y").fill).toBeUndefined());
  });
  it("undo restores the columns and the references; the export built after a move names the same columns", () => {
    moveColumn("d", 5, 0);
    const wire = buildExportStyles([st().datasets[0].data.labels.indexOf("Y")], st().seriesStyles)[0] as Record<string, unknown> & { vectors: { x2: number; y2: number; colorBy: number } };
    expect(label(wire.vectors.x2)).toBe("EX");
    expect(label(wire.vectors.y2)).toBe("EY");
    expect(label(wire.vectors.colorBy)).toBe("SZ");
    expect(label(wire.size_by as number)).toBe("SZ");
    expect(label(wire.color_by as number)).toBe("CL");
    st().undo();
    expect(st().datasets[0].data.labels).toEqual(L);
    every((s) => expect(s[0]).toEqual(styles()[0]));
  });
  it("an export after a removal of an arrow column carries no vectors, and the plain curve", () => {
    deleteColumns("d", [2]);
    const wire = buildExportStyles([st().datasets[0].data.labels.indexOf("Y")], st().seriesStyles)[0] as Record<string, unknown>;
    expect(wire.vectors).toBeUndefined();
    expect(label(wire.size_by as number)).toBe("SZ");
  });
});

describe("the other holders of a style follow the worksheet too", () => {
  it("a saved figure's pinned publication styles keep the size, colour and band columns", () => {
    const pinned = { size_by: 3, color_by: 4, fill: { vs: 2 } };
    const fig = { ...st().editableFigures[0], publication: { overrides: null, seriesStyles: [pinned] } };
    useApp.setState({ editableFigures: [fig] });
    insertColumn("d", 1);
    expect(st().editableFigures[0].publication?.seriesStyles?.[0]).toEqual({ size_by: 4, color_by: 5, fill: { vs: 3 } });
    deleteColumns("d", [5]); // the colour column
    expect(st().editableFigures[0].publication?.seriesStyles?.[0]).toEqual({ size_by: 4, fill: { vs: 3 } });
  });
  it("a legacy figure's positional styles follow their columns", () => {
    const cfg = { xKey: null, yKeys: [0, 1], groupCol: null, errors: null, seriesStyles: [{ color_by: 3 }, { size_by: 2 }] } as unknown as FigureConfig;
    expect(remapLegacyFigureConfig(cfg, { inserted: 0 }).seriesStyles).toEqual([{ color_by: 4 }, { size_by: 3 }]);
    expect(remapLegacyFigureConfig(cfg, 3).seriesStyles).toEqual([{}, { size_by: 2 }]);
  });
});
