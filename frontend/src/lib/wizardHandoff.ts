// The file "Import with options" should open on: set by whoever picked it (the
// menu command's file picker, a failed import's button, the paste preview) and
// consumed (cleared) by the wizard on mount / on change.

import { create } from "zustand";

import { useApp } from "../store/useApp";

export const useWizardHandoff = /* @__PURE__ */ create<{ file: File | null }>(() => ({ file: null }));

/** Open the sheet on `file` (lib/importWithOptions.ts, after the picker). */
export function handToWizard(file: File): void {
  useWizardHandoff.setState({ file });
  useApp.getState().setImportWizardOpen(true);
  // If the wizard never mounts (chunk failure), do not keep the File pinned.
  setTimeout(() => useWizardHandoff.getState().file === file && useWizardHandoff.setState({ file: null }), 30000);
}
