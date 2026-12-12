// A right-hand Y axis on the Stat Stage's box and violin plots (ledger F-967). A plot column assigned to the right axis is
// drawn against its own span (`Dist2Extra.rightRange`, else autoscaled over the right-hand columns alone), the others against
// the left; the right axis carries its own ticks and title. The picks are three sparse keys of `StatPicks.dist2Extra`
// (`rightCols`, `rightRange`, `rightTitle`, `rightStep`), the same on screen and in the export (`statRightAxis` painter,
// `box_layout.right` on the request). Pure; lazy like `statDist2Extra`.

import type { BoxStat } from "./statstage";

/** What a box / violin draw carries once some of its groups sit on the right axis (`withRightAxis`): which groups, the axis's
 *  span, step and title, and the groups' stats as they were BEFORE they were mapped onto the left span (a readout reads those). */
export interface RightAxisDraw {
  /** Indices into the draw's groups (`boxes` / `violins`) drawn against the right axis. */
  idx: number[];
  lim: [number, number];
  step?: number;
  title: string;
  /** The box stats of every group in their own (right-hand) units; index-aligned with the draw's groups. */
  trueBoxes: BoxStat[];
}

/** The Dist2Extra fields that carry the picks. */
export interface RightAxisPicks {
  rightCols?: number[];
  rightRange?: [number, number];
  rightStep?: number;
  rightTitle?: string;
}

const MAX_COLS = 200;
const MAX_TITLE = 200;

/** The picks of a saved `dist2Extra`, each kept only when well formed (a malformed range or step is dropped to autoscale). */
export function cleanRightAxis(o: Record<string, unknown>): RightAxisPicks {
  const out: RightAxisPicks = {};
  const cols = o.rightCols;
  if (Array.isArray(cols) && cols.length > 0 && cols.length <= MAX_COLS && cols.every((c) => Number.isInteger(c) && c >= 0)) out.rightCols = (cols as number[]).filter((c, i, all) => all.indexOf(c) === i).sort((a, b) => a - b);
  const r = o.rightRange;
  if (Array.isArray(r) && r.length === 2 && r.every((v) => typeof v === "number" && Number.isFinite(v)) && r[0] < r[1]) out.rightRange = [r[0], r[1]];
  if (out.rightRange && typeof o.rightStep === "number" && Number.isFinite(o.rightStep) && o.rightStep > 0 && (out.rightRange[1] - out.rightRange[0]) / o.rightStep <= 400) out.rightStep = o.rightStep;
  if (typeof o.rightTitle === "string" && o.rightTitle.length <= MAX_TITLE && o.rightTitle.trim()) out.rightTitle = o.rightTitle;
  return out;
}

/** The indices (into the draw's finite groups) of the groups whose column is on the right: group `g` of `groups` is the plotted
 *  column `cols[g]` (the ungrouped, one-box-per-column layout), and a group with no finite value is not in the draw. Nothing
 *  when the groups are not one per column (a "group by" pick, nesting): the assignment is per column and does not apply. */
export function rightGroupIdx(groups: readonly { values: readonly number[] }[], cols: readonly number[], rightCols: readonly number[] | undefined): number[] {
  if (!rightCols?.length || groups.length !== cols.length) return [];
  const out: number[] = [];
  let k = 0;
  groups.forEach((g, i) => {
    if (g.values.length === 0) return;
    if (rightCols.includes(cols[i])) out.push(k);
    k++;
  });
  return out;
}

/** `v` (in the right axis' units over `from`) mapped onto the left axis' span `to`: the affine map every statistic commutes with. */
export const mapSpan = (v: number, from: readonly [number, number], to: readonly [number, number]): number => to[0] + ((v - from[0]) * (to[1] - to[0])) / (from[1] - from[0]);

/** The ticks of the right axis: `step` apart from its first end, else `nice` (the painter's own). */
export function rightTicks(lim: readonly [number, number], step: number | undefined, nice: (lo: number, hi: number) => number[]): number[] {
  if (!step) return nice(lim[0], lim[1]);
  const out: number[] = [];
  for (let k = 0; lim[0] + k * step <= lim[1] + step * 1e-9 && k < 400; k++) out.push(Number((lim[0] + k * step).toPrecision(12)));
  return out;
}
