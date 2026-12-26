// BUG-053: no edit may land between the answer to the close and the window
// going away. The leave is held where it can take long (stopping jobs, the
// recovery copy, the decision's delivery) on deferreds; nothing waits on a clock.
// What the browser does with `inert` and hit testing is pinned in
// e2e/specs/desktop-close-overlay.spec.ts (jsdom implements neither).

import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { shellCookie } from "../test/fakeShell";
import { openSecondWindow } from "../test/secondWindow";
import { useApp } from "../store/useApp";
import { useToasts } from "../store/toasts";
import { useGlobalShortcuts } from "../useGlobalShortcuts";
import { isModalOpen } from "./appShortcuts";
import { CLOSE_REQUESTED, installCloseGuard } from "./closeGuard";
import { DISMISSIBLE_AFTER_MS } from "./closingOverlay";
import { memoryBackend } from "./autosaveBackend";
import { setAutosaveBackend } from "./autosave";
import "../store/moreActionsReady";

const autosave = vi.hoisted(() => ({ busy: false }));
vi.mock("../useWorkspaceAutosave", () => ({ autosaveBusy: () => autosave.busy }));

interface Gate {
  promise: Promise<void>;
  open: () => void;
}
const gate = (): Gate => {
  let open = () => {};
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
};
const OPEN: Gate = { promise: Promise.resolve(), open: () => {} };

const server = {
  jobs: [] as object[],
  /** Holds the job list: asked before a question, and again while stopping jobs. */
  jobsGate: OPEN,
  /** Holds the reply to `close_decision`. */
  reply: OPEN,
  replyWith: { ok: true } as { ok: boolean; error?: string },
  decisions: [] as { close: boolean; seq: number }[],
};

const realFetch = globalThis.fetch;
let dispose: (() => void) | null = null;
let saves = 0;
let requests = 0;

const reply = (body: object) => new Response(JSON.stringify(body), { status: 200 });

beforeEach(() => {
  Object.assign(server, { jobs: [], jobsGate: OPEN, reply: OPEN, replyWith: { ok: true }, decisions: [] });
  autosave.busy = false;
  saves = 0;
  localStorage.clear();
  setAutosaveBackend(memoryBackend());
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
  document.cookie = `${shellCookie()}=tauri`;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/jobs") {
      await server.jobsGate.promise;
      return reply({ jobs: server.jobs });
    }
    if (url.endsWith("/cancel")) server.jobs = [];
    if (url.endsWith("/close_decision")) {
      server.decisions.push(JSON.parse(String(init?.body)));
      const answer = server.replyWith;
      await server.reply.promise;
      return reply(answer);
    }
    return reply({ ok: true });
  }) as typeof fetch;
});

afterEach(async () => {
  server.jobsGate.open();
  server.reply.open();
  autosave.busy = false;
  dispose?.();
  dispose = null;
  cleanup();
  document.body.innerHTML = "";
  document.cookie = `${shellCookie()}=; Max-Age=0`;
  globalThis.fetch = realFetch;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const install = () => {
  dispose = installCloseGuard();
};
const requestClose = () =>
  act(async () => void window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED, { detail: { seq: ++requests } })));
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => void fireEvent.click(button));
};

const overlay = () => screen.queryByRole("status", { name: "Closing…" });
const isUp = () => overlay() !== null;
const up = () => waitFor(() => expect(isUp()).toBe(true));
const down = () => waitFor(() => expect(isUp()).toBe(false));
const delivered = (n = 1) => waitFor(() => expect(server.decisions).toHaveLength(n));

const dataset = {
  id: "d1",
  name: "run",
  data: { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} },
};

function dirtyNamed(): void {
  useApp.setState({ datasets: [dataset], activeId: "d1" });
  useApp.getState().setCurrentProject({ name: "a.dwk", path: "/p/a.dwk" });
  useApp.getState().markProjectDirty();
}

/** A clean project being closed, held while it stops jobs. */
async function leaving(): Promise<Gate> {
  useApp.setState({ datasets: [dataset], activeId: "d1", saveWorkspace: async () => void saves++ });
  install();
  const jobs = gate();
  let asked = 0;
  const fetched = globalThis.fetch;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    // The first job list answers "may I close?"; the second is the leave's.
    if (String(input) === "/api/jobs" && ++asked === 2) await jobs.promise;
    return fetched(input, init);
  }) as typeof fetch;
  await requestClose();
  await up();
  return jobs;
}

const edit = () => {
  useApp.setState({ datasets: [] });
  useApp.getState().markProjectDirty();
};
const work = () => {
  const s = useApp.getState();
  return { datasets: s.datasets, dirtyRevision: s.dirtyRevision, plotTool: s.plotTool, saves };
};

/** Each way in, wired to something that edits, and the gesture that uses it. */
const ATTEMPTS: [string, () => () => boolean][] = [
  [
    "a key handled at window level",
    () => {
      renderHook(() => useGlobalShortcuts());
      return () => fireEvent.keyDown(document.body, { key: "z" }); // the zoom tool
    },
  ],
  [
    "a menu accelerator (Ctrl+S)",
    () => {
      renderHook(() => useGlobalShortcuts());
      return () => fireEvent.keyDown(document.body, { key: "s", ctrlKey: true });
    },
  ],
  [
    "a click on a Library row",
    () => {
      const row = document.body.appendChild(document.createElement("button"));
      row.addEventListener("click", edit);
      return () => fireEvent.click(row);
    },
  ],
  [
    "a paste",
    () => {
      document.addEventListener("paste", edit, { once: true });
      return () => fireEvent.paste(document.body);
    },
  ],
  [
    "a dropped file",
    () => {
      document.addEventListener("drop", edit, { once: true });
      return () => fireEvent.drop(document.body, { dataTransfer: { types: ["Files"], files: [new File(["1"], "a.csv")] } });
    },
  ],
  [
    "a key a confirm would take in the capture phase",
    () => {
      const onKey = () => edit();
      // Registered after the guard was installed, as a confirm's Enter is.
      queueMicrotask(() => window.addEventListener("keydown", onKey, { capture: true, once: true }));
      return () => fireEvent.keyDown(document.body, { key: "Enter" });
    },
  ],
];

describe("while leaving, nothing changes the work", () => {
  it.each(ATTEMPTS)("%s", async (_, arrange) => {
    const jobs = await leaving();
    const gesture = arrange();
    await act(async () => {});
    const before = work();
    act(() => void gesture());
    expect(work()).toEqual(before);
    // The same gesture, once the window turns out to stay: it does its work.
    await act(async () => jobs.open());
    await down();
    act(() => void gesture());
    expect(work()).not.toEqual(before);
  });

  it("a file dragged over the window is refused, not opened by the webview", async () => {
    await leaving();
    const dataTransfer = { types: ["Files"], dropEffect: "copy" };
    expect(fireEvent.dragOver(document.body, { dataTransfer })).toBe(false); // prevented
    expect(dataTransfer.dropEffect).toBe("none");
    expect(fireEvent.drop(document.body, { dataTransfer })).toBe(false);
  });

  it("the page behind is inert, tool windows with it, and app shortcuts are held", async () => {
    const root = document.body.appendChild(document.createElement("div"));
    const tool = document.body.appendChild(document.createElement("div"));
    tool.dataset.toolWindow = "curve-fit";
    const jobs = await leaving();
    expect([root.hasAttribute("inert"), tool.hasAttribute("inert"), isModalOpen()]).toEqual([true, true, true]);
    await act(async () => jobs.open());
    await down();
    expect([root.hasAttribute("inert"), tool.hasAttribute("inert"), isModalOpen()]).toEqual([false, false, false]);
    expect(document.querySelector(".qz-closing")).toBeNull();
  });

  it.each(["before", "during"])("a pop-out opened %s the leave is covered, inert and deaf", async (when) => {
    let second = when === "before" ? openSecondWindow() : null;
    try {
      const jobs = await leaving();
      second ??= openSecondWindow();
      const { win, host } = second;
      let heard = 0;
      host.addEventListener("click", () => heard++);
      host.addEventListener("keydown", () => heard++);
      const event = (type: string) => new win.Event(type, { bubbles: true, cancelable: true });
      expect(win.document.querySelector(".qz-closing")?.textContent).toContain("Closing…");
      expect(host.hasAttribute("inert")).toBe(true);
      host.dispatchEvent(event("click"));
      host.dispatchEvent(event("keydown"));
      expect(heard).toBe(0);
      await act(async () => jobs.open());
      await down();
      expect(win.document.querySelector(".qz-closing")).toBeNull();
      host.dispatchEvent(event("click"));
      expect(heard).toBe(1);
    } finally {
      second?.close();
    }
  });
});

describe("what it says", () => {
  it("is a focused status named Closing…, saying what is being done, and gives focus back", async () => {
    const field = document.body.appendChild(document.createElement("input"));
    field.focus();
    autosave.busy = false;
    const onHide = () => (autosave.busy = true);
    window.addEventListener("pagehide", onHide, { once: true });
    server.reply = gate();
    const jobs = await leaving();
    expect(document.activeElement).toBe(overlay());
    expect(overlay()?.textContent).toContain("Stopping jobs…");
    await act(async () => jobs.open());
    await waitFor(() => expect(overlay()?.textContent).toContain("Saving recovery data…"));
    autosave.busy = false;
    await waitFor(() => expect(overlay()?.textContent).toContain("Closing the window…"));
    await act(async () => server.reply.open());
    await down();
    expect(document.activeElement).toBe(field);
  });
});

describe("from the choice until the decision is delivered", () => {
  it.each([
    ["Don't save", false],
    ["Save", false],
    ["Close anyway", true],
  ])("%s: not while the question is up, then until the reply", async (choice, job) => {
    if (job) server.jobs = [{ id: "j1", status: "running", progress: 0 }];
    else dirtyNamed();
    const saving = gate();
    useApp.setState({
      saveWorkspace: async () => {
        await saving.promise;
        useApp.getState().markProjectClean();
      },
    });
    server.reply = gate();
    install();
    await requestClose();
    await screen.findByRole("alertdialog");
    expect(isUp()).toBe(false);
    await press(choice);
    if (choice === "Save") {
      expect(isUp()).toBe(false); // not going ahead until the save succeeded
      await act(async () => saving.open());
    }
    await delivered();
    expect(isUp()).toBe(true);
    await act(async () => server.reply.open());
    await down();
  });

  it("with no question, from the job list's answer until the reply", async () => {
    server.jobsGate = gate();
    server.reply = gate();
    install();
    await requestClose();
    expect(isUp()).toBe(false); // whether to ask is not known yet
    await act(async () => server.jobsGate.open());
    await delivered();
    expect(isUp()).toBe(true);
    await act(async () => server.reply.open());
    await down();
  });

  it.each(["Cancel", "Save"])("%s that keeps the window open never puts it up", async (choice) => {
    dirtyNamed();
    useApp.setState({ saveWorkspace: async () => {} }); // the save does not happen
    server.reply = gate();
    install();
    await requestClose();
    await press(choice);
    await delivered();
    expect([server.decisions[0].close, isUp()]).toEqual([false, false]);
  });
});

describe("down again whenever the window stays", () => {
  // The shell does not say whether it took a decision: a stale number and the
  // native "Keep open" look exactly like a delivered close to the page.
  it("the decision was delivered (and perhaps ignored by the shell)", async () => {
    await leaving().then((jobs) => act(async () => jobs.open()));
    await delivered();
    await down();
  });

  it.each([
    ["the shell did not take it", () => (server.replyWith = { ok: false, error: "shell channel is closed" })],
    [
      "the request failed",
      () => {
        const ok = globalThis.fetch;
        globalThis.fetch = vi.fn(async (i: RequestInfo | URL, init?: RequestInit) => {
          if (String(i).endsWith("/close_decision")) throw new TypeError("Failed to fetch");
          return ok(i, init);
        }) as typeof fetch;
      },
    ],
  ])("delivery failed (%s): down, and says so", async (_, fail) => {
    fail();
    install();
    await requestClose();
    await waitFor(() => expect(useToasts.getState().toasts[0]?.msg).toMatch(/^Could not close the window/));
    await down();
  });

  it("leaving itself threw: down, and the shell is told to keep the window", async () => {
    const dispatch = window.dispatchEvent.bind(window);
    vi.spyOn(window, "dispatchEvent").mockImplementation((e) => {
      if (e.type === "pagehide") throw new Error("boom");
      return dispatch(e);
    });
    install();
    await requestClose();
    await delivered();
    expect(server.decisions[0].close).toBe(false);
    await down();
  });

  it("a newer request seen during the delivery is asked on a usable page", async () => {
    dirtyNamed();
    server.reply = gate();
    install();
    await requestClose();
    await press("Don't save");
    await delivered();
    useApp.getState().markProjectDirty(); // the work moved on, so the newer request asks
    await requestClose();
    expect(isUp()).toBe(true);
    await act(async () => server.reply.open());
    await screen.findByRole("alertdialog");
    expect(isUp()).toBe(false);
    expect(document.querySelector("[inert]")).toBeNull();
    await press("Cancel");
    await delivered(2);
    expect(server.decisions[1]).toEqual({ close: false, seq: requests });
  });

  it("dispose lowers it, and it stays down", async () => {
    const jobs = await leaving();
    act(() => dispose?.());
    dispose = null;
    expect(isUp()).toBe(false);
    expect(fireEvent.keyDown(document.body, { key: "a" })).toBe(true);
    await act(async () => jobs.open());
    await delivered(); // the leave goes on as before
    expect(isUp()).toBe(false);
  });

  it("disposed with the question up: the answer does not put it up", async () => {
    dirtyNamed();
    server.reply = gate();
    install();
    await requestClose();
    await screen.findByRole("alertdialog");
    act(() => dispose?.());
    dispose = null;
    await press("Don't save");
    await delivered();
    expect(isUp()).toBe(false);
  });
});

describe("a decision that never gets a reply", () => {
  it("offers a way back after a while, which only lowers the cover", async () => {
    server.reply = gate();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    install();
    await requestClose();
    await act(() => vi.advanceTimersByTimeAsync(DISMISSIBLE_AFTER_MS - 1));
    expect(isUp()).toBe(true);
    expect(screen.queryByRole("button", { name: "Go back to the app" })).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1));
    const back = screen.getByRole("button", { name: "Go back to the app" });
    expect(document.activeElement).toBe(back);
    expect(fireEvent.keyDown(back, { key: "Enter" })).toBe(true); // the button works from the keyboard
    expect(fireEvent.keyDown(back, { key: "z" })).toBe(false); // and nothing else does
    expect(fireEvent.keyDown(document.body, { key: "Enter" })).toBe(false);
    act(() => void fireEvent.click(back));
    expect(isUp()).toBe(false);
    expect(server.decisions).toEqual([{ close: true, seq: requests }]); // nothing more sent
    expect(fireEvent.keyDown(document.body, { key: "z" })).toBe(true);
  });
});

describe("a browser tab", () => {
  it("is never covered, on a close request or on the page going away", async () => {
    document.cookie = `${shellCookie()}=; Max-Age=0`;
    install();
    await requestClose();
    act(() => void window.dispatchEvent(new Event("pagehide")));
    act(() => void window.dispatchEvent(new Event("beforeunload")));
    expect(document.querySelector(".qz-closing")).toBeNull();
    expect(fireEvent.keyDown(document.body, { key: "z" })).toBe(true);
  });
});
