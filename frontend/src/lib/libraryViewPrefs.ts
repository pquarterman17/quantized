// How the Library browser lays its items out: a table or tiles. A personal,
// cross-project preference in its own small localStorage blob, not project
// content and not an undoable edit.
//
// The key once stored the Library column's view ({ mode: "tree" | "tiles" |
// "details" }). The column is now always the Tree, so an old "tiles" only picks
// the browser's layout.

export type LibraryBrowserLayout = "table" | "tiles";

export const LIBRARY_VIEW_PREFS_KEY = "qz.libraryViewPrefs";

export function loadLibraryBrowserLayout(): LibraryBrowserLayout {
  try {
    const value = JSON.parse(localStorage.getItem(LIBRARY_VIEW_PREFS_KEY) ?? "{}") as {
      layout?: unknown;
      mode?: unknown;
    };
    return value.layout === "tiles" || (value.layout === undefined && value.mode === "tiles") ? "tiles" : "table";
  } catch {
    return "table";
  }
}

export function saveLibraryBrowserLayout(layout: LibraryBrowserLayout): void {
  try {
    localStorage.setItem(LIBRARY_VIEW_PREFS_KEY, JSON.stringify({ layout }));
  } catch {
    // Storage may be unavailable in private/restricted contexts; the live
    // session still switches normally.
  }
}
