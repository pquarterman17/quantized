// A curve's own rows (`OriginCurve.rows`, from the curve record's plot range: opju_curve_window.curve_rows) ride the overlay and the
// plain apply as `SeriesStyle.rows`, so each curve draws the rows Origin plots of it, and a book whose OWN X is a text column
// (an `.opju` book names it `x_column_name`; its time column holds no number) draws over its categories.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { textXLetter } from "../lib/originRecordedX";
import type { Dataset, DataStruct, OriginCurve } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "", ""];
// Book1: A = Month, text AND the book's own X (no number in the time column beside its cells); B, C = Y over 8 sheet rows, 6 of them categories
const book: DataStruct = {
  time: [NaN, NaN, NaN, NaN, NaN, NaN, 7, 8], // numbers only BELOW the categories (the sheet holds other data there)
  values: [[1, 11], [2, 12], [3, 13], [4, 14], [5, 15], [6, 16], [7, 17], [8, 18]],
  labels: ["B", "C"],
  units: ["", ""],
  metadata: {
    origin_book: "Book1",
    x_column_name: "A",
    origin_column_names: ["B", "C"],
    column_designations: { A: "X", B: "Y", C: "Y" },
    origin_text_columns: { A: MONTHS },
  },
};
const ds: Dataset = { id: "d1", name: "C:Book1", data: book };

const entry = (id: string, curves: OriginCurve[]) => ({
  id, stem: "C", datasetId: "d1", siblingIds: ["d1"],
  figure: { name: id, x_from: 0.5, x_to: 6.5, x_log: false, y_from: 0, y_to: 20, y_log: false, n_curves: curves.length, annotations: [] as string[], curves },
});

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], xKey: null, yKeys: null, hiddenChannels: [], seriesStyles: {},
    originFigures: [
      entry("own", [
        { book: "Book1", x: "A", y: "B", xRecorded: true, rows: { from: 0, to: 3 } },
        { book: "Book1", x: "A", y: "C", xRecorded: true, rows: { from: 2, to: 5 } },
      ]),
    ],
  });
});

describe("a curve's own rows on the overlay of a text-X book", () => {
  it("a book whose own X is the text column draws over its categories", () => {
    expect(textXLetter(useApp.getState().originFigures[0].figure, ds)).toBe("A");
    useApp.getState().applyOriginFigure("own");
    const s = useApp.getState();
    const shown = s.datasets.find((d) => d.id === s.activeId)!;
    expect(shown.id).not.toBe("d1");
    expect(shown.data.metadata?.x_category_labels).toEqual(MONTHS.slice(0, 6));
    expect(shown.data.time.slice(0, 6)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("each curve keeps its own rows, as positions of the overlay", () => {
    useApp.getState().applyOriginFigure("own");
    const s = useApp.getState();
    expect(s.seriesStyles[0]?.rows).toEqual({ from: 0, to: 3 });
    expect(s.seriesStyles[1]?.rows).toEqual({ from: 2, to: 5 });
  });

  it("control: a book with a number beside its categories (an .opj category index) is not turned into categories by this rule", () => {
    const numeric: Dataset = { ...ds, data: { ...book, time: [1, 2, 3, 4, 5, 6, 7, 8] } };
    expect(textXLetter(useApp.getState().originFigures[0].figure, numeric)).toBeNull();
  });
});
