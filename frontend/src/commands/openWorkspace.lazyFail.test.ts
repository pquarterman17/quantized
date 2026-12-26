// The Open/Append-workspace commands load lib/openWorkspaceReplace.ts (the
// replace-and-confirm half) once a picked `.dwk` has parsed (bundle diet
// slice 17, plans/BUNDLE_HEADROOM.md). A half that will not load reports in
// the same "<verb> failed: …" status line a parse failure does, and nothing
// is replaced, appended or asked.
// Its own file because `vi.doMock` must be registered before the first load
// of the half (the other open-workspace suites load it).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildFileCommands } from "./fileCommands";
import { openFilePicker } from "../lib/openFilePicker";
import type { Dataset } from "../lib/types";
import { WORKSPACE_FORMAT } from "../lib/workspace";
import { useImportBatch } from "../store/importBatch";
import { useApp } from "../store/useApp";
import { openUnsavedCloseDialog as asked } from "../test/saveQuestion";

vi.mock("../components/overlays/UnsavedCloseDialog", () => import("../test/saveQuestion"));
vi.mock("../lib/openFilePicker", async (orig) => ({
  ...(await orig<typeof import("../lib/openFilePicker")>()),
  openFilePicker: vi.fn(),
}));

// Opening a project starts this chunk in the background (`restoreOverlays`). This file resets the module registry, so the
// chunk could load against a store that was still being evaluated ("reading 'getState'" of undefined, an unhandled error
// that failed a green CI shard once). Following named ranges is not what these tests are about: no chunk, no race.
vi.mock("../store/rangeLinkSync", () => ({ installIfLinked: () => undefined, installRangeLinkSync: () => undefined, hasRangeLinks: () => false, syncRangeLinks: () => undefined }));

const ds = (id: string): Dataset => ({
  id,
  name: `${id}.dat`,
  data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} },
});
const WS = JSON.stringify({ format: WORKSPACE_FORMAT, version: 3, datasets: [], folders: [] });

async function run(id: string): Promise<void> {
  const cmd = buildFileCommands(useApp.getState).find((c) => c.id === id);
  if (!cmd) throw new Error(`${id} not registered`);
  cmd.run();
  await vi.dynamicImportSettled(); // a replace asks about unsaved work before the picker
  for (let i = 0; i < 6; i++) await Promise.resolve();
  // With the half unloadable the question cannot be asked, so no picker opens at all.
  vi.mocked(openFilePicker).mock.calls.at(-1)?.[0]([{ text: () => Promise.resolve(WS) } as unknown as File]);
}

const failHalf = () =>
  vi.doMock("../lib/openWorkspaceReplace", () => {
    throw new Error("network error");
  });

beforeEach(() => {
  asked.mockClear();
  vi.mocked(openFilePicker).mockReset();
  useImportBatch.setState({ running: false });
  useApp.setState({
    datasets: [ds("a"), ds("b")],
    activeId: "a",
    selectedIds: [],
    currentProject: null,
    history: [],
    future: [],
    status: "idle",
  });
});

afterEach(() => {
  vi.doUnmock("../lib/openWorkspaceReplace");
  vi.resetModules();
});

describe("open/append project: the replace half will not load", () => {
  it("reports open failed, asks nothing and keeps the library", async () => {
    failHalf();
        await run("open-workspace");

    await vi.waitFor(() => expect(useApp.getState().status).toMatch(/^open failed: .+/));
    expect(asked).not.toHaveBeenCalled();
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a", "b"]);
    expect(useApp.getState().history).toEqual([]);
  });

  it("reports open failed for Open without layout too", async () => {
    failHalf();
        await run("open-workspace-safe");

    await vi.waitFor(() => expect(useApp.getState().status).toMatch(/^open failed: .+/));
    expect(asked).not.toHaveBeenCalled();
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a", "b"]);
  });

  it("reports append failed and appends nothing", async () => {
    failHalf();
    const append = vi.spyOn(useApp.getState(), "appendWorkspace");
    await run("append-workspace");

    await vi.waitFor(() => expect(useApp.getState().status).toMatch(/^append failed: .+/));
    expect(append).not.toHaveBeenCalled();
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a", "b"]);
  });

  it("retries the load on the next open instead of staying broken", async () => {
    failHalf();
        await run("open-workspace");
    await vi.waitFor(() => expect(useApp.getState().status).toMatch(/^open failed: /));

    // A rejected dynamic import is not cached, so the next open refetches.
    vi.doUnmock("../lib/openWorkspaceReplace");
    vi.resetModules();
    // The reloaded save question reads the reloaded store (the app has only one): give it the same unsaved work.
    (await import("../store/useApp")).useApp.setState({ datasets: [ds("a")] });
    await run("open-workspace");

    await vi.waitFor(() => expect(useApp.getState().datasets).toEqual([]));
    // resetModules gave the mocked dialog a fresh instance.
    expect((await import("../test/saveQuestion")).openUnsavedCloseDialog).toHaveBeenCalledOnce();
    expect(useApp.getState().history.at(-1)?.label).toBe("open project");
  });
});
