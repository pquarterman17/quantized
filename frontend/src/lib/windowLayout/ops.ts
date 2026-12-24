// Pure layout operations (WORKSPACE_LAYOUT_PLAN, "Layout model"). Every one
// is `(layout, ...) -> layout`: no React, no store, no DOM, never a mutation of
// its input. A no-op returns the SAME object, so a store setter can skip a
// write. Lazy-loaded (not in the eager bundle): only the layout host and the
// slice's async actions import it.
//
// Invariants every op keeps (checked by `checkInvariants` in the tests):
// - a slot's OPEN windows have orders 0..n-1 and shares summing to 1;
// - `z` holds exactly the open floating windows, each once (back -> front);
// - a docked window's `lastSlot` is its slot (so float -> Dock returns it).

import { defaultSlotOf, isRightDockedTool, kindOf } from "./refs";
import { SLOTS, type CentreMode, type Placement, type Slot, type WindowLayoutV1, type WindowRef } from "./types";

type Placements = WindowLayoutV1["placements"];

export function emptyLayout(): WindowLayoutV1 {
  return {
    v: 1,
    placements: {},
    z: [],
    edges: { left: 0, right: 0, bottom: 0 },
    centre: "row",
    data: { pinned: null, follow: "plot" },
  };
}

/** Every placement, as typed entries. */
export function placementEntries(layout: WindowLayoutV1): [WindowRef, Placement][] {
  return Object.entries(layout.placements) as [WindowRef, Placement][];
}

/** The open windows docked in `slot`, first to last. Ties (only possible in
 *  hand-built input) break by ref so the result is deterministic. */
export function stackOf(layout: WindowLayoutV1, slot: Slot): WindowRef[] {
  return placementEntries(layout)
    .filter(([, p]) => p.open && p.slot === slot)
    .sort(([ra, a], [rb, b]) => a.order - b.order || (ra < rb ? -1 : ra > rb ? 1 : 0))
    .map(([r]) => r);
}

/** Would `ref`, docked in `slot`, sit in that dock's tab group? Plots, stacked windows and the centre never do. */
function isTab(placements: Placements, slot: Slot, ref: WindowRef): boolean {
  return slot !== "centre" && kindOf(ref) !== "plot" && !placements[ref]?.stacked;
}

/** The windows of an edge dock that share it as tabs (everything but plots and stacked ones); none in the centre. */
export function tabsOf(layout: WindowLayoutV1, slot: Slot): WindowRef[] {
  return stackOf(layout, slot).filter((r) => isTab(layout.placements, slot, r));
}

/** The front tab of `slot`, or null when it holds no tabbable window. */
export function activeTab(layout: WindowLayoutV1, slot: Slot): WindowRef | null {
  const tabs = tabsOf(layout, slot);
  const want = layout.tabs?.[slot];
  return want !== undefined && tabs.includes(want) ? want : (tabs[0] ?? null);
}

/** Bring a docked window's tab to the front. A no-op unless it is hidden behind another tab. */
export function activate(layout: WindowLayoutV1, ref: WindowRef): WindowLayoutV1 {
  const p = layout.placements[ref];
  if (!p?.open || p.slot === null || !isTab(layout.placements, p.slot, ref) || activeTab(layout, p.slot) === ref) return layout;
  return { ...layout, tabs: { ...layout.tabs, [p.slot]: ref } };
}

/** Open in an edge dock, but behind another tab. */
export function isBehindTab(layout: WindowLayoutV1 | null | undefined, ref: WindowRef): boolean {
  const slot = layout?.placements[ref]?.open ? layout.placements[ref]!.slot : null;
  return !!layout && slot !== null && isTab(layout.placements, slot, ref) && activeTab(layout, slot) !== ref;
}

export function isOpen(layout: WindowLayoutV1, ref: WindowRef): boolean {
  return layout.placements[ref]?.open === true;
}

/** A window that was never placed: closed, remembering its default slot. */
function placementOf(layout: WindowLayoutV1, ref: WindowRef): Placement {
  return layout.placements[ref] ?? { slot: null, order: 0, share: 1, lastSlot: defaultSlotOf(ref), open: false };
}

/** `refs`' shares, renormalised to `sum`: `newcomer` takes 1/n and the others
 *  keep their proportions; `equal` gives every one 1/n. */
function divide(prev: (r: WindowRef) => number, refs: WindowRef[], sum: number, newcomer?: WindowRef, equal = false): number[] {
  const n = refs.length;
  if (equal) return refs.map(() => sum / n);
  const others = refs.filter((r) => r !== newcomer);
  const base = newcomer !== undefined && refs.includes(newcomer) ? 1 / n : 0;
  const total = others.reduce((a, r) => a + prev(r), 0);
  return refs.map((r) => sum * (r === newcomer ? base : total > 0 ? ((1 - base) * prev(r)) / total : (1 - base) / others.length));
}

/** Rewrite `slot`'s stack as `refs` (in order): orders 0..n-1, shares
 *  renormalised to 1. The tab group holds ONE share however many tabs it has,
 *  so opening a tab never shrinks a plot sharing the edge. `newcomer` takes
 *  its part of its group, or of the edge when it starts a cell of its own. */
function restack(placements: Placements, slot: Slot, refs: WindowRef[], opts: { newcomer?: WindowRef; equal?: boolean } = {}): void {
  if (!refs.length) return;
  const share = (r: WindowRef) => {
    const s = placements[r]?.share ?? 0;
    return Number.isFinite(s) && s > 0 ? s : 0;
  };
  const cells: WindowRef[][] = [];
  let tabs: WindowRef[] | null = null;
  for (const r of refs) {
    if (!isTab(placements, slot, r)) cells.push([r]);
    else if (tabs) tabs.push(r);
    else cells.push((tabs = [r]));
  }
  const cellOf = (r: WindowRef) => cells.find((c) => c[0] === r)!;
  const heads = cells.map((c) => c[0]);
  // A newcomer alone in its cell takes 1/n of the edge; one joining the tabs leaves the cells as they were.
  const fresh = heads.find((h) => cellOf(h).length === 1 && h === opts.newcomer);
  const cellShares = divide((h) => cellOf(h).reduce((a, r) => a + (r === opts.newcomer ? 0 : share(r)), 0), heads, 1, fresh, opts.equal);
  const shares = new Map<WindowRef, number>();
  cells.forEach((c, i) => divide(share, c, cellShares[i], opts.newcomer, opts.equal).forEach((v, j) => shares.set(c[j], v)));
  refs.forEach((r, order) => {
    placements[r] = { ...placements[r]!, slot, order, share: shares.get(r)!, open: true };
  });
}

/** Before `leaving` go from `stack`, hand their share to a tab that stays, so
 *  the tab cell keeps its size. */
function handOn(placements: Placements, slot: Slot, stack: WindowRef[], leaving: ReadonlySet<WindowRef>): void {
  const tabs = stack.filter((r) => isTab(placements, slot, r));
  const heir = tabs.find((r) => !leaving.has(r));
  if (!heir) return;
  const freed = tabs.filter((r) => leaving.has(r)).reduce((a, r) => a + placements[r]!.share, 0);
  placements[heir] = { ...placements[heir]!, share: placements[heir]!.share + freed };
}

/** Take `ref` out of its current stack (if it is docked and open). */
function unstack(layout: WindowLayoutV1, placements: Placements, ref: WindowRef): void {
  const p = layout.placements[ref];
  if (!p?.open || !p.slot) return;
  const stack = stackOf(layout, p.slot);
  handOn(placements, p.slot, stack, new Set([ref]));
  restack(placements, p.slot, stack.filter((r) => r !== ref));
}

/** Take an edge window out of the tabs into a cell of its own, last on the
 *  edge and half of the tabs' size, or put it back. */
export function setStacked(layout: WindowLayoutV1, ref: WindowRef, stacked: boolean): WindowLayoutV1 {
  const p = layout.placements[ref];
  const slot = p?.open ? p.slot : null;
  if (!p || slot === null || slot === "centre" || kindOf(ref) === "plot" || !!p.stacked === stacked) return layout;
  const placements: Placements = { ...layout.placements };
  if (!stacked) {
    placements[ref] = { ...p, stacked: undefined };
    delete placements[ref]!.stacked;
    return activate({ ...layout, placements }, ref);
  }
  const rest = tabsOf(layout, slot).filter((r) => r !== ref);
  if (!rest.length) return layout;
  const sum = [ref, ...rest].reduce((a, r) => a + placements[r]!.share, 0);
  divide((r) => placements[r]!.share, rest, sum / 2).forEach((share, i) => (placements[rest[i]] = { ...placements[rest[i]]!, share }));
  placements[ref] = { ...p, share: sum / 2, stacked: true };
  [...stackOf(layout, slot).filter((r) => r !== ref), ref].forEach((r, order) => (placements[r] = { ...placements[r]!, order }));
  return { ...layout, placements };
}

/** Dock `ref` into `slot` at `index` (default: the end of the stack). A window
 *  already in that slot is moved, keeping its share; a newcomer takes 1/n. */
export function dock(layout: WindowLayoutV1, ref: WindowRef, slot: Slot, index?: number): WindowLayoutV1 {
  const p = placementOf(layout, ref);
  const already = p.open && p.slot === slot;
  const placements: Placements = { ...layout.placements };
  if (!already) unstack(layout, placements, ref);
  const target = stackOf(layout, slot).filter((r) => r !== ref);
  const at = Math.max(0, Math.min(target.length, Number.isFinite(index) ? Math.trunc(index!) : target.length));
  target.splice(at, 0, ref);
  placements[ref] = { ...p, slot, lastSlot: slot, open: true };
  // Stacked is a choice about one edge: another edge starts as a tab again.
  if ((p.slot ?? p.lastSlot) !== slot) delete placements[ref]!.stacked;
  restack(placements, slot, target, already ? {} : { newcomer: ref });
  const next = { ...layout, placements, z: layout.z.filter((r) => r !== ref) };
  return activate(next, ref);
}

/** Float `ref` (opening it if closed), in front of every other floating window. */
export function float(layout: WindowLayoutV1, ref: WindowRef): WindowLayoutV1 {
  const p = placementOf(layout, ref);
  if (p.open && p.slot === null && layout.z.at(-1) === ref) return layout;
  const placements: Placements = { ...layout.placements };
  unstack(layout, placements, ref);
  placements[ref] = { ...p, slot: null, lastSlot: (p.open ? p.slot : null) ?? p.lastSlot, open: true };
  return { ...layout, placements, z: [...layout.z.filter((r) => r !== ref), ref] };
}

/** A title-bar dock button: docks to `slot`, or, when the window is already
 *  docked there (the button shows pressed), floats it (D2). */
export function toggleDock(layout: WindowLayoutV1, ref: WindowRef, slot: Slot): WindowLayoutV1 {
  const p = layout.placements[ref];
  return p?.open && p.slot === slot ? float(layout, ref) : dock(layout, ref, slot);
}

/** Move a docked window to `index` within its own slot. No-op when floating or closed. */
export function move(layout: WindowLayoutV1, ref: WindowRef, index: number): WindowLayoutV1 {
  const p = layout.placements[ref];
  if (!p?.open || p.slot === null) return layout;
  if (stackOf(layout, p.slot).indexOf(ref) === Math.trunc(index)) return layout;
  return dock(layout, ref, p.slot, index);
}

/** Close a window, keeping its placement (slot, order, share) for reopen. */
export function close(layout: WindowLayoutV1, ref: WindowRef): WindowLayoutV1 {
  const p = layout.placements[ref];
  if (!p?.open) return layout;
  const placements: Placements = { ...layout.placements };
  unstack(layout, placements, ref);
  placements[ref] = { ...p, open: false };
  const next = { ...layout, placements, z: layout.z.filter((r) => r !== ref) };
  // Closing the front tab brings its neighbour forward, not the dock's first window.
  if (p.slot === null || activeTab(layout, p.slot) !== ref) return next;
  const tabs = tabsOf(layout, p.slot);
  const neighbour = tabs[tabs.indexOf(ref) + 1] ?? tabs[tabs.indexOf(ref) - 1];
  return neighbour ? activate(next, neighbour) : next;
}

/** Bring a window to the front: a floating one in z, a docked one as its tab. */
export function focusWindow(layout: WindowLayoutV1, ref: WindowRef): WindowLayoutV1 {
  const p = layout.placements[ref];
  if (p?.open && p.slot !== null) return activate(layout, ref);
  if (!p?.open || layout.z.at(-1) === ref) return layout;
  return { ...layout, z: [...layout.z.filter((r) => r !== ref), ref] };
}

/** Open a window where it was: one window per tool (D7), so an OPEN window is
 *  only focused. A closed one returns to its remembered slot and position (or
 *  floats, if it was floating); one never placed docks to its default slot. */
export function reopen(layout: WindowLayoutV1, ref: WindowRef): WindowLayoutV1 {
  const p = layout.placements[ref];
  if (p?.open) return focusWindow(layout, ref);
  if (!p) return dock(layout, ref, defaultSlotOf(ref));
  return p.slot ? dock(layout, ref, p.slot, p.order) : float(layout, ref);
}

/** Put `front` (in this order) at the head of a slot's stack, keep the slot's
 *  other open windows after them, and give every one an equal share. */
function gather(layout: WindowLayoutV1, slot: Slot, front: WindowRef[], centre?: CentreMode): WindowLayoutV1 {
  const chosen = [...new Set(front)];
  if (!chosen.length) return layout;
  const placements: Placements = { ...layout.placements };
  const moving = new Set(chosen);
  // Every stack the chosen windows leave is re-packed without them.
  for (const s of SLOTS) {
    if (s === slot) continue;
    const stack = stackOf(layout, s);
    if (!stack.some((r) => moving.has(r))) continue;
    handOn(placements, s, stack, moving);
    restack(placements, s, stack.filter((r) => !moving.has(r)));
  }
  for (const r of chosen) placements[r] = { ...placementOf(layout, r), slot, lastSlot: slot, open: true };
  restack(placements, slot, [...chosen, ...stackOf(layout, slot).filter((r) => !moving.has(r))], { equal: true });
  return { ...layout, placements, z: layout.z.filter((r) => !moving.has(r)), centre: centre ?? layout.centre };
}

/** "Tile all" (D4): the chosen windows share the centre as a grid, equally. */
export function tileAll(layout: WindowLayoutV1, refs: WindowRef[]): WindowLayoutV1 {
  return gather(layout, "centre", refs, "grid");
}

/** "Plot | Data side by side" (D4): the plot then Data at the head of the
 *  centre, in a row. Every other window stays where it is. */
export function plotBesideData(layout: WindowLayoutV1, plot: WindowRef): WindowLayoutV1 {
  if (kindOf(plot) !== "plot") return layout;
  return gather(layout, "centre", [plot, "data"], "row");
}

/** "Dock all" (D4): the focused plot, then every other floating plot window (`skip`
 *  names the ones to leave, e.g. minimized), to the centre; Data then Style then
 *  Analysis to the right (then the OG15 tools, Curve Fit, after them), every other open tool to the bottom. So no window is
 *  left floating (the inverse of Float all). Closed windows stay closed; a plot already docked elsewhere stays there. */
export function dockAll(layout: WindowLayoutV1, focusedPlot: WindowRef | null, skip: ReadonlySet<WindowRef> = new Set()): WindowLayoutV1 {
  let next = layout;
  const plots = [...(focusedPlot && kindOf(focusedPlot) === "plot" ? [focusedPlot] : []), ...layout.z.filter((r) => kindOf(r) === "plot" && !skip.has(r))];
  if (plots.length) next = gather(next, "centre", plots);
  const openTools = placementEntries(layout).filter(([r, p]) => p.open && isRightDockedTool(r)).map(([r]) => r).sort();
  const right = [...(["data", "style", "analysis"] as const).filter((r) => isOpen(layout, r)), ...openTools];
  if (right.length) next = gather(next, "right", right);
  const bottom = stackOf(next, "bottom").filter((r) => kindOf(r) === "tool" && !isRightDockedTool(r));
  const tools = placementEntries(next)
    .filter(([r, p]) => p.open && kindOf(r) === "tool" && !isRightDockedTool(r) && p.slot !== "bottom")
    .map(([r]) => r)
    .sort();
  if (tools.length) next = gather(next, "bottom", [...bottom, ...tools]);
  return next;
}

/** "Float all" (D4): every docked window floats at its saved rect, stacked in
 *  front of the already floating ones in layout reading order. */
export function floatAll(layout: WindowLayoutV1): WindowLayoutV1 {
  const docked = SLOTS.flatMap((s) => stackOf(layout, s));
  if (!docked.length) return layout;
  const placements: Placements = { ...layout.placements };
  for (const r of docked) {
    const p = placements[r]!;
    placements[r] = { ...p, slot: null, lastSlot: p.slot, open: true };
  }
  return { ...layout, placements, z: [...layout.z, ...docked] };
}

/** Forget the windows `keep` rejects (a deleted plot window, for instance). */
export function pruneRefs(layout: WindowLayoutV1, keep: (ref: WindowRef) => boolean): WindowLayoutV1 {
  const gone = placementEntries(layout).filter(([r]) => !keep(r)).map(([r]) => r);
  if (!gone.length) return layout;
  let next = layout;
  for (const r of gone) next = close(next, r);
  const placements: Placements = { ...next.placements };
  for (const r of gone) delete placements[r];
  // A pin of a forgotten window goes with it (plan P4).
  if (!next.pins || !gone.some((r) => next.pins![r] !== undefined)) return { ...next, placements };
  const pins = { ...next.pins };
  for (const r of gone) delete pins[r];
  return { ...next, placements, pins };
}
