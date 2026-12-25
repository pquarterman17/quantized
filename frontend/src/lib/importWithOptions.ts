// "Import with options…": the file picker first, then the sheet on the picked
// file. Eager, and the picker opens in the caller's own task (a browser only
// shows it inside the click). Cancelling the picker opens nothing.

import { openFilePicker } from "./openFilePicker";
import { useApp } from "../store/useApp";

export function openImportWithOptions(file?: File): void {
  const open = (f: File) =>
    void import("./wizardHandoff").then(({ useWizardHandoff }) => {
      useWizardHandoff.setState({ file: f });
      useApp.getState().setImportWizardOpen(true);
      // If the wizard never mounts (chunk failure), do not keep the File pinned.
      setTimeout(() => useWizardHandoff.getState().file === f && useWizardHandoff.setState({ file: null }), 30000);
    });
  if (file) open(file);
  else openFilePicker((files) => files[0] && open(files[0]), "", false);
}
