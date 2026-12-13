// Free placement on a Figure Page (lib/pageFreePlace.ts): the page option that lets each panel stand at its own rectangle,
// and the edit of one panel's rectangle. Both are session edits, one undo step each (usePageSession.ts); a rectangle typed
// into a field folds its keystrokes into one step, a drag in the window is one step at its release.

import type { PageSlot } from "../../../lib/figurepageActions";
import type { PageLayoutSettings, PagePlacement, PageRect } from "../../../lib/pageDocument";
import { freePlacementIssue, roundRect, slotRect } from "../../../lib/pageFreePlace";
import { placeIssue } from "../../../lib/panelPlace";
import type { PageSessionApi } from "./usePageSession";

export interface PageFreePlacement {
  /** Switch the page between the grid and free placement. Going free pins every placed panel where its cell is now. */
  setPlacement: (mode: PagePlacement) => void;
  /** Put panel `i` at `rect` (null = back to its cell's place). Returns why it was refused, or null. `key` folds a run of typing into one step. */
  setSlotRect: (i: number, rect: PageRect | null, key?: string | null) => string | null;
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
        slots: s.map((slot, i) => (slot.source && !slot.rect ? { ...slot, rect: slotRect(slot, i, d.rows, d.cols) } : slot)),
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
        const { rect: _old, ...rest } = slot;
        return rect ? { ...rest, rect: roundRect(rect) } : rest;
      }),
    }));
    return null;
  }
  return { setPlacement, setSlotRect, placementIssue: free ? freePlacementIssue(slots, rows, cols) : null };
}
