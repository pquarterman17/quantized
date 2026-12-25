// What the page tells the server over /api/ws, so it can tell a closed tab from
// a sleeping one (src/quantized/presence.py), and the wake-up reconnect. A lazy
// chunk loaded when the socket first opens (lib/lifecycle.ts is eager and the
// bundle has no room). If it never loads the server hears nothing and keeps
// running for the long grace, which loses nothing.

import { toast } from "../store/toasts";

/** `qz` found its default port taken and opened this page on another one
 *  (cli.py). Browser storage is per port, so say where the autosave went. */
export function busyPortHint(search: string): string | null {
  const port = new URLSearchParams(search).get("port_busy");
  if (!port || !/^\d{1,5}$/.test(port)) return null;
  return `Port ${port} was busy (often an earlier qz still running), so this page keeps its own autosave and recent files. The others are not lost: stop the other qz and relaunch.`;
}

/** Per-tab: the id of the page last loaded here (a reload, or a discarded tab
 *  opened again, names it so the server stops waiting for it). */
export const PAGE_KEY = "qz.presence.page";

const pageId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
let previous: string | undefined; // read once, sent once

/** The page this load replaced, or "". A duplicated tab and `window.open` copy
 *  sessionStorage while the original may only be asleep, so it is named only
 *  for a reload or a discarded tab opened again. */
function replaced(): string {
  try {
    const last = sessionStorage.getItem(PAGE_KEY) ?? "";
    sessionStorage.setItem(PAGE_KEY, pageId);
    const load = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const discarded = (document as Document & { wasDiscarded?: boolean }).wasDiscarded;
    return load?.type === "reload" || discarded ? last : "";
  } catch {
    return ""; // storage unavailable: the server waits longer, nothing else changes
  }
}

let socket: WebSocket;
let installed = false;

export function tie(ws: WebSocket, wake: () => void): void {
  socket = ws;
  previous ??= replaced();
  if (ws.readyState === ws.OPEN) {
    ws.send(`hello ${pageId} ${previous}`.trimEnd());
    previous = "";
  }
  if (installed) return;
  installed = true;
  const hint = busyPortHint(location.search);
  if (hint) toast(hint, "info", { ttlMs: 60_000 });
  // A close, a reload and a navigation ask `beforeunload` first. A browser
  // DISCARDING the tab does not, yet runs `pagehide` as for a close (Chromium),
  // so only an unload that was asked about is a goodbye.
  let asked = false;
  window.addEventListener("beforeunload", () => { // own-document: main-only (the page itself, not a pop-out)
    asked = true;
  });
  // `persisted === false` exactly: a page entering the back/forward cache may
  // come back, and the desktop shell's synthetic `pagehide` has no flag.
  window.addEventListener("pagehide", (e) => { // own-document: main-only (the page itself, not a pop-out)
    if (asked && e.persisted === false && socket.readyState === socket.OPEN) socket.send("closing");
  });
  window.addEventListener("pageshow", (e) => { // own-document: main-only (the page itself, not a pop-out)
    if (e.persisted) wake();
  });
  window.addEventListener("online", wake); // own-document: main-only (the page itself, not a pop-out)
  document.addEventListener("resume", wake); // own-document: main-only (the page itself, not a pop-out)
  document.addEventListener("visibilitychange", () => { // own-document: main-only (the page itself, not a pop-out)
    if (document.visibilityState === "visible") wake();
    // Still here and now hidden: that unload was cancelled. Only a hidden tab
    // is discarded. (A real unload runs `pagehide` before this.)
    else asked = false;
  });
}
