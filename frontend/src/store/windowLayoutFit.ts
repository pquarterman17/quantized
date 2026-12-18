// The DOM half of lib/windowLayout/columnFit.ts (walkthrough U1): a docked column's length in px is only
// known on screen, so the actions that open or dock a window into a column measure it here and hand it to
// the pure fit. Where nothing is measured (no desk mounted, a test without layout) the layout is unchanged.

import { fitMinHeight, TOOL_OPEN_FLOOR_PX, TOOL_OPEN_PX, TOOL_OPEN_SHARE } from "../lib/windowLayout/columnFit";
import { float } from "../lib/windowLayout/ops";
import type { WindowLayoutV1, WindowRef } from "../lib/windowLayout/types";

/** The px a left/right dock column is long: the desk's height (both columns run its full height). */
function columnLength(): number {
  return document.querySelector(".qzk-wl-desk")?.getBoundingClientRect().height ?? 0;
}

/** `next` (a layout in which `ref` has just opened or docked) with `ref` given a usable height. With
 *  `floatIfCrushed`, a window the column cannot give its minimum even by squeezing every other one to its
 *  floor floats instead, from `prev` (opened where it would otherwise be crushed, the existing pattern for
 *  a slot that would be hidden); an explicit dock keeps the user's choice and gets what is left. */
export function fitOpened(prev: WindowLayoutV1, next: WindowLayoutV1, ref: WindowRef, floatIfCrushed: boolean): WindowLayoutV1 {
  if (typeof document === "undefined") return next;
  const toolRoom = ref.startsWith("tool:") ? { px: TOOL_OPEN_PX, floorPx: TOOL_OPEN_FLOOR_PX, share: TOOL_OPEN_SHARE } : undefined;
  const fit = fitMinHeight(prev, next, ref, columnLength(), toolRoom);
  return !fit.fits && floatIfCrushed ? float(prev, ref) : fit.layout;
}
