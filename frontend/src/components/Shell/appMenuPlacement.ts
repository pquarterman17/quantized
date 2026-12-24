// Shortcut hints the menu bar prints. Where each command sits is data in menuTree.ts.

/** Shortcuts the browser owns: a page cannot intercept them, so the hint says so. New workbook's
 *  Ctrl+N opens a new browser window and never reaches the page (UX menus audit M9); a different chord
 *  is a provisional owner decision, so for now the menu says "desktop app" like the window chords. */
export const BROWSER_RESERVED: ReadonlySet<string> = new Set(["new-workbook", "window-new", "window-close", "window-focus-next", "window-focus-prev"]);

/** A second chord for the same command, shown after the first. */
export const EXTRA_SHORTCUT: Readonly<Record<string, string>> = { autoscale: "⌘R", left: "⌘B", right: "⌘⌥B", "history-redo": "⌘Y" };
