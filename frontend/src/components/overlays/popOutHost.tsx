// The pop-out host (plans/MULTI_WINDOW_PLAN.md "How it works"): a desktop window made by `window.open("")`, which
// the shell answers with an about:blank window that shares this page's realm and store. A frame draws itself into
// it (store/popouts); this module only opens it, keeps it dressed like the main page, and closes it without leaving
// anything behind. Lazy: the first click loads it.

import { createRoot } from "react-dom/client";

import Toaster from "./Toaster";
import TooltipLayer from "./TooltipLayer";
import { releaseDocumentSurfaces } from "../../lib/escapeStack";
import { markFocused, trackDocument } from "../../lib/focusedDoc";
import { dropDocumentModals } from "../../lib/modalInert";
import { listen } from "../../lib/ownDocument";
import { markPopOutUnsupported, popOutOf, setPopOut } from "../../store/popouts";
import { toast } from "../../store/toasts";

const SAY_NO = "This version cannot open a separate window; update the app to use this.";

/** Copy every attribute of `from` onto `to` and keep doing so (theme, density, zoom, font and accent are attributes). */
function mirrorAttributes(from: HTMLElement, to: HTMLElement): () => void {
  const copy = (): void => {
    for (const a of Array.from(to.attributes)) if (!from.hasAttribute(a.name)) to.removeAttribute(a.name);
    for (const a of Array.from(from.attributes)) if (to.getAttribute(a.name) !== a.value) to.setAttribute(a.name, a.value);
  };
  copy();
  const mo = new MutationObserver(copy);
  mo.observe(from, { attributes: true });
  return () => mo.disconnect();
}

/** Keep the page's stylesheets in `doc`, including those lazy chunks add later (a cloned `href`, which the CSP allows). */
function mirrorStyles(doc: Document, loaded: Promise<void>[]): () => void {
  const made = new Map<Node, HTMLElement>();
  const sync = (): void => {
    const live = new Set<Node>();
    for (const n of Array.from(document.head.children)) {
      const isLink = n.tagName === "LINK" && (n as HTMLLinkElement).rel === "stylesheet";
      if (!isLink && n.tagName !== "STYLE") continue;
      live.add(n);
      if (made.has(n)) continue;
      const copy = doc.createElement(n.tagName.toLowerCase());
      if (isLink) {
        (copy as HTMLLinkElement).rel = "stylesheet";
        (copy as HTMLLinkElement).href = (n as HTMLLinkElement).href;
        loaded.push(new Promise((done) => { copy.addEventListener("load", () => done(), { once: true }); copy.addEventListener("error", () => done(), { once: true }); }));
      } else copy.textContent = n.textContent;
      doc.head.appendChild(copy);
      made.set(n, copy);
    }
    for (const [n, copy] of made) {
      if (!live.has(n)) {
        copy.remove();
        made.delete(n);
      }
    }
  };
  sync();
  const mo = new MutationObserver(sync);
  mo.observe(document.head, { childList: true });
  return () => mo.disconnect();
}

/** Floor of a new window; the reflectometry workspace needs its wide layout. */
const FLOOR = { w: 480, h: 360 };
const WIDE: Readonly<Record<string, readonly [number, number]>> = { "refl-workspace": [1200, 800] };

/** The size to open `id`'s window at: what the tool is on screen now, no less than the floor and no more than the
 *  screen's available size (the floor gives way where the screen is smaller). */
function sizeFor(id: string): { w: number; h: number } {
  const q = CSS.escape(id);
  const on = document.querySelector(`[data-tool-window="${q}"], [data-wl-window="tool:${q}"], [data-wl-window="${q}"]`)?.getBoundingClientRect(); // own-document: main-only (the tool is on screen in the main window)
  const [fw, fh] = WIDE[id] ?? [FLOOR.w, FLOOR.h];
  const fit = (want: number, floor: number, room: number): number => Math.round(Math.min(room, Math.max(floor, want)));
  return { w: fit(on?.width ?? 760, fw, window.screen.availWidth || 1920), h: fit(on?.height ?? 720, fh, window.screen.availHeight || 1080) };
}

/** Ids whose window has been asked for and has not settled yet. */
const opening = new Set<string>();

/** The new window's document is settled: a window from the shell can swap its first blank document for a second one,
 *  so setup waits until the document is complete and has stayed the same one for a moment. */
function settled(win: Window): Promise<Document> {
  return new Promise((resolve) => {
    let seen: Document | null = null;
    let stable = 0;
    const tick = (): void => {
      const d = win.document;
      stable = d === seen && d.readyState === "complete" && d.body ? stable + 1 : 0;
      seen = d;
      if (stable >= 3 || win.closed) resolve(d);
      else setTimeout(tick, 30);
    };
    tick();
  });
}

/** Open `id`'s window, or bring its window forward when it is already out. */
export function openPopOut(id: string, title: string, onBack?: () => void): void {
  const had = popOutOf(id);
  if (had) {
    had.win.focus();
    return;
  }
  if (opening.has(id)) return; // asked twice before the first window has settled
  const size = sizeFor(id);
  const win = window.open("", "", `popup=yes,width=${size.w},height=${size.h}`);
  // Anything but our own blank window (no popup allowed, an old shell, a browser that sent it elsewhere): say so, leave nothing behind.
  if (!win || win.location.href !== "about:blank") {
    win?.close();
    markPopOutUnsupported();
    toast(SAY_NO, "info");
    return;
  }
  opening.add(id);
  void settled(win).then((doc) => dress(id, title, win, doc, onBack));
}

function dress(id: string, title: string, win: Window, doc: Document, onBack?: () => void): void {
  opening.delete(id);
  if (win.closed) return;
  doc.title = title;
  const loaded: Promise<void>[] = [];
  const offs: (() => void)[] = [mirrorStyles(doc, loaded), mirrorAttributes(document.documentElement, doc.documentElement), mirrorAttributes(document.body, doc.body)]; // own-document: main-only (the page whose look the window follows)
  doc.body.style.margin = "0";
  // The window shows nothing until its stylesheets are in (an unstyled page for a moment looks broken): a veil in the page's colour.
  const veil = doc.body.appendChild(doc.createElement("div"));
  veil.dataset.qzVeil = "";
  veil.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:${getComputedStyle(document.body).backgroundColor}`; // own-document: main-only (the colour of the page whose look the window follows)
  void Promise.race([Promise.all(loaded), new Promise((r) => setTimeout(r, 3000))]).then(() => veil.remove());
  const body = doc.body.appendChild(doc.createElement("div"));
  body.className = "qz-popout-root";
  body.style.cssText = "position:fixed;inset:0;";
  const tipHost = doc.body.appendChild(doc.createElement("div"));
  const tips = createRoot(tipHost);
  tips.render(<><TooltipLayer doc={doc} /><Toaster /></>); // toasts and busy or gone messages show where the user is looking
  offs.push(trackDocument(doc));
  let done = false;
  const close = (): void => {
    if (done) return;
    done = true;
    clearInterval(poll);
    // Main first: a surface re-registering when the content goes back finds the main window focused.
    markFocused(document);
    // A dialog standing in the window takes its own cancel path (a confirm resolves false) before the document goes.
    releaseDocumentSurfaces(doc);
    dropDocumentModals(doc);
    setPopOut(id, null);
    onBack?.();
    tips.unmount();
    for (const off of offs) off();
    if (!win.closed) win.close();
    window.focus();
  };
  // The window going away: `closed` is the answer (a pagehide alone can be a document swap), so it is asked a moment after one.
  const gone = (): void => void setTimeout(() => (win.closed || win.document !== doc) && close(), 120);
  offs.push(listen(win, "pagehide", gone), listen(window, "pagehide", close));
  const poll = setInterval(() => win.closed && close(), 300);
  setPopOut(id, { win, doc, body, close, onBack });
  win.focus();
  // A window that draws nothing is never left open: if no frame has appeared after a generous wait, take it back.
  setTimeout(() => {
    if (done || doc.querySelector(".qzk-win-popped")) return;
    close();
    toast("This window cannot be moved to its own window yet.", "info");
  }, 5000);
}
