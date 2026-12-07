// A typed From / To for the top X axis (item 54). The top axis is a linear map of the bottom one (`top = factor * x + shift`, lib/axisTop.ts).
// With the bottom axis' own limits typed, "the top axis runs from A to B" is solved NOW into factor and shift from the two pairs (nothing new is
// saved, so every reader draws the same axis). With the bottom axis autoscaled there is nothing to solve against, so the typed From / To are kept as
// they are (`TopAxis.from` / `to`) and each renderer resolves them against the bottom range it draws (lib/axisTopRange.ts). On a log bottom axis the
// map is a plain factor, which fixes the ratio of the two limits, so it needs the bottom limits typed.

export interface TopFitInput {
  topFrom: string;
  topTo: string;
  /** The bottom axis' typed limits (the Axis popup's X From and To). */
  from: string;
  to: string;
  scale: string;
  /** Curves are drawn against the top axis: their positions need a fixed bottom range. */
  own?: boolean;
}

const num = (s: string): number | null => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));

/** The `[factor, shift]` a typed top range asks for (bottom limits typed), `{ from, to }` to keep when the bottom axis autoscales, `null` when none is
 *  typed, or the reason it cannot be placed. */
export function topRangeFit(d: TopFitInput): [number, number] | { from: number; to: number } | null | string {
  const typed = [d.topFrom, d.topTo].map((s) => s.trim() !== "");
  if (!typed[0] && !typed[1]) return null;
  const [tFrom, tTo, bFrom, bTo] = [num(d.topFrom), num(d.topTo), num(d.from), num(d.to)];
  if (tFrom === null || tTo === null) return "Type both From and To for the top axis, as numbers.";
  if (d.scale !== "linear" && d.scale !== "log") return "A typed top range needs a linear or log X axis.";
  if (tFrom === tTo) return "The top axis' From and To must differ.";
  if (bFrom === null || bTo === null) {
    if (d.scale === "log") return "On a log X axis a typed top range needs the bottom X axis' From and To typed too.";
    if (d.own) return "Curves drawn against the top axis need the bottom X axis' From and To typed: they say where the top range lands.";
    return { from: tFrom, to: tTo }; // each renderer resolves it against the bottom range it draws
  }
  if (bFrom === bTo) return "The bottom X axis' From and To must differ.";
  if (d.scale === "log") {
    if (!(tFrom > 0 && tTo > 0 && bFrom > 0 && bTo > 0)) return "On a log X axis the top range needs values above 0.";
    const ratio = Math.log(tTo / tFrom) / Math.log(bTo / bFrom);
    if (Math.abs(ratio - 1) > 1e-6) return "On a log X axis the top range must span the same ratio as X (To / From of the top = To / From of X).";
    return [tFrom / bFrom, 0];
  }
  const factor = (tTo - tFrom) / (bTo - bFrom);
  return [factor, tFrom - factor * bFrom];
}
