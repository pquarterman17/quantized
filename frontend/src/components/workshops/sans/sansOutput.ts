// Small-angle scattering window: the worksheet "Add to Library" writes (pure). The curve that
// is drawn in the window, as numbers: the transformed data, the fit evaluated at every point, and
// for Guinier a column saying which points were in the range, so the figure can be rebuilt and exported.

import type { DataStruct } from "../../../lib/types";
import { guinierYLabel, guinierYOf } from "./sansPlots";
import { qLabel, type QUnit } from "./sansInput";
import type { SansRun } from "./useSans";

export function sansOutput(run: SansRun, sourceName: string, unit: QUnit, iUnit: string): { name: string; data: DataStruct } {
  const { q, i } = run.data;
  if (run.mode === "guinier") {
    const r = run.res;
    const used = new Set(r.used_indices);
    const order = q.map((_, k) => k).filter((k) => q[k]! > 0 && i[k]! > 0).sort((a, b) => q[a]! - q[b]!);
    const yl = guinierYLabel(r.form);
    return {
      name: `${sourceName} (Guinier ${r.form})`,
      data: {
        time: order.map((k) => q[k]! * q[k]!),
        values: order.map((k) => [guinierYOf(r.form, q[k]!, i[k]!), r.intercept + r.slope * q[k]! * q[k]!, used.has(k) ? 1 : 0]),
        labels: [yl, `${yl} (Guinier line)`, "in fitted range"],
        units: ["", "", ""],
        metadata: {
          x_column_name: `Q² (${qLabel(unit).replace("¹", "²")})`, x_column_unit: "",
          guinier: { form: r.form, size: r.size, size_err: r.size_err, i0: r.i0, i0_err: r.i0_err, q_first: r.q_first, q_last: r.q_last, qsize_max: r.qsize_max, n_points: r.n_points },
        },
      },
    };
  }
  if (run.mode === "power") {
    const r = run.res;
    const order = q.map((_, k) => k).filter((k) => q[k]! > 0).sort((a, b) => q[a]! - q[b]!);
    return {
      name: `${sourceName} (power law)`,
      data: {
        time: order.map((k) => q[k]!),
        values: order.map((k) => [i[k]!, r.constant * q[k]! ** -r.exponent + r.background]),
        labels: ["I", "P·Q^-n + B"],
        units: [iUnit, iUnit],
        metadata: {
          x_column_name: "Q", x_column_unit: qLabel(unit),
          power_law: { exponent: r.exponent, exponent_err: r.exponent_err, constant: r.constant, background: r.background, q_first: r.q_first, q_last: r.q_last },
        },
      },
    };
  }
  const r = run.res;
  const withErr = r.y_err !== null && r.y_err !== undefined;
  return {
    name: `${sourceName} (${r.name})`,
    data: {
      time: r.x,
      values: r.y.map((y, k) => (withErr ? [y, r.y_err![k]!] : [y])),
      labels: withErr ? [r.y_label, `${r.y_label} error`] : [r.y_label],
      units: withErr ? ["", ""] : [""],
      metadata: { x_column_name: r.x_label, x_column_unit: "" },
    },
  };
}
