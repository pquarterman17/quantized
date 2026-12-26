import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setShell, shellCookie } from "../test/fakeShell";
import { useApp } from "../store/useApp";
import { useToasts } from "../store/toasts";
import { CLOSE_REQUESTED, installCloseGuard, needsCloseQuestion } from "./closeGuard";
import { memoryBackend } from "./autosaveBackend";
import { setAutosaveBackend } from "./autosave";
import { workflowPrefsSlot } from "./workflowPrefs";
import { parseWorkspace, serializeWorkspace } from "./workspace";
import "../store/moreActionsReady";

const autosave = vi.hoisted(() => ({ busy: false }));
vi.mock("../useWorkspaceAutosave", () => ({ autosaveBusy: () => autosave.busy }));

/** What the shell was told, in order: `[route, body]`. */
let told: [string, unknown][] = [];
const realFetch = globalThis.fetch;
let dispose: (() => void) | null = null;

const dataset = {
  id: "d1",
  name: "run",
  data: { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} },
};

beforeEach(() => {
  told = [];
  autosave.busy = false;
  localStorage.clear();
  setAutosaveBackend(memoryBackend());
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
  document.cookie = `${shellCookie()}=tauri`;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const route = /^\/api\/desktop\/window\/(\w+)$/.exec(String(input))?.[1];
    if (route) told.push([route, JSON.parse(String(init?.body))]);
    // The guard also asks the server's job list before it lets a window close.
    const body = String(input) === "/api/jobs" ? { jobs: [] } : { ok: true };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
});

afterEach(() => {
  dispose?.();
  dispose = null;
  cleanup();
  document.body.innerHTML = "";
  document.cookie = `${shellCookie()}=; Max-Age=0`;
  globalThis.fetch = realFetch;
});

// Each request has the next number, as the shell's have.
let requests = 0;
const requestClose = () =>
  act(async () => void window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED, { detail: { seq: ++requests } })));
const decisions = () => told.filter(([r]) => r === "close_decision").map(([, b]) => (b as { close: boolean }).close);
const dialog = () => screen.findByRole("alertdialog");
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => void fireEvent.click(button));
};
const decided = (close: boolean) => waitFor(() => expect(decisions()).toEqual([close]));

/** A named project with data, edited since its last save. */
function dirtyNamed(): void {
  useApp.setState({ datasets: [dataset] });
  useApp.getState().setCurrentProject({ name: "a.dwk", path: "/p/a.dwk" });
  useApp.getState().markProjectDirty();
}

function install(): void {
  dispose = installCloseGuard();
}

function saving(effect: () => void): { calls: number } {
  const seen = { calls: 0 };
  useApp.setState({
    saveWorkspace: async () => {
      seen.calls++;
      effect();
    },
  });
  return seen;
}

describe("arming", () => {
  it.each(["tauri", "pywebview"])("arms in the %s shell and disarms on dispose", async (shell) => {
    document.cookie = `${shellCookie()}=${shell}`;
    install();
    await waitFor(() => expect(told).toEqual([["close_guard", { armed: true }]]));
    dispose?.();
    dispose = null;
    await waitFor(() => expect(told.at(-1)).toEqual(["close_guard", { armed: false }]));
  });

  it.each([
    ["a shell that cannot guard", { supported: false }, 0],
    ["a shell that refused", {}, 1],
  ])("tells the user about %s only if it is a failure", async (_, extra, toasts) => {
    const reply = { ok: false, error: "no shell window", ...extra };
    globalThis.fetch = vi.fn(async (_: RequestInfo | URL, init?: RequestInit) => {
      told.push(["close_guard", JSON.parse(String(init?.body))]);
      return new Response(JSON.stringify(reply), { status: 200 });
    }) as typeof fetch;
    install();
    dispose?.();
    dispose = null;
    // The disarm is sent only once the arm has been answered and dealt with.
    await waitFor(() => expect(told).toEqual([["close_guard", { armed: true }], ["close_guard", { armed: false }]]));
    expect(useToasts.getState().toasts.filter((x) => x.kind === "danger")).toHaveLength(toasts);
  });

  it("does nothing in a browser tab", async () => {
    document.cookie = `${shellCookie()}=; Max-Age=0`;
    install();
    await requestClose();
    await new Promise((r) => setTimeout(r, 0));
    expect(told).toEqual([]);
  });
});

describe("what needs asking", () => {
  it("a named project only when dirty", () => {
    useApp.setState({ datasets: [dataset] });
    useApp.getState().setCurrentProject({ name: "a.dwk", path: "/p/a.dwk" });
    expect(needsCloseQuestion()).toBe(false);
    useApp.getState().markProjectDirty();
    expect(needsCloseQuestion()).toBe(true);
  });

  it("an unnamed project only when changed since it was restored", () => {
    const text = serializeWorkspace({ ...useApp.getState(), datasets: [dataset] });
    useApp.getState().markProjectDirty(); // the load below counts as a change too
    act(() => useApp.getState().loadWorkspace(parseWorkspace(text)));
    useApp.getState().markProjectDirty();
    act(() => useApp.getState().loadWorkspace(parseWorkspace(text)));
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(needsCloseQuestion()).toBe(false);
    useApp.getState().markProjectDirty();
    expect(needsCloseQuestion()).toBe(true);
  });

  it("never an empty unnamed project, and not with the warning turned off", () => {
    useApp.getState().markProjectDirty();
    expect(needsCloseQuestion()).toBe(false);
    dirtyNamed();
    workflowPrefsSlot.save({ ...workflowPrefsSlot.load(), confirmUnsavedClose: false });
    expect(needsCloseQuestion()).toBe(false);
  });
});

describe("answering a close request", () => {
  it("closes a clean project without asking, after acknowledging", async () => {
    install();
    await requestClose();
    await decided(true);
    expect(told.map(([r]) => r)).toEqual(["close_guard", "close_ack", "close_decision"]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("leaves as a tab would, waiting for the autosave before closing", async () => {
    let hidden = 0;
    const onHide = () => {
      hidden++;
      autosave.busy = true; // the pending autosave it starts
    };
    window.addEventListener("pagehide", onHide);
    install();
    await requestClose();
    await new Promise((r) => setTimeout(r, 120));
    expect(hidden).toBe(1);
    expect(decisions()).toEqual([]);
    autosave.busy = false;
    await decided(true);
    window.removeEventListener("pagehide", onHide);
  });

  it("can be asked again when the decision could not be delivered", async () => {
    const reachable = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith("/close_decision")
        ? new Response(JSON.stringify({ ok: false, error: "shell channel is closed" }), { status: 200 })
        : reachable(input, init),
    ) as typeof fetch;
    install();
    await requestClose();
    await waitFor(() => expect(useToasts.getState().toasts).toHaveLength(1));
    globalThis.fetch = reachable;
    await requestClose();
    await decided(true);
  });

  it("asks about a dirty named project, with Save focused", async () => {
    dirtyNamed();
    install();
    await requestClose();
    expect((await dialog()).textContent).toContain("Save changes to a.dwk?");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Save" }));
    expect(told.at(-1)?.[0]).toBe("close_ack");
  });

  it("asks about a changed unnamed project", async () => {
    useApp.setState({ datasets: [dataset] });
    useApp.getState().markProjectDirty();
    install();
    await requestClose();
    expect((await dialog()).textContent).toContain("Save changes to this project?");
  });

  it("Save, then closes", async () => {
    dirtyNamed();
    const save = saving(() => useApp.getState().markProjectClean());
    install();
    await requestClose();
    await press("Save");
    await decided(true);
    expect(save.calls).toBe(1);
  });

  it("stays open when the save fails or is cancelled, and can be asked again", async () => {
    dirtyNamed();
    saving(() => {});
    install();
    await requestClose();
    await press("Save");
    await decided(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await requestClose();
    await dialog();
  });

  it("Don't save closes without saving", async () => {
    dirtyNamed();
    const save = saving(() => {});
    install();
    await requestClose();
    await press("Don't save");
    await decided(true);
    expect(save.calls).toBe(0);
  });

  it.each(["Cancel", "Escape"])("%s keeps the window open", async (how) => {
    dirtyNamed();
    install();
    await requestClose();
    await dialog();
    if (how === "Cancel") await press("Cancel");
    else await act(async () => void fireEvent.keyDown(document.activeElement!, { key: "Escape" }));
    await decided(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(useApp.getState().projectDirty).toBe(true);
  });

  it("a second request only acknowledges and refocuses the question", async () => {
    dirtyNamed();
    install();
    await requestClose();
    await dialog();
    screen.getByRole("button", { name: "Cancel" }).focus();
    await requestClose();
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(told.filter(([r]) => r === "close_ack")).toHaveLength(2));
    expect(decisions()).toEqual([]);
  });
});

describe("the close prompt's Save when the file cannot be written", () => {
  // Update & Restart asks through the same event, so this is its Save too.
  it("keeps the window open and the work unsaved", async () => {
    const write = vi.fn(async () => ({ ok: false, error: "[WinError 5] Access is denied" }));
    try {
      useApp.setState({ datasets: [dataset] });
      useApp.getState().markProjectDirty();
      install();
      await requestClose();
      await dialog();
      // Over this file's fetch stub, which still answers the window routes.
      setShell({ save_file_dialog: async () => ({ path: "/p/a.dwk" }), write_project_file: write });
      await press("Save");
      await decided(false);
      expect(write).toHaveBeenCalledTimes(1);
      expect(useApp.getState().projectDirty).toBe(true);
      expect(useApp.getState().status).toMatch(/save failed.*unchanged/);
    } finally {
      setShell(null);
    }
  });
});
