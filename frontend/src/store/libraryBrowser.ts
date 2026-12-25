// Whether the Library browser (components/Library/LibraryWorkspace.tsx) has the
// stage. Session-only: every launch starts on the plot, so a saved "Tiles" or
// "Details" view from an older build opens with the Tree and no surprise.

import { create } from "zustand";

interface LibraryBrowserState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useLibraryBrowser = create<LibraryBrowserState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));
