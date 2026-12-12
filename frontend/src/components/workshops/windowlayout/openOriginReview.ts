// Open the Origin migration review as a window and say so (WORKBENCH gap audit 2.3). The ONE place a
// review request is carried out in the window layout, called by the stage-tab adapter. The window is
// mounted by the layout host from store/originReviewWindow; an open one is raised, a closed one
// (or a restore replaying, `say` off) reopens where its placement was.

import { toolRef } from "../../../lib/windowLayout/refs";
import { ORIGIN_REVIEW_TOOL, showOriginReview } from "../../../store/originReviewWindow";
import { reopenRef } from "../../../store/windowLayoutActions";
import { announce } from "./layoutAnnounce";
import { focusTitleBar } from "./useLayoutKeyboard";

export function openOriginReview(fidelityId: string | undefined, say = true): void {
  const { existed } = showOriginReview(fidelityId);
  const ref = toolRef(ORIGIN_REVIEW_TOOL);
  if (existed) {
    reopenRef(ref, false); // raise it (a closed-by-chrome placement reopens where it was)
    if (say) announce("Origin import review brought forward.");
    requestAnimationFrame(() => focusTitleBar(ref));
  }
  // A new window is opened, placed, focused and announced (docked or floating) when its tool mounts.
}
