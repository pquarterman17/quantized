// Open the reflectometry workspace as a window and say so. The ONE place the request is carried out in
// the window layout, called by the stage-tab adapter. A project that never placed the window gets it
// floating (it needs far more room than a docked tool column has); an open one is raised.

import { float } from "../../../lib/windowLayout/ops";
import { toolRef } from "../../../lib/windowLayout/refs";
import { REFL_WORKSPACE_TOOL, showReflWindow } from "../../../store/reflWsWindow";
import { applyLayout, reopenRef } from "../../../store/windowLayoutActions";
import { announce } from "./layoutAnnounce";
import { focusTitleBar } from "./useLayoutKeyboard";

export function openReflWorkspace(say = true): void {
  const ref = toolRef(REFL_WORKSPACE_TOOL);
  const { existed } = showReflWindow();
  if (existed) {
    reopenRef(ref, false);
    if (say) announce("Reflectometry workspace brought forward.");
    requestAnimationFrame(() => focusTitleBar(ref));
    return;
  }
  applyLayout((l) => (l.placements[ref] ? l : float(l, ref)), false);
}
