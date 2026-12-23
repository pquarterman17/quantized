// The document and window that OWN an element.
//
// The app can show a window in a desktop window of its own (see
// plans/MULTI_WINDOW_PLAN.md). That second window is a second DOCUMENT in the
// same JavaScript realm and the same store, but it is a different Window: a
// listener put on the global `document` or `window` never hears it, a
// `ResizeObserver` made by the main page never fires for its elements, and
// `x instanceof HTMLElement` is false for an element that lives there. Code
// that touches the DOM therefore asks the ELEMENT it works on which document,
// window, observer class and pixel ratio to use, through the functions below.
//
// Pure: no store, no React. Every function falls back to the global document
// and window, so in one window (and under jsdom) it behaves exactly like the
// direct call it replaces. `architecture` guards (ownDocument.ratchet.test.ts)
// count the direct uses that remain and refuse new ones outside this file.

/** The document that owns `n` (`n` itself when it is a document). */
export function ownerDoc(n?: Node | null): Document {
  if (!n) return document;
  return n.nodeType === 9 ? (n as Document) : (n.ownerDocument ?? document);
}

/** The window that shows `n`; the main window when `n` is detached or absent. */
export function ownerWin(n?: Node | null): Window {
  const doc = ownerDoc(n);
  // The main document maps to the global `window` itself (not to
  // `document.defaultView`, which can be a different object under test
  // doubles), so one window behaves exactly like the direct `window` call.
  return doc === document ? window : (doc.defaultView ?? window);
}

/** True for an element of ANY document. `x instanceof Element` is false for
 *  an element made in another window, because each window has its own classes. */
export function isElement(x: unknown): x is Element {
  return typeof x === "object" && x !== null && (x as Node).nodeType === 1;
}

const XHTML = "http://www.w3.org/1999/xhtml";

/** True for an HTML element of ANY document, optionally of one tag. The
 *  replacement for `x instanceof HTMLElement` / `HTMLCanvasElement` /
 *  `HTMLInputElement`, which are classes of the main window only. */
export function isHtml(x: unknown): x is HTMLElement;
export function isHtml<K extends keyof HTMLElementTagNameMap>(x: unknown, tag: K): x is HTMLElementTagNameMap[K];
export function isHtml(x: unknown, tag?: string): boolean {
  return isElement(x) && x.namespaceURI === XHTML && (tag === undefined || x.localName === tag);
}

/** The pixels-per-CSS-pixel of the screen `n` is shown on. Windows on two
 *  monitors can differ; the main window's value is wrong for the other. */
export function pxRatioOf(n?: Node | null): number {
  return ownerWin(n).devicePixelRatio || 1;
}

type Opts = boolean | AddEventListenerOptions;

/** Add a listener and get back the call that removes it (same target, type,
 *  function and capture flag), so an effect is `return listen(...)`. Name the
 *  target you mean: `listen(ownerDoc(el), "pointerup", f)` for a drag that must
 *  end in the element's own window, never the global `document`. */
export function listen<K extends keyof WindowEventMap>(
  t: Window, type: K, fn: (e: WindowEventMap[K]) => void, opts?: Opts): () => void;
export function listen<K extends keyof DocumentEventMap>(
  t: Document, type: K, fn: (e: DocumentEventMap[K]) => void, opts?: Opts): () => void;
export function listen<K extends keyof HTMLElementEventMap>(
  t: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: Opts): () => void;
export function listen(t: EventTarget, type: string, fn: (e: Event) => void, opts?: Opts): () => void;
export function listen(t: EventTarget, type: string, fn: (e: never) => void, opts?: Opts): () => void {
  t.addEventListener(type, fn as EventListener, opts);
  return () => t.removeEventListener(type, fn as EventListener, opts);
}

/** Observe the size of one or more elements with a `ResizeObserver` made by
 *  the window that shows them (one made by another window never reports).
 *  Returns the disconnect call. Where there is no `ResizeObserver` (jsdom) it
 *  observes nothing and still returns a callable disposer. */
export function observeResize(
  target: Element | null | undefined | readonly (Element | null | undefined)[],
  cb: ResizeObserverCallback,
  options?: ResizeObserverOptions,
): () => void {
  const els = ([] as (Element | null | undefined)[]).concat(target as never).filter(isElement);
  const RO = (ownerWin(els[0]) as Window & typeof globalThis).ResizeObserver as typeof ResizeObserver | undefined;
  if (!RO || els.length === 0) return () => undefined;
  const observer = new RO(cb);
  for (const el of els) observer.observe(el, options);
  // A window moved to a monitor of another scaling (lib/followMonitor): observing again reports every element once more, so a canvas that
  // sizes itself by the ratio is drawn again.
  const win = ownerWin(els[0]);
  const again = (): void => els.forEach((el) => (observer.unobserve(el), observer.observe(el, options)));
  win.addEventListener("qz-pxratio", again);
  return () => (observer.disconnect(), win.removeEventListener("qz-pxratio", again));
}
