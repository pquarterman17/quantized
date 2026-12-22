// Double-import guard at the command layer (P3.4 slice 1, 2026-07-26 audit
// gap #1): "Import data…" (⌘O) and "Import & append…" both pre-flight check
// `isImportRunning()` before doing anything else, so clicking either while a
// batch is already running doesn't even pop a file dialog. The real
// chokepoint (store/importDatasets.ts's `runImport`) is covered by its own
// test file — this one is scoped to what fileCommands.ts itself adds:
// - the pre-flight short-circuit (no dialog, a toast instead)
// - import-append's own busy-state bookkeeping around `importFilesAppended`
//   (which lives in useApp.ts, off-limits to this slice, so its guard
//   participation has to be wired here instead)

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildFileCommands } from "./fileCommands";
import { uploadFile } from "../lib/api";
import { openFilePicker } from "../lib/openFilePicker";
import { ALREADY_RUNNING_MSG, isImportRunning, useImportBatch } from "../store/importBatch";
import { resetImportCoreForTests } from "../store/importDatasetsLazy";
import { usePendingOps } from "../store/pendingOps";
import { useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";

vi.mock("../lib/api", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  uploadFile: vi.fn(),
}));
vi.mock("../lib/openFilePicker", async (orig) => ({
  ...(await orig<typeof import("../lib/openFilePicker")>()),
  openFilePicker: vi.fn(),
}));

function findCmd(id: string) {
  const cmd = buildFileCommands(useApp.getState).find((c) => c.id === id);
  if (!cmd) throw new Error(`${id} command not registered`);
  return cmd;
}

function lastToast(): string | undefined {
  return useToasts.getState().toasts.at(-1)?.msg;
}

// The first append loads this chunk; on a busy machine that alone took longer than waitFor's second.
beforeAll(async () => { await import("./fileCommandsLazy"); }, 120_000);

beforeEach(() => {
  vi.mocked(openFilePicker).mockClear();
  vi.mocked(uploadFile).mockClear();
  resetImportCoreForTests();
  useImportBatch.setState({ running: false });
  usePendingOps.setState({ ops: [] });
  useToasts.setState({ toasts: [] });
});

describe('"Import data…" (⌘O) pre-flight guard', () => {
  it("runs the shared import entry normally when nothing is importing", () => {
    findCmd("import").run();
    expect(openFilePicker).toHaveBeenCalledOnce();
  });

  it("short-circuits with a toast, without opening any dialog, while an import runs", () => {
    useImportBatch.setState({ running: true });
    findCmd("import").run();
    expect(openFilePicker).not.toHaveBeenCalled();
    expect(lastToast()).toBe(ALREADY_RUNNING_MSG);
  });
});

describe('"Import & append as one dataset…" pre-flight guard', () => {
  it("opens the file picker normally when nothing is importing", () => {
    findCmd("import-append").run();
    expect(openFilePicker).toHaveBeenCalledOnce();
  });

  it("short-circuits with a toast, without opening the picker, while an import runs", () => {
    useImportBatch.setState({ running: true });
    findCmd("import-append").run();
    expect(openFilePicker).not.toHaveBeenCalled();
    expect(lastToast()).toBe(ALREADY_RUNNING_MSG);
  });

  it("marks the batch running for the duration of importFilesAppended, and registers a pendingOps entry", async () => {
    let resolve!: () => void;
    const pending = new Promise<void>((r) => {
      resolve = r;
    });
    const importFilesAppended = vi.fn(() => pending);
    useApp.setState({ importFilesAppended });

    findCmd("import-append").run();
    const cb = vi.mocked(openFilePicker).mock.calls.at(-1)?.[0];
    if (!cb) throw new Error("openFilePicker was never called");
    const files = [new File(["a"], "a.dat"), new File(["b"], "b.dat")];
    cb(files);

    // The lazy body (fileCommandsLazy.runImportAppend) marks the batch busy
    // and then calls the action, which is held pending: still busy.
    await vi.waitFor(() => expect(isImportRunning()).toBe(true));
    expect(importFilesAppended).toHaveBeenCalled();
    expect(importFilesAppended).toHaveBeenCalledWith(files, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(usePendingOps.getState().ops.map((o) => o.label)).toEqual(["Importing 2 files to append…"]);
    // Row 15: the op now carries a Cancel that aborts the signal handed to the
    // action (behaviour in importAppendCancel.test.ts).
    expect(usePendingOps.getState().ops[0].cancel).toBeTypeOf("function");

    resolve();
    await pending;
    await vi.waitFor(() => expect(isImportRunning()).toBe(false));
    await vi.waitFor(() => expect(usePendingOps.getState().ops).toHaveLength(0));
  });

  it("clears the running guard even when importFilesAppended rejects", async () => {
    let reject!: (e: unknown) => void;
    const pending = new Promise<void>((_r, rj) => {
      reject = rj;
    });
    const importFilesAppended = vi.fn(() => pending);
    useApp.setState({ importFilesAppended });

    findCmd("import-append").run();
    const cb = vi.mocked(openFilePicker).mock.calls.at(-1)?.[0];
    if (!cb) throw new Error("openFilePicker was never called");
    cb([new File(["a"], "a.dat"), new File(["b"], "b.dat")]);
    await vi.waitFor(() => expect(isImportRunning()).toBe(true));
    expect(importFilesAppended).toHaveBeenCalled();

    reject(new Error("boom"));
    await vi.waitFor(() => expect(isImportRunning()).toBe(false));
  });

  it("does nothing when the picker yields no files (no guard left stuck on)", () => {
    findCmd("import-append").run();
    const cb = vi.mocked(openFilePicker).mock.calls.at(-1)?.[0];
    if (!cb) throw new Error("openFilePicker was never called");
    cb([]);
    expect(isImportRunning()).toBe(false);
  });
});

// Review finding 1: before the fix, a COLD importFiles/importPaths call (⌘O,
// drag-drop, Recent files, …) did not claim the guard until its lazy chunk
// had actually loaded and the real `runImport` started — so during that
// window `isImportRunning()` read `false`, and a SEPARATE synchronous
// pre-flight check right here (import-append's `rejectIfImportRunning`)
// could see the guard as free, claim it itself, and proceed; the earlier
// (already in-flight) caller's own `runImport` then refused ITSELF once its
// chunk finally arrived, silently dropping whatever it was importing — the
// order of refusal reversed from what a warm session would ever produce.
describe("cold-import + command-layer guard race (review finding 1)", () => {
  it("a cold drop's importFiles claims the guard before its chunk even loads, so import-append's own pre-flight correctly refuses instead of racing ahead", () => {
    vi.mocked(uploadFile).mockReturnValue(new Promise(() => {})); // never settles; only the synchronous guard state matters here
    void useApp.getState().importFiles([new File(["x"], "dropped.csv")]);

    // The guard is claimed on THIS tick — before the dynamic import() of the
    // real module has had any chance to resolve.
    expect(isImportRunning()).toBe(true);

    findCmd("import-append").run();
    expect(openFilePicker).not.toHaveBeenCalled();
    expect(lastToast()).toBe(ALREADY_RUNNING_MSG);
  });
});
