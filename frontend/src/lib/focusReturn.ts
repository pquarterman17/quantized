// Where keyboard focus goes when a menu or the command palette closes (UX-022).
// It must never be <body>: there a following key has nothing to act on, and the
// page-level Delete used to remove the active dataset.
//
// Rule: back to what had focus before the menus were entered, if that is still
// there and focusable; else the focused window's main surface (worksheet grid,
// graph, Library row), else the app root. A surface the command opens (dialog,
// tool window, popover) takes focus after this and keeps it: callers restore
// BEFORE they run the command, so that surface also restores to the right place.

import { APP_ROOT_FOCUS_SELECTOR } from "./appRoot";
import { watchDocuments, focusedDoc } from "./focusedDoc";
import { isHtml, ownerDoc } from "./ownDocument";

/** Menus, the menu bar and the palette: focus there is not "where the user was". */
const CHROME = '.qzk-menubar,[role="menu"],[data-qz-flyout],.qz-cmdk';
const LIBRARY = ".qzk-library,.qzk-library-workspace";
const ROW = ':is(.qzk-library,.qzk-library-workspace) :is([role="treeitem"],[data-library-tile],tr[data-ds-id])[tabindex="0"]';
const SURFACES = [
  '.focused [data-work-surface] [role="application"]',
  '.focused [data-work-surface] [role="grid"][tabindex="0"]',
  '[data-work-surface] [role="application"]',
  '[data-work-surface] [role="grid"][tabindex="0"]',
  ".qzk-plotwin.focused",
  "[data-work-surface]",
];
const ROWS = [ROW, "[data-scroll-out-focus]"];

let last: HTMLElement | null = null;

function note(el: unknown): void {
  if (isHtml(el) && !el.closest(CHROME) && !el.matches(`body,${APP_ROOT_FOCUS_SELECTOR}`)) last = el;
}
const onFocusIn = (e: Event): void => note(e.target);
if (typeof document !== "undefined") {
  note(document.activeElement); // own-document: main-only (seed only; other documents report through watchDocuments)
  watchDocuments((doc, added) => {
    if (added) doc.addEventListener("focusin", onFocusIn, true);
    else doc.removeEventListener("focusin", onFocusIn, true);
  });
}

/** True for an element inside the menus or the palette (or none at all). */
export function isMenuChrome(el: Element | null): boolean {
  return el === null || el.closest(CHROME) !== null;
}

/** The last element outside the menus that had focus, if it is still there. */
export function lastContentFocus(): HTMLElement | null {
  return last?.isConnected ? last : null;
}

/** Focus `el` if it can take it; true when it did. */
function tryFocus(el: HTMLElement | null): boolean {
  if (!el?.isConnected || el.matches("body") || el.closest('[inert],[hidden],[aria-hidden="true"]')) return false;
  el.focus({ preventScroll: true });
  return ownerDoc(el).activeElement === el;
}

/** Stop watching the element the last restore chose. */
let unwatch: (() => void) | null = null;

/** A command can remove what focus was returned to (Delete, Close), at once or
 *  after a lazy chunk loads. Watch for that until the user moves on. */
function watchRemoval(el: HTMLElement): void {
  unwatch?.();
  const doc = ownerDoc(el);
  const fromLibrary = el.closest(LIBRARY) !== null;
  const observer = new MutationObserver(() => {
    if (el.isConnected) return;
    stop();
    const now = doc.activeElement;
    if (!now || now.matches(`body,${APP_ROOT_FOCUS_SELECTOR}`)) settleFocus(null, doc, fromLibrary);
  });
  const stop = () => {
    observer.disconnect();
    doc.removeEventListener("focusin", stop, true);
    doc.removeEventListener("pointerdown", stop, true);
    if (unwatch === stop) unwatch = null;
  };
  observer.observe(doc.body, { childList: true, subtree: true });
  doc.addEventListener("focusin", stop, true);
  doc.addEventListener("pointerdown", stop, true);
  unwatch = stop;
}

/** Put focus on `home`, or on the next best place. */
export function settleFocus(home: HTMLElement | null, doc: Document = home ? ownerDoc(home) : focusedDoc(), libraryFirst = false): void {
  if (home && tryFocus(home)) return watchRemoval(home);
  const order = libraryFirst ? [...ROWS, ...SURFACES] : [...SURFACES, ...ROWS];
  for (const selector of [...order, APP_ROOT_FOCUS_SELECTOR]) {
    const el = doc.querySelector<HTMLElement>(selector);
    if (el && tryFocus(el)) return watchRemoval(el);
  }
}
