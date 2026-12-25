// "Where a single step fixes it, link to that step" (GUI redesign 6.3): the fix
// for a disabled command's reason, read by the menus, the palette and the Action
// bar. Only modules that load after the app import it. A reason with no one-step fix gets no link.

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

/** With several datasets the user picks: show the Library and put the keyboard on its first row,
 *  which selects nothing until it is pressed. */
function pickInLibrary(): void {
  const s = useApp.getState();
  if (s.leftCollapsed) s.toggleLeft();
  s.setStatus("Select a dataset in the Library");
  requestAnimationFrame(() => document.querySelector<HTMLElement>(".qzk-library [data-ds-id], .qzk-library [role=treeitem]")?.focus()); // own-document: main-only (the Library is the main window's column)
}

export function fixFor(reason: string | undefined): DisabledFix | null {
  const { datasets } = useApp.getState();
  if (reason === NEEDS_DATASET) {
    const [first, second] = datasets;
    if (!first) return importData();
    return { label: "Select a dataset", run: second ? pickInLibrary : () => useApp.getState().setActive(first.id) };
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
  toast(reason, "info", { replaces: "disabled-fix", action: fix ? { label: fix.label, onClick: fix.run } : undefined });
}
