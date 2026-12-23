// Window > "Move this tool to its own window" / "Bring this tool back": the keyboard and menu twin of the title-bar
// button, acting on the tool window the user last worked in (the menu itself holds focus while it is open, so the
// tool is remembered from the last press or focus inside one). Plots, Data, Analysis and the Library stay (steps 5, 9).

import { watchDocuments } from "../lib/focusedDoc";
import { isElement } from "../lib/ownDocument";
import { runLazy } from "../lib/runLazy";
import type { WindowRef } from "../lib/windowLayout/types";
import type { Action } from "../store/commands";
import { canPopOut, isSingleWindow, popOutOf, togglePopOut } from "../store/popouts";

const FRAMES = "[data-tool-window], [data-wl-window^='tool:'], [data-wl-window='style'], [data-wl-window='data'], [data-wl-window='analysis'], [data-wl-window^='plot:']";

interface Last {
  id: string;
  ref: string;
  title: string;
}
let last: Last | null = null;

function note(e: Event): void {
  const frame = isElement(e.target) ? e.target.closest(FRAMES) : null;
  if (!frame) return;
  const win = frame.getAttribute("data-wl-window");
  const id = win ? (win.startsWith("tool:") ? win.slice(5) : win) : (frame.getAttribute("data-tool-window") ?? "");
  if (!id) return;
  last = { id, ref: win ?? id, title: frame.querySelector(".qzk-win-title .grow, .qzk-wl-title-text")?.textContent ?? id };
}
if (typeof document !== "undefined") {
  watchDocuments((doc, added) => {
    for (const type of ["pointerdown", "focusin"]) {
      if (added) doc.addEventListener(type, note, true);
      else doc.removeEventListener(type, note, true);
    }
  });
}

const out = (): boolean => last !== null && popOutOf(last.id) !== undefined;

export function buildPopOutCommands(): Action[] {
  return [
    {
      id: "window-popout",
      group: "Window",
      section: "Active window",
      label: "Move this tool to its own window",
      labelFn: () => (out() ? "Bring this tool back" : "Move this tool to its own window"),
      description: "Show the tool you are working in as a separate desktop window, for example on a second monitor; the same command brings it back where it was.",
      keywords: "pop out separate window second monitor detach undock bring back tool style",
      disabled: () => last === null || (!out() && !canPopOut()),
      disabledReason: () => (last === null ? "Click in a tool window first." : "This version cannot open a separate window."),
      run: () => {
        if (!last) return;
        const l = last;
        // A layout window (Style, an analysis tool) steps aside in the layout chunk; any other frame goes out as it is.
        const inLayout = document.querySelector(`[data-wl-window="tool:${CSS.escape(l.id)}"]`) !== null; // own-document: main-only (the layout windows live in the main window)
        if (isSingleWindow(l.ref) || inLayout) void runLazy("Opening window…", () => import("../components/workshops/windowlayout/popOutRef")).then((m) => m.popOutRef((isSingleWindow(l.ref) ? l.ref : `tool:${l.id}`) as WindowRef, l.title));
        else togglePopOut(l.id, l.title);
      },
    },
  ];
}
