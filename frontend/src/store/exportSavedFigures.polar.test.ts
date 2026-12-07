// The Library's "Export PDF" for saved (editable) figures, through the real path (`exportSavedFiguresPdf` -> the batch builder ->
// the request the batch route receives): a saved polar or radar figure is a polar-family request, never an XY plot of the same sheet.

import { beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => ({ specs: [] as unknown[] }));
vi.mock("../lib/api/figureBatch", () => ({
  exportFigureBatch: vi.fn(async (specs: unknown[]) => { sent.specs = specs; }),
}));

import { createFigureDocument } from "../lib/figureDocument";
import { defaultPlotView } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { exportSavedFiguresPdf } from "./exportSavedFigures";
import { useApp } from "./useApp";

const ds: Dataset = {
  id: "d1", name: "angles.dat",
  data: { time: [0, 90, 180, 270], values: [[1, 2], [2, 3], [3, 1], [2, 2]], labels: ["A", "B"], units: ["", ""], metadata: { x_category_labels: ["n", "e", "s", "w"] } },
};
const fig = (id: string, view: Partial<ReturnType<typeof defaultPlotView>>) =>
  createFigureDocument({ id, name: id, datasetId: "d1", view: { ...defaultPlotView(), ...view } });

beforeEach(() => {
  sent.specs = [];
  useApp.setState({
    datasets: [ds],
    editableFigures: [fig("plain", {}), fig("polar", { polarMode: true, polar: { clockwise: true, zero: 90, unit: "rad", labelUnit: "rad" } }), fig("radar", { polarMode: true, chart: { kind: "radar" } })],
  });
});

describe("the Library's Export PDF of saved figures", () => {
  it("a saved plain polar figure is a polar request with its options, a saved radar figure a radar request, an XY figure stays XY", async () => {
    await exportSavedFiguresPdf(["plain", "polar", "radar"]);
    const [plain, polar, radar] = sent.specs as { polar?: Record<string, unknown> }[];
    expect(plain.polar).toBeUndefined();
    expect(polar.polar).toMatchObject({ theta_direction: "cw", theta_zero_deg: 90, theta_unit: "rad", theta_label_unit: "rad" });
    expect(polar.polar?.radar).toBeUndefined();
    expect((radar.polar?.radar as { names: string[] }).names).toEqual(["n", "e", "s", "w"]);
  });

  it("a saved statistics figure is refused with the reason, not written as an XY plot", async () => {
    useApp.setState({ editableFigures: [fig("stat", { statMode: true })] });
    await expect(exportSavedFiguresPdf(["stat"])).rejects.toThrow(/statistics figure: open it and use Export figure/);
    expect(sent.specs).toEqual([]);
  });
});
