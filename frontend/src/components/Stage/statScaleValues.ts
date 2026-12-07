// The values a box, strip or bar plot could draw, for a log axis: its lower end is the smallest of them above zero
// (`statAxisPaint.axisDomain`), and the ones at or below zero are counted in the plot's note (`statScaleNote`).

import type { BoxStat } from "../../lib/statstage";
import { barErrorHalf, notchExtents, summaryExtents, type drawMarks } from "./statDrawMarks";
import type { StatDrawData } from "./statRender";

type Marks = ReturnType<typeof drawMarks>;

/** Every value a box plot places: the box, the whiskers, the fliers and the summary marker with its error bar. */
export function boxDrawn(boxes: readonly BoxStat[], m: Marks): number[] {
  return boxes.flatMap((b) => [b.whislo, b.q1, b.median, b.q3, b.whishi, ...b.fliers, ...summaryExtents(b, m), ...notchExtents(b, m)]);
}

/** Every value a strip plot places: its points and the summary marker with its error bar. */
export function stripDrawn(d: Extract<StatDrawData, { mode: "strip" }>, m: Marks): number[] {
  return [...d.points.flatMap((g) => g.points.map((p) => p.value)), ...d.boxes.flatMap((b) => summaryExtents(b, m))];
}

/** Every value a bar chart places: each bar's top and its error bar's ends. */
export function barDrawn(d: Extract<StatDrawData, { mode: "bar" }>, m: Marks): number[] {
  return d.data.groups.flatMap((g) => g.series.flatMap((s) => {
    const half = barErrorHalf(d, s, m);
    return [s.mean, s.mean + (Number.isFinite(half) ? half : 0), s.mean - (Number.isFinite(half) ? half : 0)];
  })).filter((v) => Number.isFinite(v));
}
