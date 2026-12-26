// A close asked for again while the answer to the last one is still on its way to the shell. The shell is
// armed again from the moment it has "keep open", so that request is a NEW question; the page used to
// acknowledge it and show nothing, and the window stayed open with no prompt.
//
// Forced, not repeated (docs/testing.md): the shell's reply to "keep open" is held, the second request is
// dispatched into that window, then the reply is let go.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setAutosaveBackend } from "./autosave";
import { memoryBackend } from "./autosaveBackend";
import { CLOSE_REQUESTED, installCloseGuard } from "./closeGuard";
import { shellCookie } from "../test/fakeShell";
import { useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";
import "../store/moreActionsReady";

vi.mock("../useWorkspaceAutosave", () => ({ autosaveBusy: () => false }));

let told: [string, unknown][] = [];
/** Set to hold the shell's reply to the next decision; call to let it go. */
let hold: { release: () => void; held: Promise<void> } | null = null;
const realFetch = globalThis.fetch;
let dispose: (() => void) | null = null;

beforeEach(() => {
  told = [];
  hold = null;
  localStorage.clear();
  setAutosaveBackend(memoryBackend());
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
  document.cookie = `${shellCookie()}=tauri`;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const route = /^\/api\/desktop\/window\/(\w+)$/.exec(String(input))?.[1];
    if (route) told.push([route, JSON.parse(String(init?.body))]);
    if (route === "close_decision" && hold) await hold.held; // the shell HAS the decision; its reply is late
    const body = String(input) === "/api/jobs" ? { jobs: [] } : { ok: true };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  useApp.setState({ datasets: [{ id: "d1", name: "run", data: { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} } }] });
  useApp.getState().setCurrentProject({ name: "a.dwk", path: "/p/a.dwk" });
  useApp.getState().markProjectDirty();
  dispose = installCloseGuard();
});

afterEach(() => {
  hold?.release();
  dispose?.();
  dispose = null;
  cleanup();
  document.body.innerHTML = "";
  document.cookie = `${shellCookie()}=; Max-Age=0`;
  globalThis.fetch = realFetch;
});

const requestClose = () => act(async () => void window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED)));
const decisions = () => told.filter(([r]) => r === "close_decision").map(([, b]) => (b as { close: boolean }).close);
const acks = () => told.filter(([r]) => r === "close_ack").length;
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => void fireEvent.click(button));
};
function holdReply(): void {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  hold = { release, held };
}

it("forces the re-ask race: a close asked for while \"keep open\" is being delivered is asked about", async () => {
  await requestClose();
  await screen.findByRole("alertdialog");
  holdReply();
  await press("Cancel");
  await waitFor(() => expect(decisions()).toEqual([false])); // sent; the reply is held
  expect(screen.queryByRole("alertdialog")).toBeNull();

  await requestClose(); // into the window
  expect(acks()).toBe(2);
  expect(screen.queryByRole("alertdialog")).toBeNull(); // not before the first answer is over
  await act(async () => hold!.release());

  await screen.findByRole("alertdialog"); // the second request gets its question
  expect(acks()).toBe(2); // and was acknowledged once
  await press("Don't save");
  await waitFor(() => expect(decisions()).toEqual([false, true]));
});

it("a request during a close that is going ahead is not asked about again", async () => {
  await requestClose();
  await screen.findByRole("alertdialog");
  holdReply();
  await press("Don't save");
  await waitFor(() => expect(decisions()).toEqual([true]));
  await requestClose();
  await act(async () => hold!.release());
  await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(decisions()).toEqual([true]);
});
