// The axis of an exported analysis overlay (lib/figureSpecOverlays.ts): the axis of the curve it was computed on.
//
// The request names a right-axis curve by its column in `y2_keys` and an extra axis' curves in `y_axes[].keys`; an overlay
// is one more column (`lineKeys[i]`) bound to channel `of[i]`, so it joins the list that holds its channel -- the very
// lists the curve itself is drawn from, never a second copy of the assignment. The canvas does the same from the plotted
// series' own axis (lib/overlayAxis.ts). Pure.

import type { FigureSpec } from "./api/figures";

/** `spec`'s axis lists with each overlay column that follows a channel added next to it; `of[i]` is the channel
 *  (spec column) overlay `i` follows, undefined = none (it stays on Y1). An empty object when nothing changes. */
export function overlayAxisFields(
  spec: Pick<FigureSpec, "y2_keys" | "y_axes">,
  lineKeys: readonly number[],
  of: readonly (number | undefined)[],
): Pick<FigureSpec, "y2_keys" | "y_axes"> {
  const follow = (keys: readonly (number | string)[]): number[] => lineKeys.filter((_, i) => of[i] !== undefined && keys.includes(of[i]!));
  const y2 = follow(spec.y2_keys ?? []);
  const axes = spec.y_axes?.map((a) => ({ ...a, keys: [...a.keys, ...follow(a.keys)] }));
  return {
    ...(y2.length ? { y2_keys: [...spec.y2_keys!, ...y2] } : {}),
    ...(axes?.some((a, i) => a.keys.length !== spec.y_axes![i]!.keys.length) ? { y_axes: axes } : {}),
  };
}
