// A saved workspace (.dwk) dropped on the window opens as a workspace, the way
// File > Open workspace does (replace-and-confirm), instead of failing in the
// dataset importer with "no parser registered for '.dwk'". Lazy: loaded by
// lib/fileDrop only when a drop actually carries a .dwk.

import { confirmReplaceWorkspace } from "../commands/fileCommandsLazy";
import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import { openWorkspaceFile } from "./openWorkspaceCommand";
import { rejectIfImportRunning } from "./importRunningGuard";
import { askToLoseWork } from "./saveGuard";

/** Is this dropped file a saved Quantized workspace? */
export const isWorkspaceFile = (f: File): boolean => /\.dwk$/i.test(f.name);

/** Open the first dropped workspace; other files in the same drop are not imported
 *  (opening replaces the library, so they would be discarded at once) and the user is told. */
export function openDroppedWorkspace(files: File[]): void {
  if (rejectIfImportRunning()) return;
  const dwk = files.filter(isWorkspaceFile);
  const s = () => useApp.getState();
  if (files.length > 1) {
    toast(`Opened ${dwk[0]!.name} only — a project drop does not import the other ${files.length - 1} file(s). Drop them again afterwards.`, "info");
  }
  // The question comes first, as for File > Open.
  void askToLoseWork({ opening: true }).then((accepted) => {
    if (accepted) openWorkspaceFile(s, "open", (ws, native) => confirmReplaceWorkspace(s, ws, native, accepted), dwk[0]!);
  });
}
