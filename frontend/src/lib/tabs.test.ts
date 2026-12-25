// BUG-037: what the page tells the server, and that waking does not sit out the
// reconnect back-off.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { connectLifecycle, useConnection } from "./lifecycle";
import { busyPortHint, PAGE_KEY } from "./tabs";

class FakeSocket {
  static made: FakeSocket[] = [];
  readonly OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.made.push(this);
  }
  send(text: string): void {
    this.sent.push(text);
  }
  open(): void {
    this.readyState = this.OPEN;
    this.onopen?.();
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
}

const last = () => FakeSocket.made[FakeSocket.made.length - 1];

async function settle(): Promise<void> {
  await vi.dynamicImportSettled(); // lib/tabs and lib/staleSession are lazy
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

const beforeunload = () => window.dispatchEvent(new Event("beforeunload"));

function visibility(state: "visible" | "hidden"): void {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
}

function pagehide(persisted: boolean | undefined): void {
  const e = new Event("pagehide");
  if (persisted !== undefined) Object.defineProperty(e, "persisted", { value: persisted });
  window.dispatchEvent(e);
}

// One connection for the file: the listeners are installed once per page load.
beforeAll(async () => {
  vi.stubGlobal("WebSocket", FakeSocket);
  sessionStorage.setItem(PAGE_KEY, "earlier-page");
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "reload" } as PerformanceNavigationTiming]);
  connectLifecycle();
  last().open();
  await settle();
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("server down")));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("presence messages", () => {
  it("introduces the page and remembers its id for the next load", () => {
    const [word, id, was] = last().sent[0].split(" ");
    expect(word).toBe("hello");
    expect(sessionStorage.getItem(PAGE_KEY)).toBe(id);
    expect(was).toBe("earlier-page");
  });

  it("stays silent on the pagehide of a discard, which nothing asked about", () => {
    const ws = last();
    pagehide(false);
    expect(ws.sent).toHaveLength(1);
  });

  it("forgets a cancelled unload once the tab is hidden, where a discard can follow", () => {
    const ws = last();
    beforeunload(); // the user keeps the tab
    visibility("hidden");
    pagehide(false);
    expect(ws.sent).toHaveLength(1);
    visibility("visible");
  });

  it("says closing on a real pagehide only", () => {
    const ws = last();
    beforeunload();
    pagehide(true); // into the back/forward cache: may come back
    pagehide(undefined); // the desktop shell's synthetic event
    expect(ws.sent).toHaveLength(1);
    pagehide(false);
    expect(ws.sent.at(-1)).toBe("closing");
  });

  it.each([
    ["visibilitychange", () => document.dispatchEvent(new Event("visibilitychange"))],
    ["resume", () => document.dispatchEvent(new Event("resume"))],
    ["online", () => window.dispatchEvent(new Event("online"))],
    [
      "a back/forward cache restore",
      () => window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })),
    ],
  ])("reconnects at once on %s", async (_name, fire) => {
    last().close();
    await settle(); // the probe has scheduled the retry
    expect(useConnection.getState().connected).toBe(false);
    const before = FakeSocket.made.length;
    fire(); // no timer advanced
    expect(FakeSocket.made).toHaveLength(before + 1);
    fire(); // already connecting: no second socket
    expect(FakeSocket.made).toHaveLength(before + 1);
    last().open();
    await settle();
    expect(useConnection.getState().connected).toBe(true);
    expect(last().sent[0]).toMatch(/^hello \S+$/); // the predecessor is named once only
    await vi.advanceTimersByTimeAsync(30_000); // the cancelled retry never fires
    expect(FakeSocket.made).toHaveLength(before + 1);
  });
});

describe("a load that replaced nothing", () => {
  it.each(["navigate", "back_forward"])("names no predecessor after %s (a duplicated or opened tab)", async (type) => {
    vi.resetModules();
    vi.useRealTimers();
    sessionStorage.setItem(PAGE_KEY, "still-asleep");
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type } as PerformanceNavigationTiming]);
    const { tie } = await import("./tabs");
    const ws = new FakeSocket("ws://x/api/ws");
    ws.readyState = ws.OPEN;
    tie(ws as unknown as WebSocket, () => {});
    expect(ws.sent[0]).toMatch(/^hello \S+$/);
  });
});

describe("the presence chunk", () => {
  it("is asked for before the socket opens, so a quick close is still said", async () => {
    vi.resetModules();
    vi.useRealTimers();
    let asked = false;
    vi.doMock("./tabs", () => {
      asked = true;
      return { tie: () => {} };
    });
    const fresh = await import("./lifecycle");
    fresh.connectLifecycle(); // never opened
    await vi.dynamicImportSettled();
    expect(asked).toBe(true);
    vi.doUnmock("./tabs");
  });
});

describe("a launch that found its port busy", () => {
  it("says why autosave starts empty, and nothing otherwise", () => {
    expect(busyPortHint("?port_busy=8000")).toContain("Port 8000 was busy");
    expect(busyPortHint("?view=calc")).toBeNull();
    expect(busyPortHint("?port_busy=<b>")).toBeNull();
  });

  it("shows it once, when the page first connects", async () => {
    vi.resetModules();
    vi.useRealTimers();
    history.replaceState(null, "", "/?port_busy=8000");
    const { tie } = await import("./tabs");
    const { useToasts } = await import("../store/toasts");
    const ws = new FakeSocket("ws://x/api/ws");
    ws.readyState = ws.OPEN;
    tie(ws as unknown as WebSocket, () => {});
    tie(ws as unknown as WebSocket, () => {}); // a reconnect
    expect(useToasts.getState().toasts.filter((t) => t.msg.includes("was busy"))).toHaveLength(1);
    history.replaceState(null, "", "/");
  });
});
