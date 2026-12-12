// The Axis popup's Y2 tab for a box / violin plot (F-986): the right axis' columns, range, step and title as one text draft,
// validated and committed as ONE write to the SAME `StatPicks.dist2Extra` keys the tray control writes (`StatRightAxisControls`),
// so the popup and the tray are two views of one state. Pure; the popup is the only importer (lazy chunk).

import type { Dist2Extra } from "./statDist2Extra";
import type { RightAxisPicks } from "./statRightAxis";

export interface RightDraft {
  cols: number[];
  from: string;
  to: string;
  step: string;
  title: string;
}

const MAX_TICKS = 400;

/** The draft a popup shows for the saved picks. */
export function rightDraftOf(e: RightAxisPicks | undefined): RightDraft {
  const num = (v: number | undefined) => (v === undefined ? "" : String(Number(v.toPrecision(12))));
  return { cols: [...(e?.rightCols ?? [])], from: num(e?.rightRange?.[0]), to: num(e?.rightRange?.[1]), step: num(e?.rightStep), title: e?.rightTitle ?? "" };
}

const parse = (t: string): number | null => (t.trim() === "" ? null : Number(t));

/** Why the draft cannot be applied (empty: it can). A range needs both ends; a step needs the range. */
export function rightDraftErrors(d: RightDraft): string[] {
  if (d.cols.length === 0) return [];
  const [lo, hi, st] = [parse(d.from), parse(d.to), parse(d.step)];
  const out: string[] = [];
  if ((lo === null) !== (hi === null)) out.push("Y2 (right) axis: give both From and To, or neither.");
  else if (lo !== null && hi !== null && (!Number.isFinite(lo) || !Number.isFinite(hi))) out.push("Y2 (right) axis: From and To must be numbers.");
  else if (lo !== null && hi !== null && !(lo < hi)) out.push("Y2 (right) axis: To must be above From.");
  if (st !== null && !(Number.isFinite(st) && st > 0)) out.push("Y2 (right) axis: the step must be a number greater than 0.");
  else if (st !== null && lo === null) out.push("Y2 (right) axis: a step needs both From and To.");
  else if (st !== null && lo !== null && hi !== null && Number.isFinite(lo) && Number.isFinite(hi) && (hi - lo) / st > MAX_TICKS) out.push(`Y2 (right) axis: that step makes more than ${MAX_TICKS} ticks.`);
  return out;
}

/** The `setDist2Extra` patch of a valid draft: no column on the right clears every key, as the tray does. */
export function rightDraftPatch(d: RightDraft): Partial<Dist2Extra> {
  if (d.cols.length === 0) return { rightCols: undefined, rightRange: undefined, rightStep: undefined, rightTitle: undefined };
  const [lo, hi, st] = [parse(d.from), parse(d.to), parse(d.step)];
  return {
    rightCols: [...d.cols].sort((a, b) => a - b),
    rightRange: lo !== null && hi !== null ? [lo, hi] : undefined,
    rightStep: lo !== null && hi !== null && st !== null ? st : undefined,
    rightTitle: d.title.trim() ? d.title : undefined,
  };
}
