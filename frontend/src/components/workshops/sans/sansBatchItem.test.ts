// One worksheet of the small-angle batch: columns by name, unit and slit checks, the row it returns. The routes are mocked.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { GUINIER_BATCH_HEADERS, sansBatchItem, type SansBatchSettings } from "./sansBatchItem";

const { guinierMock, powerMock } = vi.hoisted(() => ({ guinierMock: vi.fn(), powerMock: vi.fn() }));
vi.mock("../../../lib/api/sans", () => ({ sansGuinier: guinierMock, sansPowerLaw: powerMock }));

const sheet = (units: string, extra: Record<string, unknown> = {}): Dataset => ({
  id: "a", name: "a",
  data: { time: [0.01, 0.02, 0.03, 0.04], values: [[10, 1, 0], [9, 1, 0], [8, 1, 0], [7, 1, 0]], labels: ["I", "Idev", "dQl"], units: ["", "", ""], metadata: { x_column_name: "Q", x_column_unit: units, ...extra } },
});
const S: SansBatchSettings = { mode: "guinier", qName: "Q", iName: "I", diName: "Idev", dqlName: null, dqName: null, qUnit: "1/A", form: "sphere", auto: true, qMin: null, qMax: null, nFixed: null, bgMode: "fit", bgValue: null };

beforeEach(() => {
  guinierMock.mockReset();
  guinierMock.mockResolvedValue({ size: 30, size_err: 0.5, i0: 100, i0_err: 1, q_first: 0.01, q_last: 0.04, qsize_max: 0.9, n_points: 4, warnings: ["w"], notes: ["n"] });
});

describe("sansBatchItem", () => {
  it("reads the columns by name and returns the row with its warnings", async () => {
    const out = await sansBatchItem(sheet("Å⁻¹"), S);
    expect(guinierMock).toHaveBeenCalledWith(expect.objectContaining({ q: [0.01, 0.02, 0.03, 0.04], i: [10, 9, 8, 7], di: [1, 1, 1, 1], form: "sphere", auto: true }));
    expect(out.values).toEqual([30, 0.5, 100, 1, 0.01, 0.04, 0.9, 4]);
    expect(out.values.length).toBe(GUINIER_BATCH_HEADERS.length);
    expect(out.warnings).toEqual(["w", "n"]);
  });
  it("fails a worksheet whose Q unit is known and differs, or whose column is missing", async () => {
    await expect(sansBatchItem(sheet("nm⁻¹"), S)).rejects.toThrow(/1\/nm but the batch is set to 1\/Å/);
    await expect(sansBatchItem(sheet("Å⁻¹"), { ...S, iName: "Counts" })).rejects.toThrow(/No column named "Counts"/);
    expect(guinierMock).not.toHaveBeenCalled();
  });
  it("sends the slit width so the route can refuse a slit-smeared worksheet", async () => {
    const ds = sheet("Å⁻¹");
    ds.data.values.forEach((r) => { r[2] = 0.117; });
    await sansBatchItem(ds, { ...S, dqlName: "dQl" });
    expect(guinierMock).toHaveBeenCalledWith(expect.objectContaining({ slit_length: 0.117 }));
  });
  it("finds the worksheet's own dQl column when the panel's worksheet has none: Guinier is refused, the power law is smeared", async () => {
    const ds = sheet("Å⁻¹");
    ds.data.values.forEach((r) => { r[2] = 0.117; });
    guinierMock.mockImplementation(async (b: { slit_length?: number }) => {
      if (b.slit_length !== undefined) throw new Error("These data are slit smeared");
      return { size: 30, size_err: 0.5, i0: 100, i0_err: 1, q_first: 0.01, q_last: 0.04, qsize_max: 0.9, n_points: 4, warnings: [], notes: [] };
    });
    await expect(sansBatchItem(ds, S)).rejects.toThrow(/slit smeared/);
    powerMock.mockResolvedValue({ exponent: 3, exponent_err: 0.1, constant: 1, background: 0, q_first: 0.01, q_last: 0.04, n_points: 4, warnings: [] });
    await sansBatchItem(ds, { ...S, mode: "power" });
    expect(powerMock).toHaveBeenCalledWith(expect.objectContaining({ slit_length: 0.117 }));
  });
  it("keeps 'none' picked by hand as the slit column: the worksheet's own dQl is not used", async () => {
    const ds = sheet("Å⁻¹");
    ds.data.values.forEach((r) => { r[2] = 0.117; });
    powerMock.mockReset();
    powerMock.mockResolvedValue({ exponent: 3, exponent_err: 0.1, constant: 1, background: 0, q_first: 0.01, q_last: 0.04, n_points: 4, warnings: [] });
    await sansBatchItem(ds, { ...S, mode: "power", slitOff: true });
    expect(powerMock).toHaveBeenCalledWith(expect.objectContaining({ slit_length: undefined }));
  });
});
