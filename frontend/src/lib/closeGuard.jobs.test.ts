// Closing a desktop window while a job runs: the prompt names it (the server's
// job list holds every window's jobs), and "Close anyway" stops it first.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { shellCookie } from "../test/fakeShell";
import { useApp } from "../store/useApp";
import { useToasts } from "../store/toasts";
import { CLOSE_REQUESTED, installCloseGuard } from "./closeGuard";
import { jobsLine, runningJobs, type RunningJob } from "./closeJobs";
import { startConvert } from "./api/convertQuick";
import { memoryBackend } from "./autosaveBackend";
import { setAutosaveBackend } from "./autosave";
import { workflowPrefsSlot } from "./workflowPrefs";
import "../store/moreActionsReady";

vi.mock("../useWorkspaceAutosave", () => ({ autosaveBusy: () => false }));

/** The question cannot be shown (as when its code does not load). */
const dialog = vi.hoisted(() => ({ fails: false }));
vi.mock("../components/overlays/UnsavedCloseDialog", async (original) => {
  const real = await original<typeof import("../components/overlays/UnsavedCloseDialog")>();
  const openUnsavedCloseDialog: typeof real.openUnsavedCloseDialog = (options) => {
    if (dialog.fails) throw new Error("Failed to fetch dynamically imported module");
    return real.openUnsavedCloseDialog(options);
  };
  return { ...real, openUnsavedCloseDialog };
});

const CONVERT: RunningJob = { id: "c1", status: "running", progress: 7 / 40, label: "Convert files", total: 40, unit: "files" };
const SENTENCE = "Convert files is still running (7 of 40 files). Closing stops it.";

let jobs: RunningJob[] = [];
let listFails = false;
/** Answers a held POST /api/convert/run; the job is listed only then. */
let answerStart: (() => void) | null = null;
/** `cancel <id>` and `decision <close>`, in the order the guard sent them. */
let sent: string[] = [];
/** Holds the shell's reply to the next decisions; null: answered at once. */
let held: { promise: Promise<void>; open: () => void } | null = null;
function holdReply(): void {
  let open = () => {};
  const promise = new Promise<void>((resolve) => (open = resolve));
  held = { promise, open };
}
const realFetch = globalThis.fetch;
let dispose: (() => void) | null = null;

beforeEach(() => {
  jobs = [{ ...CONVERT }];
  listFails = false;
  sent = [];
  held = null;
  dialog.fails = false;
  localStorage.clear();
  setAutosaveBackend(memoryBackend());
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
  document.cookie = `${shellCookie()}=tauri`;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url === "/api/jobs") return listFails ? new Response("", { status: 500 }) : reply({ jobs });
    if (url === "/api/convert/run") {
      await new Promise<void>((resolve) => (answerStart = resolve));
      jobs = [{ ...CONVERT, progress: 0 }];
      return reply({ job_id: "c1" });
    }
    const cancel = /^\/api\/jobs\/(\w+)\/cancel$/.exec(url)?.[1];
    if (cancel) {
      sent.push(`cancel ${cancel}`);
      jobs = jobs.map((j) => (j.id === cancel ? { ...j, status: "cancelled" } : j));
    }
    if (url.endsWith("/close_decision")) {
      sent.push(`decision ${(JSON.parse(String(init?.body)) as { close: boolean }).close}`);
      await held?.promise;
    }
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

// Each request has the next number, as the shell's have.
let requests = 0;
const requestClose = () =>
  act(async () => void window.dispatchEvent(new CustomEvent(CLOSE_REQUESTED, { detail: { seq: ++requests } })));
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

describe("closing before the server has answered a job's start", () => {
  const RUN = {} as Parameters<typeof startConvert>[0];

  it("asks, and Close anyway stops the job once it is listed", async () => {
    jobs = [];
    const started = startConvert(RUN); // held behind the previews
    await requestClose();
    expect(await text()).toContain("Convert files is still waiting to start. Closing stops it.");
    await press("Close anyway");
    expect(sent).toEqual([]); // not closed: there is no job to stop yet
    await act(async () => answerStart!());
    await started;
    await said(["cancel c1", "decision true"]);
  });

  it("does not count it twice while its own answer is on the way, nor after a failed start", async () => {
    const started = startConvert(RUN);
    expect((await runningJobs())!.map((j) => j.id)).toEqual(["c1"]);
    answerStart!();
    await started;
    jobs = [];
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) =>
      String(url) === "/api/jobs" ? new Response(JSON.stringify({ jobs }), { status: 200 }) : new Response("{}", { status: 500 }),
    ) as typeof fetch;
    await expect(startConvert(RUN)).rejects.toThrow();
    expect(await runningJobs()).toEqual([]);
  });
});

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

  it("Close anyway about a job is not an answer about the work", async () => {
    dirty();
    workflowPrefsSlot.save({ ...workflowPrefsSlot.load(), confirmUnsavedClose: false });
    await requestClose();
    expect(await text()).not.toContain("Save changes");
    await press("Close anyway");
    await said(["cancel c1", "decision true"]);
    // The window stayed (say the decision was not taken) and the warning is turned on: same work, never asked about.
    workflowPrefsSlot.save({ ...workflowPrefsSlot.load(), confirmUnsavedClose: true });
    await requestClose();
    expect(await text()).toContain("Save changes to a.dwk?");
    expect(sent).toEqual(["cancel c1", "decision true"]);
  });

  // "Don't save", its close not taken by the shell (it held a newer request);
  // the newer request is then about a job only, and is answered "Keep open".
  // That takes "Don't save" back: the same work is asked about again.
  it.each(["after", "during"])("Keep open takes back an earlier Don't save: asked again, pressed %s its delivery", async (when) => {
    jobs = [];
    dirty();
    await requestClose();
    expect(await text()).toContain("Save changes to a.dwk?");
    holdReply();
    await press("Don't save");
    await said(["decision true"]);
    await requestClose(); // the newer request, while that close is on its way
    jobs = [{ ...CONVERT }];
    await act(async () => held!.open());
    expect(await text()).toContain(SENTENCE);
    expect(await text()).not.toContain("Save changes");
    holdReply();
    await press("Keep open");
    await said(["decision true", "decision false"]);
    jobs = [];
    if (when === "during") await requestClose();
    await act(async () => held!.open());
    // "after": the page has the reply and is idle.
    if (when === "after") await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    if (when === "after") await requestClose();
    expect(await text()).toContain("Save changes to a.dwk?"); // the work is unchanged
    expect(sent).toEqual(["decision true", "decision false"]);
  });

  // As above, but the job question for the newer request cannot be shown: the
  // page says so and stays open, and that too takes "Don't save" back.
  it.each(["after", "during"])("a question that cannot be shown takes back an earlier Don't save: asked again, pressed %s the keep-open's delivery", async (when) => {
    jobs = [];
    dirty();
    await requestClose();
    expect(await text()).toContain("Save changes to a.dwk?");
    holdReply();
    await press("Don't save");
    await said(["decision true"]);
    await requestClose(); // the newer request, while that close is on its way
    jobs = [{ ...CONVERT }];
    dialog.fails = true;
    const closing = held!;
    holdReply(); // for the keep-open that follows
    await act(async () => closing.open());
    await said(["decision true", "decision false"]);
    expect(useToasts.getState().toasts.map((t) => t.msg).join(" ")).toContain("Could not ask about unsaved changes");
    dialog.fails = false;
    jobs = [];
    if (when === "during") await requestClose();
    await act(async () => held!.open());
    if (when === "after") await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    if (when === "after") await requestClose();
    expect(await text()).toContain("Save changes to a.dwk?"); // the work is unchanged
    expect(sent).toEqual(["decision true", "decision false"]);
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
