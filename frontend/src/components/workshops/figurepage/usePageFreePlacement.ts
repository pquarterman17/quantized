// Free placement on a Figure Page (lib/pageFreePlace.ts): the page option that lets each panel stand at its own rectangle,
// and the edit of one panel's rectangle. Both are session edits, one undo step each (usePageSession.ts); a rectangle typed
// into a field folds its keystrokes into one step, a drag in the window is one step at its release.

import { spanIssue, type PageSlot } from "../../../lib/figurepageActions";
import type { PageLayoutSettings, PagePlacement, PageRect } from "../../../lib/pageDocument";
import { defaultRect, freePlacementIssue, roundRect, slotRect } from "../../../lib/pageFreePlace";
import { placeIssue } from "../../../lib/panelPlace";
import type { PageSessionApi } from "./usePageSession";

export interface PageFreePlacement {
  /** Switch the page between the grid and free placement. Going free pins every placed panel where its cell is now. */
  setPlacement: (mode: PagePlacement) => void;
  /** Put panel `i` at `rect` (null = back to its cell's place). Returns why it was refused, or null. `key` folds a run of typing into one step. */
  setSlotRect: (i: number, rect: PageRect | null, key?: string | null) => string | null;
  /** Pin panel `i` where its grid cell stands now (`on`), or return it to its cell. Returns why it was refused, or null.
   *  Nothing on a free page, where every panel is pinned. */
  setSlotPinned: (i: number, on: boolean) => string | null;
  /** Put panel `i` in link group `group` (a letter) for the X or Y axis, or in none (null). */
  setSlotLink: (i: number, axis: "x" | "y", group: string | null) => void;
  /** Why the free page cannot be exported as it stands, or null (always null on a grid page). */
  placementIssue: string | null;
}

export function usePageFreePlacement(
  slots: readonly PageSlot[], rows: number, cols: number, layout: PageLayoutSettings, edit: PageSessionApi["edit"],
): PageFreePlacement {
  const free = layout.placement === "free";
  function setPlacement(mode: PagePlacement): void {
    if ((mode === "free") === free) return;
    edit(mode === "free" ? "free placement" : "grid placement", null, (d, s) => {
      const { placement: _was, ...rest } = d.layout;
      if (mode === "grid") return { draft: { ...d, layout: rest as PageLayoutSettings } };
      return {
        draft: { ...d, layout: { ...rest, placement: "free" } },
        // pin every placed panel where its grid cell puts it, so the page looks the same the moment it goes free
        // (the box is the app's default, so the export may fit its frame to the text: `rectAuto`, cleared by the first move)
        slots: s.map((slot, i) => (slot.source && !slot.rect ? { ...slot, rect: slotRect(slot, i, d.rows, d.cols), rectAuto: true as const } : slot)),
      };
    });
  }
  function setSlotRect(i: number, rect: PageRect | null, key: string | null = `rect-${i}`): string | null {
    if (rect) {
      const why = placeIssue(rect);
      if (why) return why;
    }
    edit("panel position", key, (_d, s) => ({
      slots: s.map((slot, j) => {
        if (j !== i) return slot;
        const { rect: _old, rectAuto: _auto, ...rest } = slot; // a placed box is the user's: never fitted again
        return rect ? { ...rest, rect: roundRect(rect) } : rest;
      }),
    }));
    return null;
  }
  function setSlotPinned(i: number, on: boolean): string | null {
    const slot = slots[i];
    if (free || !slot?.source || (slot.pinned === true) === on) return null;
    if (!on && slot.span) {
      const why = spanIssue(slots, rows, cols, i, slot.span); // its cells may hold other panels by now
      if (why) return why;
    }
    edit(on ? "pin panel" : "unpin panel", null, (d, s) => ({
      slots: s.map((q, j) => {
        if (j !== i) return q;
        const { rect: _stale, rectAuto: _auto, pinned: _was, ...rest } = q;
        // pinned: at its CELL's plot area (a rect left by an earlier free page is not where it stands now); unpinned: back to the cell
        return on ? { ...rest, pinned: true as const, rect: defaultRect(i, d.rows, d.cols, q.span) } : rest;
      }),
    }));
    return null;
  }
  function setSlotLink(i: number, axis: "x" | "y", group: string | null): void {
    const key = axis === "x" ? "linkX" : "linkY";
    edit(`link ${axis.toUpperCase()} group`, null, (_d, s) => ({
      slots: s.map((q, j) => {
        if (j !== i) return q;
        const { [key]: _old, ...rest } = q;
        return group ? { ...rest, [key]: group } : rest;
      }),
    }));
  }
  return { setPlacement, setSlotRect, setSlotPinned, setSlotLink, placementIssue: freePlacementIssue(slots, rows, cols, free) };
}
