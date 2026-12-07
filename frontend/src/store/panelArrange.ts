// "Arrange panels" on an imported page: the mode's switch (UI state, never saved) and the writer of a panel's place
// (`PanelView.place`, lib/panelPlace.ts). Lazy: the stage's arrange layer, the popup and the command import it. A place is a view
// edit, so one undo step restores it; a drag is one write, at its release.

import { placeIssue, samePlace, type PlaceRect } from "../lib/panelPlace";
import type { PanelView } from "../lib/panelViews";
import { useFigureDialog } from "./figureDialogs";
import { setPanelView, setPanelViews } from "./panelViewSet";
import { useApp } from "./useApp";

/** The mode's switch, `useFigureDialog().arrange` (see there); `leaveArrange` ends it. */
export const leaveArrange = (): void => useFigureDialog.setState({ arrange: false });

/** Put panel `key` at `rect`. A rect equal to the import's (`base`, Origin's own frame) is no override and takes the key away.
 *  Refused with the reason (nothing changed) when the rect is not a valid place. */
export function setPanelPlace(key: string, rect: PlaceRect, base: PlaceRect | undefined, label = "move panel"): { ok: true } | { ok: false; reason: string } {
  const issue = placeIssue(rect);
  if (issue) {
    useApp.getState().setStatus(`Not moved: ${issue}.`);
    return { ok: false, reason: issue };
  }
  const held = (useApp.getState().panelViews ?? {})[key] as PanelView | undefined;
  const { place: _old, ...rest } = held ?? {};
  void _old;
  const next: PanelView = base && samePlace(rect, base) ? rest : { ...rest, place: rect };
  return setPanelView(key, Object.keys(next).length ? next : undefined, label);
}

/** Back to Origin's place for this panel alone, its other settings kept. Returns whether there was a place to take away. */
export function clearPanelPlace(key: string): boolean {
  const held = (useApp.getState().panelViews ?? {})[key] as PanelView | undefined;
  if (!held || held.place === undefined) return false;
  const { place: _old, ...rest } = held;
  void _old;
  return setPanelView(key, Object.keys(rest).length ? rest : undefined, "reset panel place").ok;
}

/** Put several panels at their places as ONE undo step ("Arrange panels in a grid"); a place equal to its `base` is no override.
 *  Nothing is changed when any place is not valid. */
export function setPanelPlaces(items: readonly { key: string; rect: PlaceRect; base: PlaceRect | undefined }[], label: string): { ok: true } | { ok: false; reason: string } {
  for (const it of items) {
    const issue = placeIssue(it.rect);
    if (issue) return { ok: false, reason: issue };
  }
  const held = useApp.getState().panelViews ?? {};
  const entries: Record<string, PanelView | undefined> = {};
  for (const { key, rect, base } of items) {
    const { place: _old, ...rest } = (held[key] ?? {}) as PanelView;
    void _old;
    const next: PanelView = base && samePlace(rect, base) ? rest : { ...rest, place: rect };
    entries[key] = Object.keys(next).length ? next : undefined;
  }
  return setPanelViews(entries, label);
}
