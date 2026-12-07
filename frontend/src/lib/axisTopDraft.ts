// A typed From / To for the top X axis (item 54). The top axis is a linear map of the bottom one (`top = factor * x + shift`, lib/axisTop.ts), so
// "the top axis runs from A to B" is a statement about that map once the bottom axis' own limits are typed: factor and shift are solved from
// the two pairs. Nothing new is saved -- the map (factor, shift) is what the file keeps, so every reader draws the same axis, and zoom and pan keep
// both scales moving together. On a log bottom axis the map is a plain factor, which fixes the ratio of the two limits.

export interface TopFitInput {
  topFrom: string;
  topTo: string;
  /** The bottom axis' typed limits (the Axis popup's X From and To). */
  from: string;
  to: string;
  scale: string;
}

const num = (s: string): number | null => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));

/** The `[factor, shift]` a typed top range asks for, `null` when none is typed, or the reason it cannot be placed. */
export function topRangeFit(d: TopFitInput): [number, number] | null | string {
  const typed = [d.topFrom, d.topTo].map((s) => s.trim() !== "");
  if (!typed[0] && !typed[1]) return null;
  const [tFrom, tTo, bFrom, bTo] = [num(d.topFrom), num(d.topTo), num(d.from), num(d.to)];
  if (tFrom === null || tTo === null) return "Type both From and To for the top axis, as numbers.";
  if (bFrom === null || bTo === null) return "A typed top range needs the bottom X axis' From and To typed too: they say where the top range lands.";
  if (d.scale !== "linear" && d.scale !== "log") return "A typed top range needs a linear or log X axis.";
  if (bFrom === bTo || tFrom === tTo) return "The top axis' From and To must differ, and so must X's.";
  if (d.scale === "log") {
    if (!(tFrom > 0 && tTo > 0 && bFrom > 0 && bTo > 0)) return "On a log X axis the top range needs values above 0.";
    const ratio = Math.log(tTo / tFrom) / Math.log(bTo / bFrom);
    if (Math.abs(ratio - 1) > 1e-6) return "On a log X axis the top range must span the same ratio as X (To / From of the top = To / From of X).";
    return [tFrom / bFrom, 0];
  }
  const factor = (tTo - tFrom) / (bTo - bFrom);
  return [factor, tFrom - factor * bFrom];
}
