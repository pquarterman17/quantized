// "Where a single step fixes it, link to that step" (GUI redesign 6.3): the fix
// for a disabled command's reason, read by the menus, the palette and blocked
// buttons. Loaded on demand. A reason with no one-step fix gets no link.

import { NEEDS_DATASET } from "../lib/menuReasons";
import { toast } from "./toasts";
import { useApp } from "./useApp";

export interface DisabledFix {
  label: string;
  run: () => void;
}

const runById = (id: string) => void import("./techniqueWorkspaceRun").then((m) => m.runCommandById(id)).catch(() => {});

const importData = (): DisabledFix => ({
  label: "Import data…",
  run: () => runById("import"),
});

export function fixFor(reason: string | undefined): DisabledFix | null {
  const { datasets } = useApp.getState();
  if (reason === NEEDS_DATASET) {
    const first = datasets[0];
    if (!first) return importData();
    return { label: "Select a dataset", run: () => useApp.getState().setActive(first.id) };
  }
  if (reason === "Needs 2 or more datasets") return importData();
  if (reason === "Open or save a graph first") {
    return { label: "Open a graph", run: () => runById("window-new") };
  }
  return null;
}

/** Say why, with the link. Does nothing for a reason no single step fixes. */
export function offerFix(reason: string | undefined, always = false): void {
  const fix = fixFor(reason);
  if (reason === undefined || (!fix && !always)) return;
  toast(reason, "info", fix ? { action: { label: fix.label, onClick: fix.run } } : undefined);
}
