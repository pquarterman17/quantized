// The map set's two typed fields as small dialogs, for the More menu: a menu row cannot hold an input.

import { limFieldText, parseLimFields } from "../lib/axisLimFields";
import { mapViewFor } from "../lib/mapView";
import { askParams } from "./paramDialog";
import { useApp } from "./useApp";

export async function askColorLimits(datasetId: string | null): Promise<void> {
  const now = mapViewFor(useApp.getState().mapViews, datasetId).colorLimits;
  const got = await askParams(
    "Color limits",
    (["Minimum", "Maximum"] as const).map((label, side) => ({ key: label, label, type: "text" as const, default: limFieldText(now, side as 0 | 1), placeholder: "auto" })),
    { confirmLabel: "Apply", message: "A blank side is automatic." },
  );
  if (!got) return;
  const next = parseLimFields(String(got.Minimum), String(got.Maximum));
  if (next === undefined) useApp.getState().setStatus("Color limits: type numbers, with the minimum below the maximum", "warn");
  else useApp.getState().setMapColorLimits(datasetId, next);
}

export async function askCutWidth(width: number, set: (width: number) => void): Promise<void> {
  const got = await askParams("Cut width", [{ key: "width", label: "Width", type: "number", default: width }], { confirmLabel: "Apply" });
  if (got) set(Math.max(0, Number(got.width) || 0));
}
