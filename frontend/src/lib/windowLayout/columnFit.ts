// A usable height for a window that opens into a docked column (walkthrough U1). A newcomer
// normally takes 1/n of its column (restack in ops.ts) and Analysis a fixed 0.65 (shares.ts);
// with Data and Style already open the column then split 143 / 143 / 530 px, and on a short
// desk a newcomer could be left a title bar and no content (Analysis's search list cut to
// one line). Shares are fractions, so the fix needs the column's length in px: the caller
// measures it. Pure: `(prev, next, ref, lengthPx) -> { layout, fits }`; a no-op returns `next`
// itself. A resize the user made afterwards is theirs; this runs only as a window opens or docks.
//
// The rule, in order of preference:
//  1. the newcomer gets at least MIN_COLUMN_WINDOW_PX and no window that already had that much
//     drops under it (a window the user had dragged smaller keeps its size);
//  2. when the column is too short for that, the others give way down to SQUEEZE_FLOOR_PX;
//  3. when even that cannot leave the newcomer its minimum, `fits` is false: the caller floats it
//     (opening) or keeps the user's dock and gives it what is left.

import { stackOf } from "./ops";
import type { Slot, WindowLayoutV1, WindowRef } from "./types";

/** The least height a window opening into a column gets: a title bar, a search field and a few result rows. */
export const MIN_COLUMN_WINDOW_PX = 220;
/** What the windows already in a column are squeezed down to, never below, when it is too short for rule 1:
 *  a title bar and a few rows. */
export const SQUEEZE_FLOOR_PX = 120;

/** The slots whose stack runs top to bottom (the others run across, so a height means nothing). */
const isColumn = (slot: Slot | null): slot is "left" | "right" => slot === "left" || slot === "right";

/** What a TOOL (Curve fit, Peak analyzer...) the user opens into a column is given: its results table and
 *  parameter list need far more than a search list does, and the windows beside it (Style, Data, Analysis)
 *  keep a title bar and a row or two until the user drags a splitter. Session only: shares are not
 *  re-applied on load, so a saved layout is untouched. */
export const TOOL_OPEN_PX = 340;
export const TOOL_OPEN_FLOOR_PX = 64;
/** ...and, on a tall desk, this share of the column (a 1600x900 desk gave Curve fit 470 px under Style: its Results table was cut off). */
export const TOOL_OPEN_SHARE = 0.7;

export interface ToolRoom {
  px: number;
  floorPx: number;
  /** The least share of the column the tool is given when that is more than `px`. */
  share?: number;
}

export interface ColumnFit {
  layout: WindowLayoutV1;
  /** False when even the others at their floors cannot leave `ref` its minimum. */
  fits: boolean;
}

/** `next` is `prev` after `ref` opened or docked into a left/right column `lengthPx` long. */
export function fitMinHeight(prev: WindowLayoutV1, next: WindowLayoutV1, ref: WindowRef, lengthPx: number, toolRoom?: ToolRoom): ColumnFit {
  const slot = next.placements[ref]?.slot ?? null;
  const same = { layout: next, fits: true };
  if (!isColumn(slot) || !(lengthPx > 0) || !Number.isFinite(lengthPx)) return same;
  const others = stackOf(next, slot).filter((r) => r !== ref);
  if (!others.length) return same;

  const px = (r: WindowRef) => (next.placements[r]?.share ?? 0) * lengthPx;
  // What each other window had before the newcomer: its floor is that, up to the cap.
  const had = (r: WindowRef) => {
    const p = prev.placements[r];
    return p?.open && p.slot === slot ? p.share * lengthPx : px(r);
  };
  const floorsAt = (cap: number) => others.map((r) => Math.min(cap, had(r)));
  const wanted = toolRoom ? Math.max(toolRoom.px, (toolRoom.share ?? 0) * lengthPx) : MIN_COLUMN_WINDOW_PX;
  let floors = toolRoom ? floorsAt(toolRoom.floorPx) : floorsAt(MIN_COLUMN_WINDOW_PX);
  if (!toolRoom && lengthPx - floors.reduce((a, b) => a + b, 0) < MIN_COLUMN_WINDOW_PX) floors = floorsAt(SQUEEZE_FLOOR_PX);
  const room = lengthPx - floors.reduce((a, b) => a + b, 0); // the most `ref` can have, every other at its floor
  const own = px(ref);
  if (own >= wanted - 0.5 && others.every((r, i) => px(r) >= floors[i] - 0.5)) return same;

  const mine = Math.max(0, Math.min(Math.max(wanted, own), room));
  // Spread the rest over the others in proportion to what they have, pinning any that would fall under its floor.
  const target = others.map(px);
  const pinned = new Set<number>();
  for (let pass = 0; pass <= others.length; pass++) {
    const free = others.map((_, i) => i).filter((i) => !pinned.has(i));
    const freeCur = free.reduce((a, i) => a + px(others[i]), 0);
    const pinnedPx = [...pinned].reduce((a, i) => a + floors[i], 0);
    const scale = freeCur > 0 ? (lengthPx - mine - pinnedPx) / freeCur : 0;
    let again = false;
    for (const i of free) {
      target[i] = px(others[i]) * scale;
      if (target[i] < floors[i]) {
        pinned.add(i);
        again = true;
      }
    }
    if (!again) break;
  }
  for (const i of pinned) target[i] = floors[i];

  const placements: WindowLayoutV1["placements"] = { ...next.placements, [ref]: { ...next.placements[ref]!, share: mine / lengthPx } };
  others.forEach((r, i) => (placements[r] = { ...next.placements[r]!, share: target[i] / lengthPx }));
  // Shares of a slot sum to 1 (a layout invariant): absorb rounding error in the newcomer.
  const sum = [ref, ...others].reduce((a, r) => a + placements[r]!.share, 0);
  placements[ref] = { ...placements[ref]!, share: placements[ref]!.share + (1 - sum) };
  return { layout: { ...next, placements }, fits: room >= MIN_COLUMN_WINDOW_PX };
}
