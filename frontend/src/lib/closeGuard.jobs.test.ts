// Closing a desktop window while a job runs: the prompt names it (the server's
// job list holds every window's jobs), and "Close anyway" stops it first.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { shellCookie } from "../test/fakeShell";
import { useApp } from "../store/useApp";
import { useToasts } from "../store/toasts";
import { CLOSE_REQUESTED, installCloseGuard } from "./closeGuard";
import { jobsLine, type RunningJob } from "./closeJobs";
import { memoryBackend } from "./autosaveBackend";
import { setAutosaveBackend } from "./autosave";
import "../store/moreActionsReady";

vi.mock("../useWorkspaceAutosave", () => ({ autosaveBusy: () => false }));

const CONVERT: RunningJob = { id: "c1", status: "running", progress: 7 / 40, label: "Convert files", total: 40, unit: "files" };
const SENTENCE = "Convert files is still running (7 of 40 files). Closing stops it.";

let jobs: RunningJob[] = [];
let listFails = false;
/** `cancel <id>` and `decision <close>`, in the order the guard sent them. */
let sent: string[] = [];
const realFetch = globalThis.fetch;
let dispose: (() => void) | null = null;

beforeEach(() => {
  jobs = [{ ...CONVERT }];
  listFails = false;
  sent = [];
  localStorage.clear();
  setAutosaveBackend(memoryBackend());
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
  document.cookie = `${shellCookie()}=tauri`;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url === "/api/jobs") return listFails ? new Response("", { status: 500 }) : reply({ jobs });
    const cancel = /^\/api\/jobs\/(\w+)\/cancel$/.exec(url)?.[1];
    if (cancel) {
      sent.push(`cancel ${cancel}`);
      jobs = jobs.map((j) => (j.id === cancel ? { ...j, status: "cancelled" } : j));
    }
    if (url.endsWith("/close_decision")) sent.push(`decision ${(JSON.parse(String(init?.body)) as { close: boolean }).close}`);
    return reply({ ok: true });
  }) as typeof fetch;
  dispose = installCloseGuard();
});

afterEach(() => {
  dispose?.();
  cleanup();
  document.body.innerHTML = "";
  document.cookie = `${shellCookie()}=; Max-Age=0`;
  globalThis.fetch = realFetch;
});

const requestClose = () => act(async () => void window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED)));
const text = async () => (await screen.findByRole("alertdialog")).textContent ?? "";
const press = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => void fireEvent.click(button));
};
const said = (expected: string[]) => waitFor(() => expect(sent).toEqual(expected));

function dirty(): void {
  useApp.setState({ datasets: [{ id: "d", name: "d", data: { time: [1], values: [[1]], labels: ["y"], units: [""], metadata: {} } }] });
  useApp.getState().setCurrentProject({ name: "a.dwk", path: "/p/a.dwk" });
  useApp.getState().markProjectDirty();
}

describe("closing while a job runs", () => {
  it("asks, with the work saved, and Keep open leaves the job alone", async () => {
    await requestClose();
    expect(await text()).toContain(SENTENCE);
    expect(await text()).not.toContain("not been saved");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep open" }));
    await press("Keep open");
    await said(["decision false"]);
  });

  it("Close anyway stops the job before the window is let go", async () => {
    await requestClose();
    await text();
    await press("Close anyway");
    await said(["cancel c1", "decision true"]);
  });

  it("is one prompt when there is unsaved work too", async () => {
    dirty();
    await requestClose();
    expect(await text()).toContain("Save changes to a.dwk?");
    expect(await text()).toContain(SENTENCE);
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    await press("Don't save");
    await said(["cancel c1", "decision true"]);
  });

  it("says so when the job list cannot be read", async () => {
    listFails = true;
    await requestClose();
    expect(await text()).toContain("Could not check whether a job is still running.");
    await press("Keep open");
    await said(["decision false"]);
  });

  it("stops saying closing ends a job once it has finished", async () => {
    await requestClose();
    await text();
    jobs = [];
    await screen.findByText("The job has finished.", undefined, { timeout: 3000 });
    expect(screen.queryByRole("button", { name: "Close anyway" })).toBeNull();
    await press("Close");
    await said(["decision true"]);
  });
});

describe("work that arrives behind a prompt with no save question", () => {
  it("is asked about before the window is let go", async () => {
    useApp.getState().setCurrentProject({ name: "a.dwk", path: "/p/a.dwk" });
    await requestClose();
    await text();
    // The result lands behind the prompt (the mocked autosave hook would mark it dirty).
    await act(async () => useApp.getState().markProjectDirty());
    jobs = [];
    await screen.findByText("The job has finished.", undefined, { timeout: 3000 });
    await press("Close");
    expect(await screen.findByText("Save changes to a.dwk?")).toBeTruthy();
    expect(sent).toEqual([]);
    await press("Cancel");
    await said(["decision false"]);
  });
});

describe("the sentence", () => {
  it.each([
    [[{ id: "a", status: "running", progress: 0.45, label: "Reflectivity fit" }], "Reflectivity fit is still running (45%). Closing stops it."],
    [[{ id: "a", status: "pending", progress: 0, label: "Peak batch" }], "Peak batch is still waiting to start. Closing stops it."],
    [
      [CONVERT, { id: "b", status: "running", progress: 0, label: "Global fit" }],
      "2 jobs are not finished: Convert files (7 of 40 files), Global fit. Closing stops them.",
    ],
  ])("names %#", (list, line) => expect(jobsLine(list)).toBe(line));
});
