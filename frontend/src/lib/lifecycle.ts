// Ported from fermiviewer frontend/src/lib/lifecycle.ts (shared platform code —
// keep in sync). Client-presence socket: holds /api/ws open so the backend can
// track live tabs and stop when the last one closes (lib/tabs.ts).
// Reconnects with backoff so a dev backend restart doesn't strand the page.
// Connection state feeds the status bar's connected/offline segment.
//
// quantized divergence (soak test): after a close, the lazy `./staleSession`
// probe decides between retrying and stopping with a reload hint (`stale`)
// — a relaunched `qz` refuses this page's old token forever.

import { create } from "zustand";

export const useConnection = create<{ connected: boolean; stale: string | null }>(() => ({
  connected: false,
  stale: null,
}));

export function connectLifecycle(): void {
  let delay = 500;
  let timer = 0; // a pending retry
  // Asked for now, not at `onopen`: by then the request queues behind the app's
  // own, and until `tie` runs a close goes unsaid and the server waits.
  const tabs = import("./tabs").catch(() => null);

  const retry = () => {
    timer = window.setTimeout(connect, delay);
    delay = Math.min(delay * 2, 8000);
  };

  // The page woke or the network is back: do not sit out the back-off.
  const wake = () => {
    delay = 500;
    if (!timer) return;
    clearTimeout(timer);
    connect();
  };

  const connect = () => {
    timer = 0;
    // http: -> ws:, https: -> wss:
    const ws = new WebSocket(`${location.protocol.replace("http", "ws")}//${location.host}/api/ws`);
    ws.onopen = () => {
      delay = 500;
      useConnection.setState({ connected: true });
      void tabs.then((m) => m?.tie(ws, wake));
    };
    ws.onclose = () => {
      useConnection.setState({ connected: false });
      import("./staleSession").then((m) => m.probeSession(retry), retry);
    };
    ws.onerror = () => ws.close();
  };

  connect();
}
