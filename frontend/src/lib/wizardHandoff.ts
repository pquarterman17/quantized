// The file "Import with options" should open on: set by whoever picked it (the
// menu command's file picker, a failed import's button, the paste preview) and
// consumed (cleared) by the wizard on mount / on change.

import { create } from "zustand";

export const useWizardHandoff = /* @__PURE__ */ create<{ file: File | null }>(() => ({ file: null }));
