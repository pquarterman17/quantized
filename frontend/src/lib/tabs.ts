// What the page tells the server over /api/ws, so it can tell a closed tab from
// a sleeping one (src/quantized/presence.py), and the wake-up reconnect. A lazy
// chunk loaded when the socket first opens (lib/lifecycle.ts is eager and the
// bundle has no room). If it never loads the server hears nothing and keeps
// running for the long grace, which loses nothing.

/** Per-tab: the id of the page last loaded here (a reload, or a discarded tab
 *  opened again, names it so the server stops waiting for it). */
export const PAGE_KEY = "qz.presence.page";

const pageId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
let previous = "";
try {
  previous = sessionStorage.getItem(PAGE_KEY) ?? "";
  sessionStorage.setItem(PAGE_KEY, pageId);
} catch {
  /* storage unavailable: the server waits longer, nothing else changes */
}

let socket: WebSocket;
let installed = false;

export function tie(ws: WebSocket, wake: () => void): void {
  socket = ws;
  if (ws.readyState === ws.OPEN) ws.send(`hello ${pageId} ${previous}`.trimEnd());
  if (installed) return;
  installed = true;
  // `persisted === false` exactly: a page entering the back/forward cache may
  // come back, and the desktop shell's synthetic `pagehide` has no flag.
  window.addEventListener("pagehide", (e) => {
    if (e.persisted === false && socket.readyState === socket.OPEN) socket.send("closing");
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) wake();
  });
  window.addEventListener("online", wake);
  document.addEventListener("resume", wake);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") wake();
  });
}
