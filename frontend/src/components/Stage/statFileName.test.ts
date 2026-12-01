// Wave 34 stat-look34 (U3): a ridgeline's or marginal's export file name is the kind and the column names.
import { describe, expect, it } from "vitest";

import { dist2ExportSpec } from "./statDist2Draw";
import { fileSafe, statFileName } from "./statFileName";
import type { MarginalDraw } from "./statRenderMarginal";
import type { RidgelineDraw } from "./statRenderRidgeline";

describe("statFileName", () => {
  it("drops the unit group and every unsafe character", () => {
    expect(statFileName("ridgeline", "Measured val (a.u.)")).toBe("ridgeline_Measured_val");
    expect(fileSafe(`a/b${String.fromCharCode(92)}c:d*e?f"g<h>i|j`)).toBe("a_b_c_d_e_f_g_h_i_j");
    expect(fileSafe("Ångström run")).toBe("Angstrom_run");
    expect(fileSafe("../..")).toBe("");
    expect(statFileName("ridgeline", "(a.u.)")).toBe("ridgeline_a.u");
    expect(statFileName("ridgeline", "")).toBe("ridgeline");
  });
  it("names a ridgeline and a marginal export from the draw's column names", () => {
    const ridge = { mode: "ridgeline", groups: [[1]], labels: ["g"], valueLabel: "Measured val (a.u.)", overlap: 1, bw: "scott", wire: {} } as unknown as RidgelineDraw;
    expect(dist2ExportSpec(ridge, "fd", "png")!.filename).toBe("ridgeline_Measured_val");
    const marg = { mode: "marginal", wire: { kind: "histogram", x: [1], y: [2] }, xLabel: "Field (Oe)", yLabel: "Moment / emu", enc: {} } as unknown as MarginalDraw;
    expect(dist2ExportSpec(marg, "fd", "png")!.filename).toBe("marginal_Moment_emu_vs_Field");
  });
});
