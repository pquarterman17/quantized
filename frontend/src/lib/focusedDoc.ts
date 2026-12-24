// Which document the user is working in. The app can show windows in desktop
// windows of their own (plans/MULTI_WINDOW_PLAN.md): several documents, one
// store. A surface that has no element to ask (a dialog opened from a command,
// a menu, an Escape surface) opens in the document that was focused last: the
// one that heard the last press, focus change, key or context-menu request.
//
// Nothing runs at import (so any module may use it without being tied to its order): the main document is noted from
// the first `trackDocument(doc)` of another one, which a host that shows a window in another document calls once, keeping the disposer.
//
// Pure: no store, no React. Falls back to the global document.

import { listen } from "./ownDocument";

const tracked = new Map<Document, () => void>();
const seen = new Set<() => void>();
const setCurrent = (doc: Document | null): void => {
  if (current === doc) return;
  current = doc;
  for (const s of seen) s();
};
const watchers = new Set<(doc: Document, added: boolean) => void>();
let current: Document | null = null;

const NOTICED = ["pointerdown", "focusin", "keydown", "contextmenu"] as const;

/** Start noting which document is in use. Returns the call that stops it. */
export function trackDocument(doc: Document): () => void {
  if (doc !== document) trackDocument(document); // the first other window also starts noting the main one
  const had = tracked.get(doc);
  if (had) return had;
  const note = (): void => setCurrent(doc === document ? null : doc);
  const offs = NOTICED.map((t) => listen(doc, t, note, true));
  const off = (): void => {
    for (const o of offs) o();
    tracked.delete(doc);
    if (current === doc) setCurrent(null);
    for (const w of watchers) w(doc, false);
  };
  tracked.set(doc, off);
  for (const w of watchers) w(doc, true);
  return off;
}

/** Say which document the user is in (a host that has just moved focus to, or away from, a window of its own). */
export function markFocused(doc: Document): void {
  if (tracked.has(doc)) setCurrent(doc === document ? null : doc);
}

/** The document that was focused last (the main one until another is). */
export function focusedDoc(): Document {
  return current && tracked.has(current) ? current : document;
}

/** Call `fn` whenever the focused document changes; returns the call that stops it (the subscription behind `useFocusedDoc`). */
export function subscribeFocusedDoc(fn: () => void): () => void {
  seen.add(fn);
  return () => void seen.delete(fn);
}

/** The clipboard of the window in use. The browser refuses a read or a write from a document that does not have the
 *  focus, so the main window's `navigator.clipboard` fails for a key or a button pressed in another window. */
export function clipboardHere(): Clipboard {
  return (current?.defaultView?.navigator ?? navigator).clipboard; // no DOM is asked in one window
}

/** The first match of `selector` in any document the app is shown in, the main one first. */
export function queryAnywhere<E extends Element = HTMLElement>(selector: string): E | null {
  for (const d of trackedDocs()) {
    const el = d.querySelector<E>(selector);
    if (el) return el;
  }
  return null;
}

/** Every match of `selector` in every document the app is shown in. */
export function queryAllAnywhere<E extends Element = HTMLElement>(selector: string): E[] {
  return trackedDocs().flatMap((d) => Array.from(d.querySelectorAll<E>(selector)));
}

/** Every document the app is shown in, the main one first. */
export function trackedDocs(): Document[] {
  return [document, ...[...tracked.keys()].filter((d) => d !== document)];
}

/** Run `fn(doc, true)` for every document now and every one tracked later, and
 *  `fn(doc, false)` when one is dropped. Returns the call that stops watching
 *  (documents still tracked get `fn(doc, false)` first, so a listener put on
 *  each is taken off each). */
export function watchDocuments(fn: (doc: Document, added: boolean) => void): () => void {
  watchers.add(fn);
  for (const d of trackedDocs()) fn(d, true);
  return () => {
    watchers.delete(fn);
    for (const d of trackedDocs()) fn(d, false);
  };
}

/** Listen for `type` on the WINDOW of every document the app is shown in. The window is remembered at the add: a window
 *  that has closed has no view any more, and asking it again would answer the main window and strip ITS listener. */
export function listenEachWindow<E extends Event = KeyboardEvent>(type: string, fn: (e: E) => void, capture = false): () => void {
  const wins = new Map<Document, Window>();
  return watchDocuments((doc, added) => {
    if (added) {
      const w = doc.defaultView ?? window;
      wins.set(doc, w);
      w.addEventListener(type, fn as EventListener, capture);
    } else {
      wins.get(doc)?.removeEventListener(type, fn as EventListener, capture);
      wins.delete(doc);
    }
  });
}

/** Listen for `type` on every document the app is shown in, now and later; returns the call that stops it. */
export function listenEachDocument<E extends Event = Event>(type: string, fn: (e: E) => void, capture = false): () => void {
  return watchDocuments((doc, added) => {
    if (added) doc.addEventListener(type, fn as EventListener, capture);
    else doc.removeEventListener(type, fn as EventListener, capture);
  });
}

