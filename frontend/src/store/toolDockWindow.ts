// What a mounted tool window does to the dock (claim, resize, float, dock):
// only the lazy windows call these (bundle diet).

import { claimants, dropClaim, floating, publish, saveFloating, topClaimant, widths } from "./toolDock";

/** A dock-capable window mounted (`width` px wide). It claims the column
 *  unless the user floated it. Returns the unmount cleanup. */
export function registerDockable(id: string, width: number): () => void {
  widths.set(id, width);
  dropClaim(id);
  if (!floating.has(id)) claimants.push(id);
  publish();
  return () => {
    dropClaim(id);
    widths.delete(id);
    publish();
  };
}

/** Keep a mounted window's docked width in step with its layout. */
export function setDockWidth(id: string, width: number): void {
  if (!widths.has(id) || widths.get(id) === width) return;
  widths.set(id, width);
  publish();
}

/** Forget that `id` was floated (it was floated only to go out in a window of its own, and the tool closed there), so
 *  it opens docked again as before. No claim is made: nothing of it is mounted. */
export function forgetFloat(id: string): void {
  if (!floating.delete(id)) return;
  saveFloating();
}

/** Dock `id` into the side column, displacing (floating) the current owner
 *  for as long as `id` holds it. */
export function dockToolWindow(id: string): void {
  floating.delete(id);
  saveFloating();
  dropClaim(id);
  if (widths.has(id)) claimants.push(id);
  publish();
}

/** The width the column's owner requests once window `self` is out of it
 *  (the claimant it would pass to), or null when the Inspector comes back. */
export function dockWidthWithout(self: string | undefined): number | null {
  const next = topClaimant(self);
  return next === null ? null : (widths.get(next) ?? null);
}
