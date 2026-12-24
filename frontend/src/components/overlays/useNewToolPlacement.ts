import { useEffect, useRef } from "react";

import { cascadePosition, placeNewToolWindow } from "../../lib/toolWindowPlacement";

/** A panel with no position of its own opens beside the focused plot, never over
 *  its toolbar (lib/toolWindowPlacement, u11). Computed ONCE per mount, so a window
 *  with no saved rect does not follow the plot around; null when `wanted` is false. */
export function useNewToolPlacement(width: number, wanted: boolean): { x: number; y: number } | null {
  const placed = useRef<{ x: number; y: number } | null>(null);
  if (!placed.current && wanted) placed.current = placeNewToolWindow(width, { x: 120, y: 90 });
  return placed.current;
}

/** Where each open floating tool window stands (no docked or popped-out ones). */
const standing = new Map<string, { x: number; y: number }>();

/** Where window `id` opens when it has no saved place: `base`, cascaded clear of
 *  the windows already standing. Fixed at the first render that needs it. */
export function useCascade(id: string, base: { x: number; y: number }, width: number, wanted: boolean): { x: number; y: number } {
  const placed = useRef<{ x: number; y: number } | null>(null);
  if (!placed.current && wanted && typeof window !== "undefined") {
    const others = [...standing].filter(([other]) => other !== id).map(([, p]) => p);
    placed.current = cascadePosition(base, others, { width: window.innerWidth, height: window.innerHeight }, width); // own-document: main-only (a window with no saved place opens in the main window)
    standing.set(id, placed.current); // claimed now: a second window may render before this one's effect
  }
  return placed.current ?? base;
}

/** Record where window `id` floats now, for the next one to cascade from. */
export function useStanding(id: string, x: number, y: number, floating: boolean): void {
  useEffect(() => {
    if (!floating) return;
    standing.set(id, { x, y });
    return () => void standing.delete(id);
  }, [id, x, y, floating]);
}
