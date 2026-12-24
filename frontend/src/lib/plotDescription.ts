// The canvas plot's text alternative (WCAG 1.1.1): what is drawn, over which
// ranges, and where the numbers can be read.
import type { PlotPayload } from "./plotdata";

/** Series listed by name before the rest are only counted. */
const MAX_LISTED = 6;

function range(values: ArrayLike<number | null | undefined>): string {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const f = (v: number) => String(Number(v.toPrecision(4)));
  return lo > hi ? "no values" : `${f(lo)} to ${f(hi)}`;
}

export function describePlot(payload: PlotPayload | null, hidden?: boolean[]): string {
  if (!payload) return "Nothing is plotted.";
  const [x = [], ...ys] = payload.data;
  const shown = payload.series.flatMap((s, i) =>
    s.muted || hidden?.[i] || !ys[i] ? [] : [`${s.label}${s.unit ? ` (${s.unit})` : ""}, ${range(ys[i]!)}`],
  );
  const more = shown.length > MAX_LISTED ? `; and ${shown.length - MAX_LISTED} more` : "";
  const unit = payload.xUnit ? ` ${payload.xUnit}` : "";
  return [
    `${shown.length} series over ${x.length} points.`,
    payload.xCategories ? `X: ${payload.xCategories.length} categories.` : `X from ${range(x)}${unit}.`,
    shown.length ? `${shown.slice(0, MAX_LISTED).join("; ")}${more}.` : "",
    "The numbers are in the worksheet (command: Show worksheet).",
  ].filter(Boolean).join(" ");
}
