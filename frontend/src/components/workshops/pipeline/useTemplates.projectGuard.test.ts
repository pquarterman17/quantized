// Audit 2026-12-26, area 4, D1: "Run recipe on files" must not write into a project opened while it runs.
// Each test holds one of the batch's awaits open with a deferred (docs/testing.md), replaces the project with the
// store action File ▸ Open / New use (`loadWorkspace`), then releases the held call.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeStep } from "../../../lib/pipeline";
import { saveTemplate, toTemplate } from "../../../lib/template";
import type { DataStruct } from "../../../lib/types";
import "../../../store/moreActionsReady"; // loadWorkspace's body
import { usePendingOps } from "../../../store/pendingOps";
import { useToasts } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { useTemplates } from "./useTemplates";

const { uploadMock, fitMock, emitMock } = vi.hoisted(() => ({ uploadMock: vi.fn(), fitMock: vi.fn(), emitMock: vi.fn() }));

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  uploadFile: uploadMock,
  fitModel: fitMock,
  reportEmit: emitMock,
}));

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

/** Hold the `nth` call (1-based) of `mock`: `entered` resolves when the batch is parked in it, `release` lets it go. */
function hold<T>(mock: { mockImplementation: (fn: () => Promise<T>) => unknown }, nth: number, value: T) {
  const entered = deferred<void>();
  const gate = deferred<T>();
  let calls = 0;
  mock.mockImplementation(() => {
    calls += 1;
    if (calls !== nth) return Promise.resolve(value);
    entered.resolve();
    return gate.promise;
  });
  return { entered: entered.promise, release: () => gate.resolve(value) };
}

const data = (): DataStruct => ({ time: [1, 2, 3], values: [[2], [4], [6]], labels: ["I"], units: [""], metadata: {} });
const FIT = { params: [2, 0], R2: 1, exitFlag: 1 };
const TEMPLATE = toTemplate(
  "linear flow",
  [
    makeStep("expression", "Add column d", 'qz.addColumn("d", "A * 2")', { name: "d", expr: "A * 2" }),
    makeStep("fit", "Fit Linear", 'qz.fit("Linear")', { model: "Linear" }),
  ],
  ["slope", "intercept", "R2"],
);
const FILES = ["a.dat", "b.dat", "c.dat"].map((name) => new File(["x,y\n1,2\n"], name));
const OTHER = { id: "other-1", name: "the other project's sheet", data: data() };

const toastsSaying = (part: string) => useToasts.getState().toasts.filter((t) => t.msg.includes(part));
const names = () => useApp.getState().datasets.map((d) => d.name);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useToasts.setState({ toasts: [] });
  usePendingOps.setState({ ops: [] });
  uploadMock.mockImplementation(() => Promise.resolve(data()));
  fitMock.mockImplementation(() => Promise.resolve(FIT));
  emitMock.mockImplementation(() => Promise.resolve({ report: { html: "" } }));
  useApp.getState().loadWorkspace({ datasets: [] });
  useApp.setState({ macroSteps: [], macroRecording: false, pipelineRunning: false });
  saveTemplate(TEMPLATE);
});

/** Start the batch, replace the project while `held` is open, release, and let the batch end. */
async function replaceWhile(held: { entered: Promise<void>; release: () => void }) {
  const { result } = renderHook(() => useTemplates());
  let running!: Promise<void>;
  act(() => void (running = result.current.runBatch("linear flow", FILES)));
  await act(async () => void (await held.entered));
  const inOld = names();
  act(() => useApp.getState().loadWorkspace({ datasets: [OTHER] }));
  const opened = useApp.getState();
  await act(async () => {
    held.release();
    await expect(running).resolves.toBeUndefined(); // nothing throws
  });
  return { result, opened, inOld };
}

function expectUntouched(opened: ReturnType<typeof useApp.getState>) {
  const now = useApp.getState();
  expect(now.datasets).toBe(opened.datasets); // not one write: the very same list
  expect(now.reports).toBe(opened.reports);
  expect(now.history).toBe(opened.history);
  expect(now.future).toBe(opened.future);
  expect(now.activeId).toBe(opened.activeId);
  expect(now.docEpoch).toBe(opened.docEpoch);
  expect(now.pipelineRunning).toBe(false);
  expect(toastsSaying("another project was opened")).toHaveLength(1);
  expect(toastsSaying("batch done")).toHaveLength(0);
  expect(toastsSaying("batch cancelled")).toHaveLength(0);
  expect(usePendingOps.getState().ops).toEqual([]);
}

describe("Run recipe on files: a project opened meanwhile gets nothing of the batch (audit D1)", () => {
  it("replaced while the second file uploads: no later file, no summary sheet, one notice", async () => {
    const { result, opened, inOld } = await replaceWhile(hold(uploadMock, 2, data()));
    expect(inOld).toEqual(["a.dat"]); // the first file was finished in the project it belonged to
    expectUntouched(opened);
    expect(uploadMock).toHaveBeenCalledTimes(2); // c.dat is never read
    expect(toastsSaying("another project was opened")[0].msg).toMatch(/2 of 3 files were not processed/);
    expect(result.current.batch).toBeNull();
  });

  it("replaced while a step's fit is on the server: the fit result, its report and the rest are dropped", async () => {
    const { opened } = await replaceWhile(hold(fitMock, 1, FIT));
    expectUntouched(opened);
    expect(emitMock).not.toHaveBeenCalled();
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(toastsSaying("another project was opened")[0].msg).toMatch(/3 of 3 files were not processed/);
  });

  it("replaced while the fit report renders: the report is not added to the other project", async () => {
    const { opened } = await replaceWhile(hold(emitMock, 1, { report: { html: "" } }));
    expectUntouched(opened);
    expect(uploadMock).toHaveBeenCalledTimes(1);
  });

  it("cancelled and THEN replaced: no 'cancelled' summary sheet lands in the other project either", async () => {
    const held = hold(uploadMock, 2, data());
    const { result } = renderHook(() => useTemplates());
    let running!: Promise<void>;
    act(() => void (running = result.current.runBatch("linear flow", FILES)));
    await act(async () => void (await held.entered));
    act(() => usePendingOps.getState().ops[0]?.cancel?.());
    act(() => useApp.getState().loadWorkspace({ datasets: [OTHER] }));
    const opened = useApp.getState();
    await act(async () => { held.release(); await expect(running).resolves.toBeUndefined(); });
    expectUntouched(opened);
  });

  it("the same project all along: every file, the summary sheet and the usual toast, as before", async () => {
    const held = hold(uploadMock, 2, data());
    const { result } = renderHook(() => useTemplates());
    let running!: Promise<void>;
    act(() => void (running = result.current.runBatch("linear flow", FILES)));
    await act(async () => void (await held.entered));
    await act(async () => { held.release(); await running; });
    expect(names()).toEqual(["a.dat", "b.dat", "c.dat", "linear flow summary (3 files)"]);
    expect(useApp.getState().reports).toHaveLength(3);
    expect(toastsSaying("batch done — 3 file(s)")).toHaveLength(1);
    expect(toastsSaying("another project was opened")).toHaveLength(0);
    expect(useApp.getState().pipelineRunning).toBe(false);
  });

  it("cancelled in the same project: the finished file and its 'cancelled' summary are kept, as before", async () => {
    const held = hold(uploadMock, 2, data());
    const { result } = renderHook(() => useTemplates());
    let running!: Promise<void>;
    act(() => void (running = result.current.runBatch("linear flow", FILES)));
    await act(async () => void (await held.entered));
    act(() => usePendingOps.getState().ops[0]?.cancel?.());
    await act(async () => { held.release(); await running; });
    expect(names()).toEqual(["a.dat", "linear flow summary (1/3, cancelled)"]);
    expect(toastsSaying("batch cancelled — kept 1 completed file")).toHaveLength(1);
    expect(toastsSaying("another project was opened")).toHaveLength(0);
  });
});
