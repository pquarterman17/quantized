// Escape with nothing left to cancel returns a stacked, polar or statistics view to Overlay (GUI redesign 4.1). It is
// the outermost step of the app's one Escape ladder: an open window, a selection and an armed tool all come first.

import { useEscapeSurface } from "../../lib/escapeStack";
import { escapeToOverlay } from "../../store/viewAs";

export function useOverlayEscape(graphInFront: boolean): void {
  useEscapeSurface("app", escapeToOverlay, graphInFront);
}
