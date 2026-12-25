// The About dialog's open flag (components/overlays/AboutDialog), kept apart
// from useApp like store/confirmDialog: nothing else reads it.

import { create } from "zustand";

export const useAboutDialog = /* @__PURE__ */ create<{ open: boolean }>(() => ({ open: false }));

export const setAboutOpen = (open: boolean): void => useAboutDialog.setState({ open });
