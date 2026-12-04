// Set sampling interval... (audit rows C64, W6): the first X, the step, the unit and a name of the sheet's X column, written into the
// stored X (store/samplingInterval.ts). A sheet with an X column of its own takes the interval on that column only: a Y column's own
// interval would not replace it, and the dialog says so instead of ignoring it silently.

import { hasOwnX, intervalOf } from "../../../lib/samplingInterval";
import type { Dataset } from "../../../lib/types";
import { setSamplingInterval } from "../../../store/samplingInterval";
import { useApp } from "../../../store/useApp";
import { askParams } from "../../overlays/ParamDialog";

export async function samplingIntervalDialog(ds: Dataset, col: number): Promise<void> {
  if (col >= 0 && hasOwnX(ds)) {
    return void useApp.setState({ status: "sampling interval not set: this worksheet has an X column, which a column's own interval does not replace. Set it from the X column's menu." });
  }
  const now = intervalOf(ds);
  const [t0, t1] = ds.data.time;
  const step = Number.isFinite(t0) && Number.isFinite(t1) && t1 !== t0 ? t1 - t0 : 1;
  const p = await askParams(
    "Set sampling interval",
    [
      { key: "x0", label: "First X", type: "number", default: now?.x0 ?? (Number.isFinite(t0) ? t0 : 1) },
      { key: "dx", label: "Step", type: "number", default: now?.dx ?? step, hint: "not zero" },
      { key: "unit", label: "Unit", type: "text", default: now?.unit ?? String(ds.data.metadata?.["x_column_unit"] ?? ""), placeholder: "s" },
      { key: "name", label: "Name", type: "text", default: now?.name ?? "", placeholder: "Time" },
      ...(now ? [{ key: "remove", label: "Remove the interval (the X values stay)", type: "boolean" as const, default: false }] : []),
    ],
    { confirmLabel: "Set", message: "The X column is written as first X + step x (row number - 1). Rows inserted or deleted keep the interval; sorting or typing over an X value drops it. One undo step." },
  );
  if (!p) return;
  if (p.remove === true) return void setSamplingInterval(ds.id, null);
  setSamplingInterval(ds.id, { x0: Number(p.x0), dx: Number(p.dx), unit: String(p.unit ?? ""), name: String(p.name ?? "") });
}
