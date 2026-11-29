// A range tool's subset range lasts only while the tool is open (decision 6). The title-bar close clears its slot, but a
// window also closes by its menu or palette toggle, Escape, the layout, or a tool that closes another: every one of
// those unmounts the tool's panel. So the slot is cleared when the LAST mounted user of the tool unmounts.
//
// "Last" is counted across every component that asks for the tool's slot, and the clear waits one microtask: a remount
// in the same commit (React StrictMode's double mount, a window re-parented between floating and docked, a panel
// keyed to reopen on a new request) mounts again before it runs, finds the tool mounted, and leaves the slot alone.

import { useEffect } from "react";

import { clearSelectionForTool } from "../../../store/analysisSelection";

const mounted = new Map<string, number>();

/** Clear `toolId`'s analysis-selection slot once its last mounted user unmounts. `null`: not a range tool, nothing to do. */
export function useClearSlotOnClose(toolId: string | null): void {
  useEffect(() => {
    if (toolId === null) return undefined;
    mounted.set(toolId, (mounted.get(toolId) ?? 0) + 1);
    return () => {
      mounted.set(toolId, (mounted.get(toolId) ?? 1) - 1);
      queueMicrotask(() => {
        if ((mounted.get(toolId) ?? 0) > 0) return;
        mounted.delete(toolId);
        clearSelectionForTool(toolId);
      });
    };
  }, [toolId]);
}
