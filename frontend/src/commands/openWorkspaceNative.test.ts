// "Open workspace"/"Open without layout"/"Append workspace" — the NATIVE
// branch added by P1.1 C3. openWorkspaceConfirm.test.ts, openWorkspaceSafe.test.ts,
// and openWorkspaceBusy.test.ts already cover the pre-existing browser-picker
// path (byte-identical, still exercised with no bridge present — see
// fileCommands.ts's own doc comment on why that fallback stays synchronous).
// This file is the NEW half: a native pick bypasses the picker entirely, a
// cancel is a no-op (never a picker fallback), and a genuine native open
// records a Recent Projects entry.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { setShell as attachShell } from "../test/fakeShell";

import { buildFileCommands } from "./fileCommands";
import { askConfirm } from "../components/overlays/ConfirmDialog";
import { openFilePicker } from "../lib/openFilePicker";
import { WORKSPACE_FORMAT } from "../lib/workspace";
import { useRecentProjects } from "../store/recentProjects";
import { useApp } from "../store/useApp";
import { useWorkingPaths } from "../store/workingPaths";
import { answer, openUnsavedCloseDialog as asked } from "../test/saveQuestion";

vi.mock("../components/overlays/UnsavedCloseDialog", () => import("../test/saveQuestion"));
vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../lib/openFilePicker", async (orig) => ({
  ...(await orig<typeof import("../lib/openFilePicker")>()),
  openFilePicker: vi.fn(),
}));

interface FakeApi {
  open_project_file?: (dir?: string) => Promise<Record<string, unknown>>;
}
const setShell = (api: FakeApi | null): void => attachShell(api);


const WS = JSON.stringify({ format: WORKSPACE_FORMAT, version: 3, datasets: [], folders: [] });

// One real dataset, so appendWorkspace's native-branch test can observe the
// merge actually happening rather than only that a no-op ran.
const WS_WITH_DATASET = JSON.stringify({
  format: WORKSPACE_FORMAT,
  version: 3,
  datasets: [
    {
      id: "r1",
      name: "r1.dat",
      data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} },
    },
  ],
  folders: [],
});

// P1.7 PR 3 (Pack Project, frontend half): a packed project's dataset
// carries a `kind: "bundle"` source, resolvable only once the native open
// knows the `.dwk`'s own directory.
const WS_WITH_BUNDLE_SOURCE = JSON.stringify({
  format: WORKSPACE_FORMAT,
  version: 4,
  datasets: [
    {
      id: "r1",
      name: "r1.dat",
      data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} },
      source: { kind: "bundle", path: "sources/r1.dat" },
    },
  ],
  folders: [],
});

function run(id: string) {
  const cmd = buildFileCommands(useApp.getState).find((c) => c.id === id);
  if (!cmd) throw new Error(`${id} command not registered`);
  cmd.run();
}

async function settle() {
  // The native branch loads the `.dwk` codec with a dynamic import (bundle
  // headroom slice 9, lib/workspaceCodecLazy.ts) — settle it before counting ticks.
  await vi.dynamicImportSettled();
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

beforeEach(() => {
  asked.mockReset().mockImplementation(() => answer("discard"));
  vi.mocked(askConfirm).mockReset();
  vi.mocked(openFilePicker).mockReset();
  setShell(null);
  localStorage.clear();
  useWorkingPaths.setState({ paths: [], current: "" });
  useRecentProjects.setState({ recentProjects: [] });
  useApp.setState({
    datasets: [],
    activeId: null,
    selectedIds: [],
    folders: [],
    workbooks: [],
    currentProject: null,
    projectDirty: false,
  });
});

describe("desktop shell", () => {

describe("open-workspace — native branch", () => {
  it("imports the natively picked workspace and never opens the browser picker", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/workspace.dwk", content: WS }) });
    run("open-workspace");
    await settle();
    expect(openFilePicker).not.toHaveBeenCalled();
  });

  it("records a Recent Projects entry on a successful native open", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/workspace.dwk", content: WS }) });
    run("open-workspace");
    await settle();
    const recent = useRecentProjects.getState().recentProjects;
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ name: "workspace.dwk", path: "/p/workspace.dwk" });
  });

  it("records the project identity on a successful native open (P1.2 box 1)", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/workspace.dwk", content: WS }) });
    run("open-workspace");
    await settle();
    expect(useApp.getState().currentProject).toEqual({ name: "workspace.dwk", path: "/p/workspace.dwk" });
    expect(useApp.getState().projectDirty).toBe(false);
  });

  // P1.7 PR 3: a native open knows the `.dwk`'s own directory, so a packed
  // project's `kind: "bundle"` source resolves to a real absolute path
  // (never left as an unresolvable relative string) and records where it
  // came from.
  it("resolves a packed project's bundle-relative source under the project's own directory", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/workspace.dwk", content: WS_WITH_BUNDLE_SOURCE }) });
    run("open-workspace");
    await settle();
    const ds = useApp.getState().datasets.find((d) => d.id === "r1");
    expect(ds?.source).toEqual({ kind: "path", path: "/p/sources/r1.dat" });
  });

  it("resolves a packed project's bundle-relative source under a Windows-style project directory", async () => {
    setShell({ open_project_file: async () => ({ path: "C:\\Users\\me\\proj\\workspace.dwk", content: WS_WITH_BUNDLE_SOURCE }) });
    run("open-workspace");
    await settle();
    const ds = useApp.getState().datasets.find((d) => d.id === "r1");
    expect(ds?.source).toEqual({
      kind: "path",
      path: "C:\\Users\\me\\proj\\sources\\r1.dat",
    });
  });

  // PR 3 review finding #3: a native path with NO directory separator (the
  // `parentDirectory` "no directory" sentinel) must degrade a bundle
  // source exactly like an unknown projectDir — never resolve against a
  // bogus root-anchored path.
  it("degrades a packed project's bundle-relative source when the native path has no directory separator", async () => {
    setShell({ open_project_file: async () => ({ path: "workspace.dwk", content: WS_WITH_BUNDLE_SOURCE }) });
    run("open-workspace");
    await settle();
    const ds = useApp.getState().datasets.find((d) => d.id === "r1");
    expect(ds?.source).toBeUndefined();
  });

  // P1.1: "working-directory selection affects the next chooser" — for
  // projects, not only imports (lib/importEntry.test.ts's identical pair).
  it("opens the native dialog at the current working path", async () => {
    const seen: (string | undefined)[] = [];
    setShell({
      open_project_file: async (dir?: string) => {
        seen.push(dir);
        return { path: null };
      },
    });
    useWorkingPaths.getState().use("/data/runs");
    run("open-workspace");
    await settle();
    expect(seen).toEqual(["/data/runs"]);
  });

  it("remembers the folder the project was actually opened from", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/sub/workspace.dwk", content: WS }) });
    run("open-workspace");
    await settle();
    expect(useWorkingPaths.getState().current).toBe("/p/sub");
  });

  it("remembers nothing when the replace confirm is declined (DEFECT A rule, applied to the working path)", async () => {
    asked.mockImplementation(() => answer("cancel"));
    useApp.setState({ datasets: [{ id: "a", name: "a.dat", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: {} } }] });
    setShell({ open_project_file: async () => ({ path: "/other/x.dwk", content: WS }) });
    run("open-workspace");
    await settle();
    expect(asked).toHaveBeenCalledOnce();
    expect(useWorkingPaths.getState().current).toBe("");
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
  });

  it("remembers nothing when the user cancels", async () => {
    setShell({ open_project_file: async () => ({ path: null }) });
    run("open-workspace");
    await settle();
    expect(useWorkingPaths.getState().current).toBe("");
  });

  it("does NOT fall back to the browser picker when the user cancels the native dialog", async () => {
    setShell({ open_project_file: async () => ({ path: null }) });
    run("open-workspace");
    await settle();
    expect(openFilePicker).not.toHaveBeenCalled();
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
  });

  it("falls back to the browser picker when the bridge is present but unusable", async () => {
    setShell({});
    run("open-workspace");
    await settle();
    expect(openFilePicker).toHaveBeenCalledTimes(1);
  });

  it("falls back to the browser picker when the bridge throws", async () => {
    setShell({
      open_project_file: async () => {
        throw new Error("no display");
      },
    });
    run("open-workspace");
    await settle();
    expect(openFilePicker).toHaveBeenCalledTimes(1);
  });

  it("a native pick still asks to confirm replacing a non-empty session, same as the picker path", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/workspace.dwk", content: WS }) });
    asked.mockImplementation(() => answer("cancel"));
    useApp.setState({
      datasets: [{ id: "a", name: "a.dat", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: {} } }],
    });
    run("open-workspace");
    await settle();
    expect(asked).toHaveBeenCalledOnce();
    // DEFECT A (Sol audit P1-6): declined — the FILE was opened and read
    // successfully, but the replace itself was never applied, so the recent
    // entry must NOT be recorded either. Recording on a mere successful
    // native READ (regardless of whether the user actually loaded it) is
    // exactly the bug — canceling the confirm must leave Recent Projects
    // untouched.
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
    // The project identity must NOT change either — nothing was actually
    // loaded, so the session's existing project (if any) stays correct.
    expect(useApp.getState().currentProject).toBeNull();
  });

  // DEFECT A red test: accept the SAME confirm — now recents ARE recorded,
  // proving the push is gated on acceptance rather than simply removed.
  it("a native pick's recent entry IS recorded once the confirm is accepted", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/workspace.dwk", content: WS }) });
    asked.mockImplementation(() => answer("discard"));
    useApp.setState({
      datasets: [{ id: "a", name: "a.dat", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: {} } }],
    });
    run("open-workspace");
    await settle();
    expect(asked).toHaveBeenCalledOnce();
    const recent = useRecentProjects.getState().recentProjects;
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ name: "workspace.dwk", path: "/p/workspace.dwk" });
    expect(useApp.getState().currentProject).toEqual({ name: "workspace.dwk", path: "/p/workspace.dwk" });
  });
});

describe("open-workspace-safe — native branch", () => {
  it("shares the same native-open behavior as open-workspace", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/workspace.dwk", content: WS }) });
    run("open-workspace-safe");
    await settle();
    expect(openFilePicker).not.toHaveBeenCalled();
    expect(useRecentProjects.getState().recentProjects).toHaveLength(1);
  });

  it("cancel is a no-op here too", async () => {
    setShell({ open_project_file: async () => ({ path: null }) });
    run("open-workspace-safe");
    await settle();
    expect(openFilePicker).not.toHaveBeenCalled();
  });
});

describe("append-workspace — native branch", () => {
  it("threads the natively picked workspace into appendWorkspace — no browser picker, no confirm, and the dataset actually merges in", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/other.dwk", content: WS_WITH_DATASET }) });
    run("append-workspace");
    await settle();
    expect(openFilePicker).not.toHaveBeenCalled();
    // append-workspace never gates on askConfirm (unlike open/open-safe) —
    // it merges into the existing library rather than replacing it.
    expect(asked).not.toHaveBeenCalled();
    expect(useApp.getState().datasets.some((d) => d.name === "r1.dat")).toBe(true);
  });

  it("records a Recent Projects entry on a successful native append", async () => {
    setShell({ open_project_file: async () => ({ path: "/p/other.dwk", content: WS_WITH_DATASET }) });
    run("append-workspace");
    await settle();
    const recent = useRecentProjects.getState().recentProjects;
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ name: "other.dwk", path: "/p/other.dwk" });
  });

  it("cancel is a no-op — no browser picker, no merge", async () => {
    setShell({ open_project_file: async () => ({ path: null }) });
    run("append-workspace");
    await settle();
    expect(openFilePicker).not.toHaveBeenCalled();
    expect(useApp.getState().datasets).toHaveLength(0);
  });

  it("falls back to the browser picker when there is no usable bridge", async () => {
    setShell({});
    run("append-workspace");
    await settle();
    expect(openFilePicker).toHaveBeenCalledTimes(1);
  });
});
});
