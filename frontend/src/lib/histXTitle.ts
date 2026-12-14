// The X title of a histogram of SEVERAL columns: the quantity they share, never the first column's name alone (it binned them all).
// One rule for the canvas and the export (the export request carries the screen's own label, `useStatStage`): the columns' shared
// name and unit when they all have the same ("Thickness (nm)"); else the unit alone when they share one ("Value (nm)"); else "Value".
// A title the user set always wins (`statAxisLabels.titledLabels`, applied after this).

import { displayUnit } from "./unitDisplay";

export function histXTitle(series: readonly { label: string; unit?: string }[]): string | undefined {
  if (series.length < 2) return undefined;
  const names = new Set(series.map((s) => s.label));
  const units = new Set(series.map((s) => s.unit ?? ""));
  const unit = units.size === 1 ? [...units][0] : "";
  const name = names.size === 1 ? series[0].label : "Value";
  return unit ? `${name} (${displayUnit(unit)})` : name;
}
