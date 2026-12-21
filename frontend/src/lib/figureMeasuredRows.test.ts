import { describe, expect, it } from "vitest";

import type { FigureSpec } from "./api/figures";
import { withMeasuredRows } from "./figureMeasuredRows";
import type { PlotView } from "./plotview";
import { defaultPlotView } from "./plotview";
import type { DataStruct } from "./types";

const time = [0, 0.5, 1, 1.5];
const data: DataStruct = {
  time,
  values: time.map((t) => [1 + t, 2 + t]),
  labels: ["B", "O"],
  units: ["", ""],
  metadata: { sims_own_depths: { B: [0, 1], O: [0.5, 1.5] } },
};
const view = defaultPlotView() as PlotView;
const spec = { dataset: data, y_keys: [0, 1], series_styles: [null, null] } as unknown as FigureSpec;

describe("export of measured rows", () => {
  it("names each curve's filler rows in skip_rows", () => {
    const out = withMeasuredRows(spec, view, data, null);
    expect(out.series_styles).toEqual([{ skip_rows: [1, 3] }, { skip_rows: [0, 2] }]);
  });

  it("does nothing for a sheet with no record, or a request whose rows differ", () => {
    const plain = { ...data, metadata: {} };
    expect(withMeasuredRows(spec, view, plain, null)).toBe(spec);
    expect(withMeasuredRows({ ...spec, dataset: { ...data, time: time.slice(1) } } as FigureSpec, view, data, null).series_styles).toEqual([null, null]);
  });
});
