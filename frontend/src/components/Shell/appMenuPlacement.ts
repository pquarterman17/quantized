// Shortcut hints the menu bar prints. Where each command sits is data in menuTree.ts.


/** Shortcuts the browser owns: a page cannot intercept them, so a browser tab shows no chord and the
 *  tooltip says why (New project's Ctrl+N and the window chords work in the desktop app). */
export const BROWSER_RESERVED: ReadonlySet<string> = new Set(["new-project", "window-new", "window-close", "window-focus-next", "window-focus-prev"]);

/** One chord per row: these commands show this one instead of their first. */
export const MENU_SHORTCUT: Readonly<Record<string, string>> = { left: "⌘B", right: "⌘⌥B" };
