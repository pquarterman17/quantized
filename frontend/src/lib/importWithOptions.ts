// "Import with options…": the file picker first, then the sheet on the picked
// file. Eager, and the picker opens in the caller's own task (a browser only
// shows it inside the click). Cancelling the picker opens nothing.

import { openFilePicker } from "./openFilePicker";
import { runLazy } from "./runLazy";

export function openImportWithOptions(file?: File): void {
  const open = (f: File) => void runLazy("Opening import options…", () => import("./wizardHandoff")).then((m) => m.handToWizard(f));
  if (file) open(file);
  else openFilePicker((files) => files[0] && open(files[0]), "", false);
}
