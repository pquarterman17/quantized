// What each tab of the "Panels" window hands its shell: `apply` writes the tab's edits (false = refused, the tab shows why) and
// `touched` says whether there is anything to write, so OK / Apply write only the tabs the user edited. All tabs write through the
// shell's ONE popup session (`session`), so the whole window is one undo step.

import { useEffect, type MutableRefObject } from "react";

export interface PanelsTabHandle {
  apply: () => boolean;
  touched: boolean;
}

export interface PanelsTabProps {
  /** The window's one popup session: wrap every store write of an Apply in it. */
  session: <T>(fn: () => T) => T;
  handle: MutableRefObject<PanelsTabHandle | null>;
}

/** Register the tab's latest `apply` / `touched` with the shell; a tab that cannot apply anything (no panel, no decoded place) never registers. */
export function usePanelsTabHandle(handle: PanelsTabProps["handle"], apply: () => boolean, touched: boolean): void {
  useEffect(() => {
    handle.current = { apply, touched };
    return () => { handle.current = null; };
  });
}
