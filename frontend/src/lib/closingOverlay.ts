// The "Closing…" cover of a desktop window on its way out (lib/closeGuard.ts,
// BUG-053): from the moment the close is going ahead until the decision has
// reached the shell, nothing the user does may change the work.
//
// It covers every window the app is shown in. The background goes `inert`
// through the registry the dialogs use (lib/modalInert.ts, which also holds
// back the app shortcuts), and input is swallowed at each window's capture
// phase. The second is the guarantee: toasts stay outside `inert` to be
// announced, and a dialog that mounts later would be ranked above this.
//
// Plain DOM, imported statically by the guard: it must be up in the same task
// as the answer, with no chunk or render to wait for. The listeners go on when
// the guard is installed, ahead of anything that captures keys later (a
// confirm's Enter, the 3D plot's undo), and do nothing while it is down.

import { listenEachWindow, watchDocuments } from "./focusedDoc";
import { registerModal, releaseModal } from "./modalInert";
import { isHtml } from "./ownDocument";

/** Longer than a slow leave (stopping jobs 10 s, storage 10 s). After it the
 *  cover may be dismissed by hand: a server that never answers must not leave a
 *  live window unusable. It only shows a button; nothing is closed or dropped,
 *  so a slow machine that gets here loses nothing by the clock. */
export const DISMISSIBLE_AFTER_MS = 45_000;

const INPUT = [
  "keydown", "keypress", "keyup", "beforeinput", "paste", "cut", "drop", "dragenter", "dragover",
  "pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "auxclick", "contextmenu",
  "wheel", "touchstart", "touchend",
];

export interface ClosingOverlay {
  /** Put the cover up (once), saying what is being done. */
  raise: (doing: string) => void;
  say: (doing: string) => void;
  lower: () => void;
  /** Lower it for good: it does not come up again. */
  dispose: () => void;
}

export function createClosingOverlay(): ClosingOverlay {
  let up = false;
  let gone = false;
  const covers = new Map<Document, HTMLElement>();
  const panel: { current: HTMLElement | null } = { current: null };
  let message: HTMLElement | null = null;
  let button: HTMLButtonElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let back: HTMLElement | null = null;

  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls: string, text = "") => {
    const el = parent.appendChild(parent.ownerDocument.createElement(tag));
    el.className = cls;
    el.textContent = text;
    return el;
  };

  function cover(doc: Document, doing: string): void {
    const backdrop = add(doc.body, "div", "qz-overlay-backdrop qz-closing");
    covers.set(doc, backdrop);
    const box = add(backdrop, "div", "qzk-glass qz-dialog");
    const title = add(box, "h2", "", "Closing…");
    if (doc !== document) return;
    panel.current = box;
    title.id = "qz-closing-title";
    message = add(box, "p", "", doing);
    message.id = "qz-closing-doing";
    message.setAttribute("aria-live", "polite");
    box.setAttribute("role", "status");
    box.setAttribute("aria-labelledby", title.id);
    box.setAttribute("aria-describedby", message.id);
    box.tabIndex = -1;
  }

  function offerWayBack(): void {
    const box = panel.current;
    if (!box || !message) return;
    message.textContent =
      "Closing is taking longer than expected. If you go back, the window may still close, and changes made after that may be lost.";
    button = add(box, "button", "qz-btn qz-primary", "Go back to the app");
    button.type = "button";
    button.addEventListener("click", lower);
    button.focus();
  }

  const swallow = (e: Event): void => {
    if (!up) return;
    const key = (e as KeyboardEvent).key;
    // The one thing that may be used: the way back, once it is offered.
    if (button && e.composedPath().includes(button) && (key === undefined || key === "Enter" || key === " ")) return;
    e.stopImmediatePropagation();
    if (e.type !== "wheel" && e.type !== "touchstart") e.preventDefault(); // those two are passive on a window
    const drag = (e as DragEvent).dataTransfer;
    if (drag && e.type === "dragover") drag.dropEffect = "none";
  };

  function raise(doing: string): void {
    if (up || gone) return;
    up = true;
    const active = document.activeElement; // own-document: main-only (the shell guards the main window)
    back = isHtml(active) ? active : null;
    cover(document, doing); // own-document: main-only (the announced cover; the other windows get theirs below)
    for (const doc of documents) if (!covers.has(doc)) cover(doc, doing);
    registerModal(panel);
    panel.current?.focus();
    timer = setTimeout(offerWayBack, DISMISSIBLE_AFTER_MS);
  }

  function lower(): void {
    if (!up) return;
    up = false;
    clearTimeout(timer);
    releaseModal(panel);
    for (const el of covers.values()) el.remove();
    covers.clear();
    panel.current = message = button = null;
    if (back?.isConnected) back.focus();
    back = null;
  }

  // Every window the app is shown in, now and later (a pop-out opened while leaving).
  const documents = new Set<Document>();
  const offDocuments = watchDocuments((doc, added) => {
    if (added) {
      documents.add(doc);
      if (up && !covers.has(doc)) cover(doc, "");
    } else {
      documents.delete(doc);
      covers.get(doc)?.remove();
      covers.delete(doc);
    }
  });
  const offs = INPUT.map((type) => listenEachWindow<Event>(type, swallow, true));

  return {
    raise,
    say: (doing) => {
      if (message && !button) message.textContent = doing;
    },
    lower,
    dispose: () => {
      lower();
      gone = true;
      for (const off of offs) off();
      offDocuments();
    },
  };
}
