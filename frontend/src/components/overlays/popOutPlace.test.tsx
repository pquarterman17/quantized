// A window of its own opens again where it was (plans/MULTI_WINDOW_PLAN.md step 7). The desktop shell is stood in
// for by what it does: it writes `__qzFrame` into the pop-out's window and answers a place with `__qzPlaced`.
import { cleanup, render, waitFor } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { frameOf, placeFor, placeRecorder, popoutPrefsSlot, type Place } from "../../lib/popoutPlace";
import { flushPrefsNow, startPrefsServerSync, stopPrefsServerSync } from "../../lib/prefsServerSync";
import { popOutOf, togglePopOut } from "../../store/popouts";
import ToolWindow from "./ToolWindow";

type Shelled = Window & typeof globalThis & { __qzFrame?: unknown; __qzPlaced?: boolean; titles: string[] };

/** A new blank window; `shell` answers a place at once, as the desktop shell does. */
function blank(shell = true): Shelled {
  const w = new JSDOM("<!doctype html><html><head></head><body></body></html>", { url: "about:blank" }).window as unknown as Shelled;
  w.titles = [];
  let title = "";
  Object.defineProperty(w.document, "title", {
    configurable: true,
    get: () => title,
    set: (v: string) => {
      title = v;
      w.titles.push(v);
      if (shell && v.startsWith("qz-place:")) w.__qzPlaced = true;
    },
  });
  return w;
}

const opens = vi.fn<(url: string, target: string, features: string) => Window>();
let w: Shelled;
const at = (x: number, y: number, more: Partial<Place> = {}): Place => ({ x, y, w: 900, h: 700, max: false, ...more });
const stored = (): Record<string, Place> => JSON.parse(localStorage.getItem("qz.windowPlaces.v1") ?? "{}") as Record<string, Place>;

beforeEach(() => {
  localStorage.clear();
  w = blank();
  opens.mockReset();
  opens.mockImplementation(() => w);
  vi.stubGlobal("open", opens);
});
afterEach(() => {
  popOutOf("t1")?.close();
  popOutOf("t2")?.close();
  cleanup();
  vi.unstubAllGlobals();
});

const tools = () => (
  <>
    <ToolWindow id="t1" title="Curve fit" onClose={() => undefined}>x</ToolWindow>
    <ToolWindow id="t2" title="Peaks" onClose={() => undefined}>y</ToolWindow>
  </>
);
async function openOut(id: string): Promise<void> {
  togglePopOut(id, id === "t1" ? "Curve fit" : "Peaks");
  await waitFor(() => expect(popOutOf(id)).toBeDefined(), { timeout: 3000 });
}
const features = (call = 0): string => opens.mock.calls[call][2];
/** Long enough for the host's next look at the window. */
const looked = () => new Promise((r) => setTimeout(r, 350));

describe("a window of its own opens where it was left", () => {
  it("stores the place the shell reports and asks for it the next time", async () => {
    render(tools());
    w.__qzFrame = at(100, 100);
    await openOut("t1");
    expect(features()).not.toContain("left="); // nothing stored yet: as before
    await looked();
    w.__qzFrame = at(-3000, 40, { max: true }); // moved to the left screen and maximised
    await waitFor(() => expect(stored().t1).toEqual(at(-3000, 40, { max: true })), { timeout: 2000 });
    popOutOf("t1")!.close();

    w = blank();
    await openOut("t1");
    expect(features(1)).toBe("popup=yes,width=900,height=700,left=0,top=0");
    expect(w.titles[0]).toBe("qz-place:-3000,40,900,700,1");
    expect(w.document.title).toBe("Curve fit");
  });

  it("takes the last move when the window is closed before the next look", async () => {
    render(tools());
    w.__qzFrame = at(100, 100);
    await openOut("t1");
    await looked(); // the first look: where it opened
    w.__qzFrame = at(500, 300);
    popOutOf("t1")!.close();
    expect(stored().t1).toEqual(at(500, 300));
  });

  it("never stacks two windows exactly on each other", async () => {
    localStorage.setItem("qz.windowPlaces.v1", JSON.stringify({ t1: at(10, 10), t2: at(10, 10) }));
    render(tools());
    w.__qzFrame = at(10, 10);
    await openOut("t1");
    const second = blank();
    opens.mockImplementation(() => second);
    await openOut("t2");
    expect(second.titles[0]).toBe("qz-place:42,42,900,700,0");
  });

  it("gives a new plot the place of the last plot moved", () => {
    const win = blank() as Shelled;
    const record = placeRecorder("plot:win-a-1", win);
    win.__qzFrame = at(0, 0);
    record();
    win.__qzFrame = at(-1500, 20);
    record();
    expect(placeFor("plot:win-b-1", [])).toEqual(at(-1500, 20));
    expect(placeFor("plot:win-a-1", [])).toEqual(at(-1500, 20));
    expect(placeFor("curvefit", [])).toBeNull();
  });

  it("leaves a stored place alone for a window that was never moved", () => {
    localStorage.setItem("qz.windowPlaces.v1", JSON.stringify({ t1: at(-3000, 40) }));
    const win = blank() as Shelled;
    const record = placeRecorder("t1", win);
    win.__qzFrame = at(792, 336); // its screen is unplugged: the shell centred it
    record();
    record();
    expect(stored().t1).toEqual(at(-3000, 40));
  });

  it("keeps at most 40 places, dropping the oldest", () => {
    for (let i = 0; i < 45; i++) {
      const win = blank() as Shelled;
      const record = placeRecorder(`tool${i}`, win);
      win.__qzFrame = at(0, 0);
      record();
      win.__qzFrame = at(i, i);
      record();
    }
    expect(Object.keys(stored())).toHaveLength(40);
    expect(stored().tool4).toBeUndefined();
    expect(stored().tool44).toEqual(at(44, 44));
  });

  it("is off with the setting: opens as before, keeps the stored places", async () => {
    localStorage.setItem("qz.windowPlaces.v1", JSON.stringify({ t1: at(-3000, 40) }));
    popoutPrefsSlot.save({ restorePlaces: false });
    render(tools());
    w.__qzFrame = at(1, 1);
    await openOut("t1");
    expect(features()).not.toContain("left=");
    w.__qzFrame = at(2, 2);
    await new Promise((r) => setTimeout(r, 700));
    popOutOf("t1")!.close();
    expect(stored().t1).toEqual(at(-3000, 40));
  });

  it("stores nothing in a plain browser", async () => {
    w = blank(false);
    render(tools());
    await openOut("t1");
    await new Promise((r) => setTimeout(r, 700));
    popOutOf("t1")!.close();
    expect(localStorage.getItem("qz.windowPlaces.v1")).toBeNull();
    expect(w.titles).not.toContain(expect.stringContaining("qz-place"));
  });

  it("ignores rubbish in storage and in the window", () => {
    for (const bad of ["not json", "[1]", "7", JSON.stringify({ t1: { x: "1", y: 2, w: 900, h: 700 } }), JSON.stringify({ t1: at(1.5, 2) }), JSON.stringify({ t1: at(1, 2, { w: 0 }) })]) {
      localStorage.setItem("qz.windowPlaces.v1", bad);
      expect(placeFor("t1", []), bad).toBeNull();
    }
    const win = blank() as Shelled;
    for (const bad of [undefined, 3, "x", { x: Number.NaN, y: 0, w: 900, h: 700 }, at(1e9, 0)]) {
      win.__qzFrame = bad;
      expect(frameOf(win)).toBeNull();
    }
  });

  // The desktop app's port, and so its localStorage, can differ from one start to the next.
  it("keeps the places and the setting in the server preferences file", async () => {
    const puts: string[] = [];
    const server = { "qz.windowPlaces.v1": { t1: at(-2000, 80) }, "qz.popoutPrefs": { restorePlaces: true } };
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") puts.push(String(init.body));
      return new Response(JSON.stringify({ slots: server }), { status: 200 });
    });
    await startPrefsServerSync();
    expect(placeFor("t1", [])).toEqual(at(-2000, 80)); // a new origin: taken from the file
    const win = blank();
    const record = placeRecorder("t1", win);
    win.__qzFrame = at(0, 0);
    record();
    win.__qzFrame = at(5, 5);
    record();
    popoutPrefsSlot.save({ restorePlaces: false });
    await flushPrefsNow();
    const sent = (JSON.parse(puts[puts.length - 1]) as { slots: Record<string, unknown> }).slots;
    expect(sent["qz.windowPlaces.v1"]).toMatchObject({ t1: at(5, 5) });
    expect(sent["qz.popoutPrefs"]).toEqual({ restorePlaces: false });
    stopPrefsServerSync();
  });

  // last: it reloads the modules
  it("survives a restart", async () => {
    localStorage.setItem("qz.windowPlaces.v1", JSON.stringify({ t1: at(-2000, 80) }));
    vi.resetModules();
    const fresh = await import("../../lib/popoutPlace");
    expect(fresh.placeFor("t1", [])).toEqual(at(-2000, 80));
  });
});
