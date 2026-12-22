// A legacy {model}-only fit step (an old template) replays on time vs values[0]. On a SIMS sheet whose first element has depths
// of its own, that is the element's measured rows, never the rows filled between them; two elements are refused in a sentence.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeStep } from "../../../lib/pipeline";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { executeSteps } from "./executeSteps";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
}));
import { fitModel } from "../../../lib/api";

const NX = [0.5, 1, 2.5, 4, 6, 8, 9];
const NY = [2e17, 1e18, 6e18, 9e18, 4e18, 1e18, 5e17];
const OX = [0, 1.7, 3.1, 5.2, 7.4, 8.6, 10];
const GRID = [0, 0.5, 1, 1.7, 2.5, 3.1, 4, 5.2, 6, 7.4, 8, 8.6, 9, 10];
const lerp = (xs: number[], ys: number[], x: number): number => {
  if (x < xs[0] || x > xs[xs.length - 1]) return NaN;
  const k = xs.findIndex((v) => v >= x);
  return xs[k] === x ? ys[k] : ys[k - 1] + ((ys[k] - ys[k - 1]) * (x - xs[k - 1])) / (xs[k] - xs[k - 1]);
};
const sheet = (own: boolean, order: "N-first" | "O-first" = "N-first"): Dataset => ({
  id: "a",
  name: "profile",
  data: {
    time: GRID,
    values: GRID.map((x) => (order === "N-first" ? [lerp(NX, NY, x), lerp(OX, [5, 4, 8, 1, 2, 3, 2], x)] : [lerp(OX, [5, 4, 8, 1, 2, 3, 2], x), lerp(NX, NY, x)])),
    labels: order === "N-first" ? ["N", "O"] : ["O", "N"],
    units: ["", ""],
    metadata: { parser_name: "import_sims", ...(own ? { sims_own_depths: { N: NX, O: OX } } : {}) },
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fitModel).mockResolvedValue({ params: [1, 0], R2: 0.9 });
  useApp.setState({ datasets: [sheet(true)], activeId: "a", xKey: null, yKeys: null, seriesOrder: null });
});

describe("a legacy {model}-only fit step on a SIMS sheet", () => {
  it("fits the first element's measured rows, not the rows filled between them", async () => {
    await executeSteps([makeStep("fit", "Fit", "qz.fit()", { model: "Linear" })], "a");
    const sent = vi.mocked(fitModel).mock.calls[0][0] as { x: number[]; y: number[] };
    expect(sent.x).toEqual(NX);
    expect(sent.y).toEqual(NY);
  });

  it("reads every row of a sheet with no record of its own depths, as before", async () => {
    useApp.setState({ datasets: [sheet(false)] });
    await executeSteps([makeStep("fit", "Fit", "qz.fit()", { model: "Linear" })], "a");
    const sent = vi.mocked(fitModel).mock.calls[0][0] as { x: number[]; y: number[] };
    expect(sent.x).toEqual(GRID.filter((x) => x >= 0.5 && x <= 9)); // twelve rows: N has a number at every depth in 0.5-9
    expect(sent.y.length).toBe(sent.x.length);
  });
});
