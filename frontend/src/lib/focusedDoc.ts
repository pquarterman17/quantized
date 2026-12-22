// Which document the user is working in. The app can show windows in desktop
// windows of their own (plans/MULTI_WINDOW_PLAN.md): several documents, one
// store. A surface that has no element to ask (a dialog opened from a command,
// a menu, an Escape surface) opens in the document that was focused last: the
// one that heard the last press, focus change, key or context-menu request.
//
// The main document is tracked from the start. A host that shows a window in
// another document calls `trackDocument(doc)` once and keeps the disposer.
//
// Pure: no store, no React. Falls back to the global document.

import { listen } from "./ownDocument";

const tracked = new Map<Document, () => void>();
const watchers = new Set<(doc: Document, added: boolean) => void>();
let current: Document | null = null;

const NOTICED = ["pointerdown", "focusin", "keydown", "contextmenu"] as const;

/** Start noting which document is in use. Returns the call that stops it. */
export function trackDocument(doc: Document): () => void {
  const had = tracked.get(doc);
  if (had) return had;
  const note = (): void => void (current = doc);
  const offs = NOTICED.map((t) => listen(doc, t, note, true));
  const off = (): void => {
    for (const o of offs) o();
    tracked.delete(doc);
    if (current === doc) current = null;
    for (const w of watchers) w(doc, false);
  };
  tracked.set(doc, off);
  for (const w of watchers) w(doc, true);
  return off;
}

/** The document that was focused last (the main one until another is). */
export function focusedDoc(): Document {
  return current && tracked.has(current) ? current : document;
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

if (typeof document !== "undefined") trackDocument(document);
