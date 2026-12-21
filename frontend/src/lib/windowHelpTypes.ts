// The shape of one window help topic (see windowHelp.ts).

export interface WindowNote {
  /** Stable topic id. */
  id: string;
  /** ToolWindow id of the window the note belongs to. */
  window: string;
  /** The window's title, as its title bar shows it. */
  windowTitle: string;
  topic: string;
  /** The full explanation; docs/window-notes.md carries the same text. */
  detail: string;
}
