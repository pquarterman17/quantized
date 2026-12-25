// "Save workspace" native-vs-browser branch (P1.1 C3). Mocks
// the shell bridge the same way lib/importEntry.test.ts does for the
// import flow (`setShell`) — the subtlety here is the same one that file's
// header calls out: a native CANCEL must be a no-op, never a fallback to the
// browser download, or backing out of the native "Save As" dialog would pop
// a surprise download in the user's face.
//
// I2 (P0-3/P1-1): the fake `write_project_file` below ACCEPTS a third
// `lockToken` argument and simulates the real backend's token-CAS check
// (`desktop_bridge.py`'s `write_project_file`) so these tests prove
// `runSaveWorkspace`/`runSaveWorkspaceToFile` actually THREAD the token
// through and handle a `"lock lost"` refusal correctly — the real
// enforcement itself is proven server-side, in
// `tests/test_desktop_bridge_lock.py`.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { setShell as attachShell } from "../test/fakeShell";

import { fetchBookData } from "../lib/api";
import { resetBookTransportForTests } from "../lib/bookData";
import { saveBlob } from "../lib/download";
import type { Dataset, DataStruct } from "../lib/types";
import { UNVERIFIABLE_DEMOTE_AFTER, type LockRecord } from "../lib/lockState";
import { useApp } from "./useApp";
import { useProjectLock, type LockProvider } from "./projectLock";
import { runSaveWorkspace } from "./workspaceIO";
import { useRecentProjects } from "./recentProjects";
import { useToasts } from "./toasts";
import { useWorkingPaths } from "./workingPaths";

vi.mock("../lib/download", () => ({ saveBlob: vi.fn() }));
// BUG-011 residual (2026-09-13): only the lazy-book fetch is faked here —
// the mid-resolve-await pending race below (`prepareWorkspaceState`'s own
// post-await re-check) needs `fetchBookData` controllable, same shape as
// `packProject.test.ts`'s identical BUG-011 mock. Everything else in
// lib/api stays real.
vi.mock("../lib/api", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchBookData: vi.fn(),
}));

interface FakeApi {
  save_file_dialog?: (name?: string, directory?: string) => Promise<Record<string, unknown>>;
  write_project_file?: (path: string, content: string, lockToken?: string, quick?: boolean) => Promise<Record<string, unknown>>;
  path_status?: (path: string) => Promise<Record<string, unknown>>;
  project_lock_read?: (path: string) => Promise<Record<string, unknown>>;
}
const setShell = (api: FakeApi | null): void => attachShell(api);


const data: DataStruct = {
  time: [0, 1],
  values: [[1], [2]],
  labels: ["y"],
  units: [""],
  metadata: {},
};

let tokenSeq = 0;
function withToken(record: Omit<LockRecord, "token">): LockRecord {
  return { ...record, token: `test-token-${++tokenSeq}` };
}

/** A fresh, genuinely path-keyed in-memory lock provider, atomic-verb shape
 *  (the same shape store/projectLock.ts's own real default uses) — unlike a
 *  fixed-record fake, this correctly reports "unlocked" for any path
 *  nothing was ever written to, and its mutating verbs perform their own
 *  compare-and-swap rather than an unconditional write. Reset every test so
 *  a lock scenario one test sets up can never leak into the next. */
function freshLockProvider(): LockProvider & { store: Map<string, LockRecord> } {
  const store = new Map<string, LockRecord>();
  return {
    store,
    read: async (path) => store.get(path) ?? null,
    tryAcquire: async (path) => {
      const record = withToken({ instanceId: useProjectLock.getState().instanceId, acquiredAt: Date.now(), heartbeatAt: Date.now() });
      store.set(path, record);
      return { acquired: true, record };
    },
    refresh: async (path, token) => {
      const current = store.get(path) ?? null;
      if (current === null || current.token !== token) return { acquired: false, record: current };
      const updated = { ...current, heartbeatAt: Date.now() };
      store.set(path, updated);
      return { acquired: true, record: updated };
    },
    takeOver: async (path, expectedToken) => {
      const current = store.get(path) ?? null;
      if (current === null || current.token !== expectedToken) return { acquired: false, record: current };
      const record = withToken({ instanceId: useProjectLock.getState().instanceId, acquiredAt: Date.now(), heartbeatAt: Date.now() });
      store.set(path, record);
      return { acquired: true, record };
    },
    release: async (path, token) => {
      const current = store.get(path) ?? null;
      if (current === null || current.token !== token) return false;
      store.delete(path);
      return true;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetBookTransportForTests();
  setShell(null);
  localStorage.clear();
  useWorkingPaths.setState({ paths: [], current: "" });
  useRecentProjects.setState({ recentProjects: [] });
  useToasts.setState({ toasts: [] });
  useProjectLock.setState({
    status: "unlocked",
    record: null,
    path: null,
    openedAsCopy: false,
    needsSaveDialog: false,
    provider: freshLockProvider(),
  });
  useApp.setState({
    datasets: [{ id: "a", name: "a.dat", data }],
    activeId: "a",
    plotWindows: [],
    focusedWindowId: null,
    currentProject: null,
    projectDirty: false,
  });
});

// P1.7 PR 3 (Pack Project, frontend half): a dataset loaded from a packed
// project keeps a plain absolute `source.path` — the serializer decides
// per-save (PR 3 review finding #1/#2: derived FRESH from `source.path`,
// never a recalled parse-time field) whether that path sits directly under
// the SAME directory's own `sources/` folder and so round-trips back to
// `kind: "bundle"`, or falls back to an absolute `kind: "path"` (saved
// elsewhere, or with no known directory at all — the browser-download
// fallback).
const PACKED_DATASET = {
  id: "a",
  name: "a.dat",
  data,
  source: { kind: "path" as const, path: "/proj/sources/run1.csv" },
};

function sourceFromWriteCall(write: ReturnType<typeof vi.fn>): unknown {
  const content = write.mock.calls[0][1] as string;
  return (JSON.parse(content) as { datasets: { source?: unknown }[] }).datasets[0].source;
}

describe("desktop shell", () => {

describe("saveWorkspaceToFile — browser (no desktop shell)", () => {
  it("downloads a blob, byte-identical to the pre-P1.1 behavior", async () => {
    await useApp.getState().saveWorkspaceToFile();
    expect(saveBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = vi.mocked(saveBlob).mock.calls[0];
    expect(name).toBe("a.dwk"); // UX9-I: after the dataset, not workspace.dwk
    expect(blob.type).toBe("application/json");
  });

  // P1.7 PR 3: a browser download has no known directory at all — a
  // bundle-sourced dataset falls back to its absolute path, unchanged.
  it("writes an absolute kind:path source for a bundle-sourced dataset (no projectDir to round-trip against)", async () => {
    useApp.setState({ datasets: [PACKED_DATASET] });
    await useApp.getState().saveWorkspaceToFile();
    const [blob] = vi.mocked(saveBlob).mock.calls[0];
    const content = await blob.text();
    const source = (JSON.parse(content) as { datasets: { source?: unknown }[] }).datasets[0].source;
    expect(source).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });
  });

  it("records no Recent Projects entry (no path was ever knowable)", async () => {
    await useApp.getState().saveWorkspaceToFile();
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
  });
});

describe("saveWorkspaceToFile — desktop shell", () => {
  // P1.7 PR 3: Save As onto a DIFFERENT directory than the one the bundle
  // source was resolved against writes an absolute kind:path — still a
  // valid, working save, just no longer relocatable as a portable bundle.
  it("Save As into a different directory writes an absolute kind:path for a bundle-sourced dataset", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/other/workspace.dwk" }));
    setShell({ save_file_dialog: async () => ({ path: "/other/workspace.dwk" }), write_project_file: write });
    useApp.setState({ datasets: [PACKED_DATASET] });

    await useApp.getState().saveWorkspaceToFile();

    expect(sourceFromWriteCall(write)).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });
  });

  // Saving BACK into the very directory the bundle source was resolved
  // against is what earns the portable kind:bundle shape.
  it("Save As back into the bundle's own directory writes kind:bundle", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: async () => ({ path: "/proj/workspace.dwk" }), write_project_file: write });
    useApp.setState({ datasets: [PACKED_DATASET] });

    await useApp.getState().saveWorkspaceToFile();

    expect(sourceFromWriteCall(write)).toEqual({ kind: "bundle", path: "sources/run1.csv" });
  });

  it("saves natively and never touches the browser download", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({
      save_file_dialog: async () => ({ path: "/proj/workspace.dwk" }),
      write_project_file: write,
    });
    await useApp.getState().saveWorkspaceToFile();
    expect(write).toHaveBeenCalledWith("/proj/workspace.dwk", expect.any(String), expect.any(String), false);
    expect(saveBlob).not.toHaveBeenCalled();
  });

  // P1.1: "working-directory selection affects the next chooser" — Save As
  // opens where the user works and suggests the open project's own name.
  it("with a project open, opens the save dialog NEXT TO it with its own name — never in the last import folder", async () => {
    // Self-review: seeding at the import folder with the project's name
    // pre-filled made a same-named fork one Enter away, and that fork then
    // became currentProject for every later quick save.
    const dialog = vi.fn(async () => ({ path: "/proj/run3.dwk" }));
    setShell({ save_file_dialog: dialog, write_project_file: async () => ({ ok: true, path: "/proj/run3.dwk" }) });
    useWorkingPaths.getState().use("/data/runs");
    useApp.getState().setCurrentProject({ name: "run3.dwk", path: "/proj/run3.dwk" });
    await useApp.getState().saveWorkspaceToFile();
    expect(dialog).toHaveBeenCalledWith("run3.dwk", "/proj");
  });

  it("with no project open, opens the save dialog at the current working path", async () => {
    const dialog = vi.fn(async () => ({ path: "/data/runs/workspace.dwk" }));
    setShell({ save_file_dialog: dialog, write_project_file: async () => ({ ok: true, path: "/data/runs/workspace.dwk" }) });
    useWorkingPaths.getState().use("/data/runs");
    await useApp.getState().saveWorkspaceToFile();
    expect(dialog).toHaveBeenCalledWith("a.dwk", "/data/runs");
  });

  it("suggests the dataset's name (UX9-I) and no directory when nothing is known yet", async () => {
    const dialog = vi.fn(async () => ({ path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: dialog, write_project_file: async () => ({ ok: true, path: "/proj/workspace.dwk" }) });
    await useApp.getState().saveWorkspaceToFile();
    expect(dialog).toHaveBeenCalledWith("a.dwk", "");
  });

  it("remembers the folder actually saved into; a cancel remembers nothing", async () => {
    setShell({
      save_file_dialog: async () => ({ path: "/proj/deep/workspace.dwk" }),
      write_project_file: async () => ({ ok: true, path: "/proj/deep/workspace.dwk" }),
    });
    await useApp.getState().saveWorkspaceToFile();
    expect(useWorkingPaths.getState().current).toBe("/proj/deep");
    setShell({ save_file_dialog: async () => ({ path: null }), write_project_file: async () => ({ ok: true }) });
    await useApp.getState().saveWorkspaceToFile();
    expect(useWorkingPaths.getState().current).toBe("/proj/deep");
  });

  it("records a Recent Projects entry on a successful native save", async () => {
    setShell({
      save_file_dialog: async () => ({ path: "/proj/workspace.dwk" }),
      write_project_file: async () => ({ ok: true, path: "/proj/workspace.dwk" }),
    });
    await useApp.getState().saveWorkspaceToFile();
    const recent = useRecentProjects.getState().recentProjects;
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
  });

  it("records the project identity and clears dirty (P1.2 box 1)", async () => {
    setShell({
      save_file_dialog: async () => ({ path: "/proj/workspace.dwk" }),
      write_project_file: async () => ({ ok: true, path: "/proj/workspace.dwk" }),
    });
    useApp.getState().markProjectDirty();
    await useApp.getState().saveWorkspaceToFile();
    expect(useApp.getState().currentProject).toEqual({
      name: "workspace.dwk",
      path: "/proj/workspace.dwk",
    });
    expect(useApp.getState().projectDirty).toBe(false);
  });

  it("does NOT fall back to the browser download when the user cancels the save dialog", async () => {
    setShell({
      save_file_dialog: async () => ({ path: null }),
      write_project_file: vi.fn(),
    });
    await useApp.getState().saveWorkspaceToFile();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
  });

  it.each(["disk full", "lock lost"])("never says saved or downloads when the write to the chosen file fails (%s)", async (error) => {
    const release = vi.spyOn(useProjectLock.getState().provider, "release");
    setShell({
      save_file_dialog: async () => ({ path: "/proj/workspace.dwk" }),
      write_project_file: async () => ({ ok: false, error }),
    });
    useApp.getState().markProjectDirty();
    await useApp.getState().saveWorkspaceToFile();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/save failed.*workspace\.dwk.*unchanged/); // the name, not the path (round four)
    expect(useToasts.getState().toasts.map((t) => t.kind)).toEqual(["danger"]);
    expect(useApp.getState().projectDirty).toBe(true);
    expect(useApp.getState().currentProject).toBeNull();
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
    expect(useProjectLock.getState().path).toBeNull();
    expect(release.mock.calls.map(([path]) => path)).toEqual(["/proj/workspace.dwk"]);
  });

  it("falls back to the browser download when the bridge exposes no save_file_dialog", async () => {
    setShell({});
    await useApp.getState().saveWorkspaceToFile();
    expect(saveBlob).toHaveBeenCalledTimes(1);
  });

  // P2 (adversarial review, 2026-08-19): "a fresh native dialog is a
  // deliberate destination pick" is not automatically a SAFE one — nothing
  // previously checked that the picked destination isn't the very path
  // another LIVE instance holds the write lock for. A read-only session
  // could Save As, navigate back to the original .dwk, and silently
  // overwrite it.
  it("refuses to overwrite a destination another LIVE instance holds the lock for — never writes, never downloads", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/locked.dwk" }));
    setShell({
      save_file_dialog: async () => ({ path: "/proj/locked.dwk" }),
      write_project_file: write,
    });
    const provider = useProjectLock.getState().provider as ReturnType<typeof freshLockProvider>;
    provider.store.set(
      "/proj/locked.dwk",
      withToken({ instanceId: "intruder", acquiredAt: 1, heartbeatAt: Date.now() }),
    );

    await useApp.getState().saveWorkspaceToFile();

    expect(write).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled(); // a refusal, not a failure — no surprise download either
    expect(useApp.getState().status).toMatch(/refused|another instance/i);
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
  });

  // P1.2 box 4 (frontend fast pre-check — the backend, desktop_bridge.py's
  // `save_file_dialog`/`write_project_file`, is what actually enforces
  // this via `desktop_consent.is_declared_source`; see
  // tests/test_desktop_bridge.py). Picking a project's own raw data source
  // as the Save As destination must never write, never fall back to a
  // browser download, and must name the affected dataset.
  it("refuses to save onto a live dataset's own source path", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/data/raw.csv" }));
    // The dialog opens again after the refusal; the person then cancels.
    const dialog = vi.fn().mockResolvedValueOnce({ path: "/data/raw.csv" }).mockResolvedValue({ path: null });
    setShell({ save_file_dialog: dialog, write_project_file: write });
    useApp.setState({
      datasets: [{ id: "a", name: "a.dat", data, source: { kind: "path", path: "/data/raw.csv" } }],
    });

    await useApp.getState().saveWorkspaceToFile();

    expect(dialog).toHaveBeenCalledTimes(2);
    expect(write).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().status).toContain("a.dat");
    expect(useApp.getState().status).toMatch(/refused/);
    const toasts = useToasts.getState().toasts;
    expect(toasts.at(-1)).toMatchObject({ kind: "danger" });
    expect(toasts.at(-1)?.msg).toContain("a.dat");
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
  });

  it("surfaces the bridge's OWN declared-source refusal as a status — never a silent cancel, never a download", async () => {
    // The backend half of P1.2 box 4: `save_file_dialog` refuses a pick that
    // is the OPEN project's declared raw source and returns `{path: null,
    // error}`. Before this, every `path: null` read as "the user cancelled",
    // so the refusal produced no message at all — the user picked their raw
    // file, nothing happened, and nothing said why.
    const write = vi.fn(async () => ({ ok: true, path: "/data/raw.csv" }));
    setShell({
      save_file_dialog: async () => ({
        path: null,
        error: "refusing to save — that path is a data source of the open project",
      }),
      write_project_file: write,
    });

    await useApp.getState().saveWorkspaceToFile();

    expect(write).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe(
      "save refused — that path is a data source of the open project",
    );
    expect(useToasts.getState().toasts.at(-1)).toMatchObject({ kind: "danger" });
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
  });

  it("a WRITE-time declared-source refusal is a refusal too — no download, no OK toast, the new lock released (self-review on #291)", async () => {
    // The payload-derived check in desktop_bridge.py's `write_project_file`
    // fires when the destination is a source under a spelling neither the
    // frontend pre-check (exact string) nor the dialog's cached set knew.
    // Before this, `saveProjectTo` mapped that onto `null`, and Save As
    // fell through to a browser download announced with an OK toast.
    const write = vi.fn(async () => ({
      ok: false,
      error: "refusing to write — that path is a data source of this workspace",
    }));
    setShell({
      save_file_dialog: async () => ({ path: "/data/sub/../raw.csv" }),
      write_project_file: write,
    });

    await useApp.getState().saveWorkspaceToFile();

    expect(write).toHaveBeenCalledTimes(1);
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("save refused — that path is a data source of this workspace");
    expect(useToasts.getState().toasts.at(-1)).toMatchObject({ kind: "danger" });
    expect(useApp.getState().currentProject).toBeNull();
    expect(useRecentProjects.getState().recentProjects).toHaveLength(0);
    const provider = useProjectLock.getState().provider as ReturnType<typeof freshLockProvider>;
    expect(provider.store.has("/data/sub/../raw.csv")).toBe(false); // the just-acquired lock was released
  });

  it("Save As onto a DIFFERENT, unheld destination still works normally", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/elsewhere.dwk" }));
    setShell({
      save_file_dialog: async () => ({ path: "/proj/elsewhere.dwk" }),
      write_project_file: write,
    });

    await useApp.getState().saveWorkspaceToFile();

    expect(write).toHaveBeenCalledWith("/proj/elsewhere.dwk", expect.any(String), expect.any(String), false);
  });

  it("Save As onto a path with only a STALE other holder still proceeds (not blocked, per the P2 ruling)", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/stale.dwk" }));
    setShell({
      save_file_dialog: async () => ({ path: "/proj/stale.dwk" }),
      write_project_file: write,
    });
    const provider = useProjectLock.getState().provider as ReturnType<typeof freshLockProvider>;
    provider.store.set("/proj/stale.dwk", withToken({ instanceId: "long-gone", acquiredAt: 1, heartbeatAt: 1 })); // ancient heartbeat

    await useApp.getState().saveWorkspaceToFile();

    expect(write).toHaveBeenCalledWith("/proj/stale.dwk", expect.any(String), expect.any(String), false);
  });

  // I2 (P0-3/P1-1): "Save As must acquire the new path and release the old
  // path" — both transfer legs.
  describe("Save As lock transfer (I2 P1-1)", () => {
    it("on a successful write, releases the OLD lock and adopts the NEW one", async () => {
      setShell({
        save_file_dialog: async () => ({ path: "/proj/new.dwk" }),
        write_project_file: async () => ({ ok: true, path: "/proj/new.dwk" }),
      });
      // This instance genuinely holds the OLD project's lock first.
      await useProjectLock.getState().openProject("/proj/old.dwk");
      const provider = useProjectLock.getState().provider as ReturnType<typeof freshLockProvider>;
      expect(provider.store.has("/proj/old.dwk")).toBe(true);

      await useApp.getState().saveWorkspaceToFile();

      expect(provider.store.has("/proj/old.dwk")).toBe(false); // released
      expect(provider.store.has("/proj/new.dwk")).toBe(true); // acquired
      expect(useProjectLock.getState().path).toBe("/proj/new.dwk");
      expect(useProjectLock.getState().status).toBe("held-by-me");
    });

    // F2 (code review round 3): this is the THIRD fresh-acquisition site
    // (alongside openProject/takeOverEditing) that must reset
    // `unverifiableHeartbeats` on success — a streak carried over from the
    // OLD project must never demote the brand-new lock on the NEW path
    // after just one more blip.
    it("resets a carried-over unverifiableHeartbeats streak on a successful Save As acquisition", async () => {
      setShell({
        save_file_dialog: async () => ({ path: "/proj/new.dwk" }),
        write_project_file: async () => ({ ok: true, path: "/proj/new.dwk" }),
      });
      await useProjectLock.getState().openProject("/proj/old.dwk");
      useProjectLock.setState({ unverifiableHeartbeats: UNVERIFIABLE_DEMOTE_AFTER - 1 }); // leftover from the OLD project

      await useApp.getState().saveWorkspaceToFile();

      expect(useProjectLock.getState().path).toBe("/proj/new.dwk");
      expect(useProjectLock.getState().unverifiableHeartbeats).toBe(0);

      const goodProvider = useProjectLock.getState().provider;
      useProjectLock.setState({
        provider: {
          read: goodProvider.read,
          tryAcquire: goodProvider.tryAcquire,
          refresh: async () => ({ acquired: false, record: null, unverifiable: true }),
          takeOver: goodProvider.takeOver,
          release: goodProvider.release,
        },
      });
      const ok = await useProjectLock.getState().heartbeat(); // ONE miss on the NEW lock

      expect(ok).toBe(false);
      expect(useProjectLock.getState().status).toBe("held-by-me"); // NOT demoted after one miss
      expect(useProjectLock.getState().canWriteNow()).toBe(true);
    });

    it("on a write FAILURE, releases the JUST-acquired new lock and leaves the OLD lock untouched", async () => {
      setShell({
        save_file_dialog: async () => ({ path: "/proj/new.dwk" }),
        write_project_file: async () => ({ ok: false, error: "disk full" }),
      });
      await useProjectLock.getState().openProject("/proj/old.dwk");
      const provider = useProjectLock.getState().provider as ReturnType<typeof freshLockProvider>;
      const oldRecordBefore = provider.store.get("/proj/old.dwk");

      await useApp.getState().saveWorkspaceToFile();

      expect(provider.store.has("/proj/new.dwk")).toBe(false); // released after the failed write
      expect(provider.store.get("/proj/old.dwk")).toEqual(oldRecordBefore); // completely untouched
      expect(useProjectLock.getState().path).toBe("/proj/old.dwk"); // still the OLD project
      expect(useProjectLock.getState().status).toBe("held-by-me");
    });
  });
});

// P1.2 box 1: "Save" (Ctrl+S) writes straight to a KNOWN project path with
// no dialog; "Save As" (the describe blocks above) always prompts. This is
// the ⌘S / Ctrl+S routing itself, exercised at the store-action level (the
// keyboard binding is covered separately).

/** A project that is current AND has its lock bound to its path — the state every real open leaves. */
function openedProject(p: { name: string; path: string }): void {
  useApp.getState().setCurrentProject(p);
  useProjectLock.setState({ path: p.path, status: "held-by-me", openedAsCopy: false });
}

describe("saveWorkspace — quick save to a known project (P1.2 box 1)", () => {
  it("writes directly to the known path — no save dialog", async () => {
    const dialog = vi.fn();
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: dialog, write_project_file: write });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });

    await useApp.getState().saveWorkspace();

    expect(dialog).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith("/proj/workspace.dwk", expect.any(String), expect.any(String), true);
    expect(saveBlob).not.toHaveBeenCalled();
  });

  // P1.7 PR 3: a quick save's destination IS the current project's known
  // directory — a dataset whose bundle source was resolved against that
  // same directory writes back as the portable kind:bundle shape.
  it("writes kind:bundle to the bridge for a packed project quick-saved back into its own directory", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: vi.fn(), write_project_file: write });
    useApp.setState({ datasets: [PACKED_DATASET] });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });

    await useApp.getState().saveWorkspace();

    expect(sourceFromWriteCall(write)).toEqual({ kind: "bundle", path: "sources/run1.csv" });
  });

  // PR 3 review finding #3: a current project path with NO directory
  // separator (e.g. a bare "workspace.dwk", `parentDirectory`'s own "no
  // directory" sentinel) must never be treated as a known projectDir —
  // writes absolute, never attempts a bundle derivation against a bogus
  // root-anchored prefix.
  it("writes an absolute kind:path when the current project path has no directory separator", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "workspace.dwk" }));
    setShell({ save_file_dialog: vi.fn(), write_project_file: write });
    useApp.setState({ datasets: [PACKED_DATASET] });
    openedProject({ name: "workspace.dwk", path: "workspace.dwk" });

    await useApp.getState().saveWorkspace();

    expect(sourceFromWriteCall(write)).toEqual({ kind: "path", path: "/proj/sources/run1.csv" });
  });

  // P1.1: an unmounted share is OFFLINE, not a write target — never write
  // through an absent mount point, never nudge the user into forking the
  // project via Save As for a drive that will be back.
  it("refuses to write to a project whose volume is offline, says so, and keeps the project dirty", async () => {
    const write = vi.fn(async () => ({ ok: true }));
    const ask = vi.fn();
    setShell({
      save_file_dialog: ask,
      write_project_file: write,
      path_status: async () => ({ state: "offline", path: "/mnt/share/workspace.dwk" }),
      // An unreadable file also reads as changed, and a heartbeat meanwhile lost the lock.
      project_lock_read: async () => ({ record: null, writable: false, reason: "changed on disk" }),
    });
    openedProject({ name: "workspace.dwk", path: "/mnt/share/workspace.dwk" });
    useProjectLock.setState({ path: "/mnt/share/workspace.dwk", needsSaveDialog: true });
    useApp.getState().markProjectDirty();

    await useApp.getState().saveWorkspace();

    expect(ask).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().projectDirty).toBe(true);
    expect(useToasts.getState().toasts.some((t) => /not available right now/.test(t.msg))).toBe(true);
  });

  it("still writes when the file is merely missing on a live volume (the write recreates it)", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({
      save_file_dialog: vi.fn(),
      write_project_file: write,
      path_status: async () => ({ state: "missing", path: "/proj/workspace.dwk" }),
    });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    await useApp.getState().saveWorkspace();
    expect(write).toHaveBeenCalledOnce();
  });

  it("clears the dirty flag on a successful quick save", async () => {
    setShell({
      save_file_dialog: vi.fn(),
      write_project_file: async () => ({ ok: true, path: "/proj/workspace.dwk" }),
    });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    useApp.getState().markProjectDirty();

    await useApp.getState().saveWorkspace();

    expect(useApp.getState().projectDirty).toBe(false);
  });

  it("surfaces a clear error and does NOT fall back to a browser download when the write fails", async () => {
    setShell({
      save_file_dialog: vi.fn(),
      write_project_file: async () => ({ ok: false, error: "disk full" }),
    });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    useApp.getState().markProjectDirty();

    await useApp.getState().saveWorkspace();

    // Unlike Save As's documented fallback, a quick-save failure must never
    // pop a surprise browser download — the user asked to save to a NAMED
    // project, and a silent substitute would be more confusing than an error.
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().projectDirty).toBe(true);
    expect(useApp.getState().status).toMatch(/save failed/i);
    // P3.4 error-quality audit (2026-09-14): all three facts, not just the
    // first. The atomic temp-file-plus-os.replace write (desktop_bridge.py)
    // is what makes the middle one true, and `runSaveWorkspace`'s own header
    // had promised the message would say it.
    expect(useApp.getState().status, "what failed").toContain("workspace.dwk");
    expect(useApp.getState().status, "whether data changed").toMatch(/unchanged/i);
    expect(useApp.getState().status, "next action").toMatch(/save as/i);
  });

  it("falls back to Save-As behavior (prompts) when no project is known yet", async () => {
    const dialog = vi.fn(async () => ({ path: "/proj/first-save.dwk" }));
    const write = vi.fn(async () => ({ ok: true, path: "/proj/first-save.dwk" }));
    setShell({ save_file_dialog: dialog, write_project_file: write });
    expect(useApp.getState().currentProject).toBeNull();

    await useApp.getState().saveWorkspace();

    expect(dialog).toHaveBeenCalledTimes(1);
    expect(useApp.getState().currentProject).toEqual({
      name: "first-save.dwk",
      path: "/proj/first-save.dwk",
    });
  });

  it("falls back to Save-As behavior (download) in the browser, even with a known project", async () => {
    // A project identity can only ever have come from a native path, so this
    // is a defensive case (e.g. the bridge vanished mid-session) rather than
    // a realistic one — but it must still degrade safely, not throw.
    setShell(null);
    useApp.setState({ currentProject: { name: "workspace.dwk", path: "/proj/workspace.dwk" } });

    await useApp.getState().saveWorkspace();

    expect(saveBlob).toHaveBeenCalledTimes(1);
  });
});

// PR I2 (L0.47): "never permit silent concurrent writes to one project" —
// the quick-save (Ctrl+S) path is the one write that goes straight to a
// KNOWN project path with no fresh dialog, so it is the one this slice
// gates directly against the lock's last-known status for that exact path.
// Save As always goes through a NEW native dialog (a deliberate destination
// pick) and is left ungated — see store/workspaceIO.ts's comment.
describe("saveWorkspace — a write-time declared-source refusal is reported as one (self-review on #291)", () => {
  it("says the backend's reason, leaves the project dirty, never downloads", async () => {
    setShell({
      write_project_file: async () => ({
        ok: false,
        error: "refusing to write — that path is a data source of this workspace",
      }),
    });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });

    await useApp.getState().saveWorkspace();

    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("save refused — that path is a data source of this workspace");
    expect(useToasts.getState().toasts.at(-1)).toMatchObject({ kind: "danger" });
  });
});

describe("saveWorkspace — refuses when this instance does not hold the write lock (PR I2)", () => {
  it("refuses and leaves the project dirty when the lock is held read-only for this exact path", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: vi.fn(), write_project_file: write });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    useApp.getState().markProjectDirty();
    useProjectLock.setState({ status: "held-by-other-live", path: "/proj/workspace.dwk", openedAsCopy: false });

    await useApp.getState().saveWorkspace();

    expect(write).not.toHaveBeenCalled();
    expect(useApp.getState().projectDirty).toBe(true);
    expect(useApp.getState().status).toMatch(/read-only|take over/i);
  });

  it("REFUSES (fails closed) when the lock tracks a DIFFERENT path — a half-switched project must never write ungated", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: vi.fn(), write_project_file: write });
    useApp.getState().setCurrentProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    useProjectLock.setState({ status: "held-by-other-live", path: "/some/other/project.dwk", openedAsCopy: false });

    await useApp.getState().saveWorkspace();

    expect(write).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/not locked for editing here/);
  });

  it("REFUSES when a project is current but the lock tracks nothing (undo/open moved one without the other)", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: vi.fn(), write_project_file: write });
    useApp.getState().setCurrentProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    await useApp.getState().saveWorkspace();
    expect(write).not.toHaveBeenCalled();
  });

  it("says the lock was lost (not that another instance holds it) when the bound lock is merely unlocked", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: vi.fn(), write_project_file: write });
    useApp.getState().setCurrentProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    useProjectLock.setState({ status: "unlocked", path: "/proj/workspace.dwk", openedAsCopy: false });
    await useApp.getState().saveWorkspace();
    expect(write).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/lock was lost/);
    expect(useApp.getState().status).not.toMatch(/another instance/);
  });

  it("an explicit Open as Copy session (writable, lock-less by design) is not refused", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: vi.fn(), write_project_file: write });
    useApp.getState().setCurrentProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    useProjectLock.setState({ status: "unlocked", path: null, openedAsCopy: true });
    await useApp.getState().saveWorkspace();
    expect(write).toHaveBeenCalledOnce();
  });

  it("proceeds normally when this instance holds the lock (held-by-me)", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/workspace.dwk" }));
    setShell({ save_file_dialog: vi.fn(), write_project_file: write });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    // Genuinely acquire (not just poke the cached `status` field) — this
    // writes a real record into the provider naming THIS instance, which
    // the token this test asserts below actually came from.
    await useProjectLock.getState().openProject("/proj/workspace.dwk");
    expect(useProjectLock.getState().status).toBe("held-by-me");
    useApp.getState().markProjectDirty();
    const token = useProjectLock.getState().record?.token;

    await useApp.getState().saveWorkspace();

    expect(write).toHaveBeenCalledWith("/proj/workspace.dwk", expect.any(String), token, true);
  });

  // I2 (P0-3/P1-1): the CACHED `status` field above is only refreshed by the
  // ~30s heartbeat tick (store/projectLock.ts's `heartbeat`) — it can be
  // stale. The REAL enforcement is the token threaded into
  // `write_project_file`, verified by the backend's own exclusive-OS-lock
  // CAS in the SAME round-trip as the write — this is the case the pre-fix
  // suite never exercised: cached status still says "held-by-me" while an
  // outside process has ALREADY taken over underneath this one.
  it("refuses (LOCK_LOST) when an outside process has ALREADY taken over — even though the cached status still says held-by-me", async () => {
    // Simulates the REAL backend's own token-CAS refusal
    // (`desktop_bridge.py`'s `write_project_file`) — the actual comparison
    // logic is proven server-side (`tests/test_desktop_bridge_lock.py`);
    // this fake just needs to return the SAME shape a real mismatch would.
    setShell({
      save_file_dialog: vi.fn(),
      write_project_file: vi.fn(async () => ({ ok: false, error: "lock lost" })),
    });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    useApp.getState().markProjectDirty();
    await useProjectLock.getState().openProject("/proj/workspace.dwk"); // genuinely held-by-me

    // An outside process takes over — direct provider mutation, bypassing
    // every action on this store. The cached `status` field is untouched
    // by that direct mutation — this IS the stale-cache condition the I2
    // fix must catch, now enforced by the BACKEND's token check.
    const provider = useProjectLock.getState().provider as ReturnType<typeof freshLockProvider>;
    provider.store.set(
      "/proj/workspace.dwk",
      withToken({ instanceId: "intruder", acquiredAt: Date.now(), heartbeatAt: Date.now() }),
    );
    expect(useProjectLock.getState().status).toBe("held-by-me");

    await useApp.getState().saveWorkspace();

    expect(useApp.getState().status).toMatch(/lock.*lost|refused/i);
    expect(useApp.getState().projectDirty).toBe(true);
    // The store must drop to read-only after the refusal, not keep
    // believing it still holds the lock.
    expect(useProjectLock.getState().canWriteNow()).toBe(false);
  });

  // R4 (post-sprint independent review): the informational re-read that
  // follows a LOCK_LOST refusal is best-effort — if the PROVIDER itself
  // can't answer (not just "nobody holds it"), this must not re-derive
  // `classifyLock(null, ...)`'s `"unlocked"`, which reads as "free to
  // reacquire" and is exactly the misleading-editable impression R4 exists
  // to prevent. LOCK_LOST already proves (via the write's own rejection)
  // that this instance lost the lock, independent of whether this
  // follow-up read succeeds.
  it("a LOCK_LOST refusal whose follow-up read ALSO fails still reports read-only, never unlocked", async () => {
    setShell({
      save_file_dialog: vi.fn(),
      write_project_file: vi.fn(async () => ({ ok: false, error: "lock lost" })),
    });
    openedProject({ name: "workspace.dwk", path: "/proj/workspace.dwk" });
    useApp.getState().markProjectDirty();
    await useProjectLock.getState().openProject("/proj/workspace.dwk"); // genuinely held-by-me

    // The provider's `read` itself now fails too (e.g. the same bridge
    // outage that plausibly caused the write to be refused in the first
    // place) — swap in a provider whose `read` throws, keeping every other
    // verb intact.
    const goodProvider = useProjectLock.getState().provider;
    useProjectLock.setState({
      provider: {
        read: async () => {
          throw new Error("disk error");
        },
        tryAcquire: goodProvider.tryAcquire,
        refresh: goodProvider.refresh,
        takeOver: goodProvider.takeOver,
        release: goodProvider.release,
      },
    });

    await useApp.getState().saveWorkspace();

    expect(useProjectLock.getState().status).not.toBe("unlocked");
    expect(useProjectLock.getState().canWriteNow()).toBe(false);
  });
});

// R4 (post-sprint independent review): "Save As" destination-lock
// acquisition (`acquireDestinationLock` in store/workspaceIO.ts) must also
// treat an UNVERIFIABLE CAS refusal as fail-closed, not silently derive
// `"unlocked"` from the refusal's `record: null` the way `classifyLock`
// alone would.
describe("Save As destination lock — R4 unverifiable CAS refusal", () => {
  it("refuses the save and reports the fail-closed placeholder, never a plain 'unlocked' guess", async () => {
    setShell({
      save_file_dialog: async () => ({ path: "/proj/dest.dwk" }),
      write_project_file: vi.fn(async () => ({ ok: true, path: "/proj/dest.dwk" })),
    });
    useProjectLock.setState({
      provider: {
        read: async () => null, // looked unlocked...
        tryAcquire: async () => ({ acquired: false, record: null, unverifiable: true }), // ...but the CAS itself couldn't verify
        refresh: async () => ({ acquired: true, record: null }),
        takeOver: async () => ({ acquired: true, record: null }),
        release: async () => true,
      },
    });

    await useApp.getState().saveWorkspaceToFile();

    // Never proceeded to a native write despite `write_project_file`
    // itself being wired to succeed — the destination-lock acquisition
    // refused first.
    expect(useApp.getState().currentProject).toBeNull();
    // The specific wording chosen distinguishes "someone has it open" from
    // a generic refusal — proving `result.unverifiable` was actually
    // checked (before this fix, `classifyLock(null, ...)` would report
    // "unlocked", which is neither branch of this message and would have
    // fallen through to the generic "currently locked" wording instead).
    expect(useApp.getState().status).toMatch(/open for editing in another instance/i);
  });

  // R1's landed backend contract (main@fc85560): `contended` rides a
  // SUCCESS, never a refusal — `acquireDestinationLock` must treat a soft
  // success (`acquired: true, contended: true`) as an ORDINARY successful
  // destination-lock acquisition, letting the save proceed. (An earlier
  // version of this suite tested a `{acquired: false, contended: true}`
  // shape based on a since-superseded pre-landing guess — that
  // combination cannot occur against the real backend.)
  it("a soft-success (contended) destination-lock acquisition proceeds with the save normally", async () => {
    const write = vi.fn(async () => ({ ok: true, path: "/proj/dest.dwk" }));
    setShell({ save_file_dialog: async () => ({ path: "/proj/dest.dwk" }), write_project_file: write });
    useProjectLock.setState({
      provider: {
        read: async () => null,
        tryAcquire: async () => ({
          acquired: true,
          contended: true,
          record: { instanceId: useProjectLock.getState().instanceId, acquiredAt: Date.now(), heartbeatAt: Date.now(), token: "soft-tok" },
        }),
        refresh: async () => ({ acquired: true, record: null }),
        takeOver: async () => ({ acquired: true, record: null }),
        release: async () => true,
      },
    });

    await useApp.getState().saveWorkspaceToFile();

    expect(write).toHaveBeenCalledTimes(1);
    expect(useApp.getState().currentProject).toEqual({ name: "dest.dwk", path: "/proj/dest.dwk" });
  });
});

// -- BUG-011 residual (2026-09-13): a book that goes pending DURING the ---
// resolve await, on Save/Save As -----------------------------------------
//
// `resolvePendingDatasets()` only awaits the books that were PENDING when it
// was CALLED; a lazy import landing mid-await is never in that snapshot.
// `store/packProjectContent.ts`'s identical fix (BUG-011 finding #2) is
// exercised through the pack preview in packProject.test.ts — this is the
// same race through `prepareWorkspaceState`, the shared preface for both
// Save and Save As (exercised here via the browser-download path, since
// `prepareWorkspaceState` runs identically before either destination is
// even chosen).

describe("BUG-011 residual — a book that goes pending DURING the resolve await (Save/Save As)", () => {
  const fullRows: DataStruct = {
    time: [0, 1, 2, 3, 4, 5],
    values: [[1], [2], [3], [4], [5], [9]],
    labels: ["m"],
    units: ["emu"],
    metadata: {},
  };

  function lazyBook(id: string): Dataset {
    return {
      id,
      name: `${id}.opj`,
      data: { time: [0, 5], values: [[1], [9]], labels: ["m"], units: ["emu"], metadata: { lazy_preview: true } },
      pending: { kind: "path", path: `/${id}.opj`, bookId: "Book2", rows: 6, cols: 1 },
    };
  }

  it("refuses the save, never serializes, when a dataset becomes pending mid-resolve", async () => {
    useApp.setState({ datasets: [lazyBook("book1")], activeId: "book1", plotWindows: [], focusedWindowId: null });
    let resolveBook1: (d: DataStruct) => void = () => {};
    vi.mocked(fetchBookData).mockImplementation((source) => {
      if (source.path === "/book1.opj") {
        return new Promise((resolve) => {
          resolveBook1 = resolve;
        });
      }
      return Promise.resolve(fullRows);
    });

    const saveCall = useApp.getState().saveWorkspaceToFile();
    await vi.waitFor(() => expect(useApp.getState().status).toContain("fetching"));

    // A second lazy book lands WHILE book1's fetch is still in flight --
    // `resolvePendingDatasets` (already called, already awaiting book1
    // alone) has no way to know book2 exists at all.
    useApp.setState({ datasets: [...useApp.getState().datasets, lazyBook("book2")] });

    resolveBook1(fullRows);
    await saveCall;

    // Refused by name, exactly like the sibling fetch-failure abort just
    // above it in `prepareWorkspaceState` -- never a download of book2's
    // still-decimated preview rows.
    expect(useApp.getState().status).toContain('"book2.opj" was still loading');
    expect(useToasts.getState().toasts.at(-1)).toMatchObject({ kind: "danger" });
    expect(useToasts.getState().toasts.at(-1)?.msg).toContain('"book2.opj" was still loading');
    expect(saveBlob).not.toHaveBeenCalled();
    // The book that turned pending mid-resolve is still pending afterwards --
    // the refusal serialized nothing and resolved nothing on its behalf.
    // (`currentProject` is not asserted: the browser-download fallback this
    // spec exercises never touches it, so that check could not fail.)
    expect(useApp.getState().datasets.find((d) => d.id === "book2")?.pending).toBeDefined();
  });

  // BUG-009: a book whose load failed for good refuses EVERY save (a .dwk must be
  // self-contained), so an unnamed reason was a dead end. The refusal now names
  // the book that failed with THIS error and offers its recovery.
  it("a book that cannot load refuses the save by name, and offers Re-import", async () => {
    const book2 = { ...lazyBook("book2"), source: { kind: "path" as const, path: "/book2.opj" } };
    useApp.setState({ datasets: [lazyBook("book1"), book2], activeId: "book1", plotWindows: [], focusedWindowId: null });
    vi.mocked(fetchBookData).mockImplementation((source) =>
      source.path === "/book2.opj" ? Promise.reject(new Error("source not found")) : Promise.resolve(fullRows),
    );
    const realReimport = useApp.getState().reimportDataset;
    const reimport = vi.fn<(id: string) => Promise<void>>(async () => {});
    useApp.setState({ reimportDataset: reimport });

    await useApp.getState().saveWorkspaceToFile();

    const status = useApp.getState().status;
    expect(status).toMatch(/^save failed — "book2\.opj" could not load its full data \(source not found\)\. Nothing was saved\./);
    expect(status).toMatch(/Re-import it \(or relink it if the file moved\), or remove it, then save again\./);
    expect(saveBlob).not.toHaveBeenCalled();
    const shown = useToasts.getState().toasts.at(-1);
    expect(shown).toMatchObject({ kind: "danger", msg: status, action: { label: "Re-import" } });
    shown!.action!.onClick();
    expect(reimport).toHaveBeenCalledWith("book2");
    useApp.setState({ reimportDataset: realReimport });
    vi.mocked(fetchBookData).mockReset(); // `clearAllMocks` keeps an implementation
  });

  it("never blames an OLDER failure on a different, still-loading book — even in the same words", async () => {
    // book1 failed once earlier and is loading again; book2 fails now, with the
    // SAME text (a backend blip reads "Failed to fetch" for every book). The
    // lookup `packProjectContent.ts` uses — the first pending book with ANY
    // recorded reason — would name book1, and so would matching the text. The
    // save names the book whose fetch rejected with THIS error object.
    useApp.setState({ datasets: [lazyBook("book1"), lazyBook("book2")], activeId: "book1", plotWindows: [], focusedWindowId: null });
    vi.mocked(fetchBookData).mockRejectedValueOnce(new Error("Failed to fetch"));
    await expect(useApp.getState().resolveDataset("book1")).rejects.toThrow("Failed to fetch");
    vi.mocked(fetchBookData).mockImplementation((source) =>
      source.path === "/book2.opj" ? Promise.reject(new Error("Failed to fetch")) : new Promise(() => {}),
    );

    await useApp.getState().saveWorkspaceToFile();

    const status = useApp.getState().status;
    expect(status).toMatch(/^save failed — "book2\.opj" could not load its full data \(Failed to fetch\)/);
    // No recorded source, so Relink cannot help: it is not offered.
    expect(status).toMatch(/Re-import the file, or remove it, then save again\.$/);
    expect(status).not.toContain("book1");
    expect(saveBlob).not.toHaveBeenCalled();
    vi.mocked(fetchBookData).mockReset(); // `clearAllMocks` keeps an implementation
  });
});

describe("an edit made during a slow native write leaves the project unsaved", () => {
  function slowShell(path: string) {
    let land!: () => void;
    let writing = false;
    setShell({
      save_file_dialog: async () => ({ path }),
      write_project_file: () => {
        writing = true;
        return new Promise((r) => (land = () => r({ ok: true, path })));
      },
    });
    return { started: () => writing, land: () => land() };
  }

  it.each(["saveWorkspace", "saveWorkspaceToFile"] as const)("%s", async (action) => {
    const shell = slowShell("/proj/run3.dwk");
    useApp.getState().setCurrentProject({ name: "run3.dwk", path: "/proj/run3.dwk" });
    useProjectLock.setState({ openedAsCopy: true }); // quick save needs no lock bound here
    useApp.getState().markProjectDirty();
    const save = useApp.getState()[action]();
    await vi.waitUntil(shell.started);
    useApp.getState().markProjectDirty(); // what the autosave subscriber does on an edit
    shell.land();
    await save;
    expect(useApp.getState().currentProject?.path).toBe("/proj/run3.dwk");
    expect(useApp.getState().projectDirty).toBe(true);
  });
});
});

describe("Ctrl+S on a project that was opened, not saved, this session", () => {
  const path = "/data/opened.dwk";

  function shellWithoutWriteGrant(chosen: string | null) {
    const api = {
      project_lock_read: vi.fn(async (p: string) =>
        p === chosen && saved ? { record: null } : { record: null, writable: false },
      ),
      save_file_dialog: vi.fn(async () => {
        saved = chosen !== null;
        return { path: chosen };
      }),
      write_project_file: vi.fn(async (p: string) => ({ ok: true, path: p })),
    };
    let saved = false;
    setShell(api);
    useProjectLock.setState({ path, status: "unlocked", record: null, openedAsCopy: false });
    useApp.getState().setCurrentProject({ name: "opened.dwk", path });
    useApp.getState().addDataset({ id: "n", name: "n", data });
    return api;
  }

  it("asks with the Save dialog and writes the chosen file", async () => {
    const api = shellWithoutWriteGrant(path);
    await useApp.getState().saveWorkspace();
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(api.write_project_file).toHaveBeenCalledWith(path, expect.any(String), expect.any(String), false);
    expect(useProjectLock.getState().status).toBe("held-by-me");
    expect(saveBlob).not.toHaveBeenCalled();
  });

  it("writes nothing and keeps the unsaved mark when that dialog is cancelled", async () => {
    const api = shellWithoutWriteGrant(null);
    await useApp.getState().saveWorkspace();
    expect(api.write_project_file).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().currentProject?.path).toBe(path);
  });
});

describe("Save As onto the project this window already holds", () => {
  const path = "/proj/held.dwk";
  async function holding(write: { ok: boolean; error?: string; path?: string }) {
    const api = { save_file_dialog: vi.fn(async () => ({ path })), write_project_file: vi.fn(async () => write) };
    setShell(api);
    await useProjectLock.getState().openProject(path);
    useApp.getState().setCurrentProject({ name: "held.dwk", path });
    useApp.getState().addDataset({ id: "n", name: "n", data });
    useApp.getState().markProjectDirty();
    const token = useProjectLock.getState().record?.token;
    const tryAcquire = vi.spyOn(useProjectLock.getState().provider, "tryAcquire").mockResolvedValue({ acquired: false, record: useProjectLock.getState().record });
    const release = vi.spyOn(useProjectLock.getState().provider, "release");
    await useApp.getState().saveWorkspaceToFile();
    expect(tryAcquire).not.toHaveBeenCalled();
    expect(api.write_project_file).toHaveBeenCalledWith(path, expect.any(String), token, false);
    expect(release).not.toHaveBeenCalled();
    expect(useProjectLock.getState()).toMatchObject({ path, status: "held-by-me" });
  }

  it("writes with the lock it has instead of refusing itself", async () => {
    await holding({ ok: true, path });
    expect(useApp.getState().projectDirty).toBe(false);
  });

  it("keeps that lock when the write fails", async () => {
    await holding({ ok: false, error: "disk full" });
    expect(useApp.getState().projectDirty).toBe(true);
  });
});

describe("Ctrl+S again after the Save dialog did not end in a save", () => {
  const path = "/proj/opened.dwk";
  // The dialog leaves a write grant behind, so the shell now reports the path writable.
  function afterOpen(status: "unlocked" | "held-by-other-live", write: () => Promise<{ ok: boolean; error?: string; path?: string }>) {
    const api = {
      project_lock_read: async () => ({ record: null }),
      save_file_dialog: vi.fn(async () => ({ path })),
      write_project_file: vi.fn(write),
    };
    setShell(api);
    useProjectLock.setState({ path, status, record: null, openedAsCopy: false, needsSaveDialog: true });
    useApp.getState().setCurrentProject({ name: "opened.dwk", path });
    useApp.getState().addDataset({ id: "n", name: "n", data });
    return api;
  }

  // Changed on purpose (round four, item 4): once the holder has gone and the
  // file is unchanged, Ctrl+S takes the lock and saves; it used to open Save As
  // with no word why.
  it("saves in place once the other window has let go", async () => {
    const api = afterOpen("held-by-other-live", async () => ({ ok: true, path }));
    const provider = useProjectLock.getState().provider as ReturnType<typeof freshLockProvider>;
    provider.store.set(path, { instanceId: "other", token: "t", acquiredAt: Date.now(), heartbeatAt: Date.now() });
    await useApp.getState().saveWorkspace();
    expect(api.write_project_file).not.toHaveBeenCalled();
    provider.store.delete(path);
    await useApp.getState().saveWorkspace();
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(api.write_project_file).toHaveBeenCalledTimes(1);
    expect(useApp.getState().projectDirty).toBe(false);
    expect(useProjectLock.getState()).toMatchObject({ status: "held-by-me", needsSaveDialog: false });
    await useApp.getState().saveWorkspace();
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
  });

  it("asks again after a failed write", async () => {
    let fail = true;
    const api = afterOpen("unlocked", async () => (fail ? { ok: false, error: "disk full" } : { ok: true, path }));
    await useApp.getState().saveWorkspace();
    fail = false;
    await useApp.getState().saveWorkspace();
    expect(api.save_file_dialog).toHaveBeenCalledTimes(2);
    expect(useApp.getState().projectDirty).toBe(false);
  });
});

describe("Ctrl+S when the file is no longer the one this window wrote", () => {
  const path = "/proj/mine.dwk";
  async function holding(access: object, refusal?: string) {
    let refuse = refusal !== undefined;
    const api = {
      project_lock_read: vi.fn(async () => ({ record: null, ...access })),
      save_file_dialog: vi.fn(async () => ({ path })),
      write_project_file: vi.fn(async () => {
        const out = refuse ? { ok: false, error: refusal } : { ok: true, path };
        refuse = false; // the dialog's answer allows the next write
        return out;
      }),
    };
    setShell(api);
    await useProjectLock.getState().openProject(path);
    useApp.getState().setCurrentProject({ name: "mine.dwk", path });
    useApp.getState().addDataset({ id: "n", name: "n", data });
    useApp.getState().markProjectDirty();
    useToasts.setState({ toasts: [] });
    return api;
  }
  const told = () => useToasts.getState().toasts.filter((t) => /mine\.dwk was changed by another window or program/.test(t.msg));

  it("says so once, then asks where to save", async () => {
    const api = await holding({ writable: false, reason: "changed on disk" });
    await useApp.getState().saveWorkspace();
    expect(told()).toHaveLength(1);
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(useApp.getState().projectDirty).toBe(false);
  });

  it.each([
    ["changed on disk", 1],
    ["not saved here", 0],
  ])("asks too when only the write finds out (%s)", async (refusal, messages) => {
    const api = await holding({}, refusal);
    await useApp.getState().saveWorkspace();
    expect(told()).toHaveLength(messages);
    expect(api.save_file_dialog).toHaveBeenCalledTimes(1);
    expect(api.write_project_file).toHaveBeenCalledTimes(2);
    expect(saveBlob).not.toHaveBeenCalled();
    expect(useApp.getState().projectDirty).toBe(false);
  });
});

describe("Ctrl+S after this window's lock was refused", () => {
  const path = "/proj/held.dwk";

  // Changed on purpose (round four, item 4): the file is unchanged and the lock
  // free, so the save is in place; Save As is for a file that changed.
  it("takes the lock and saves in place once the holder has gone", async () => {
    const api = { save_file_dialog: vi.fn(async () => ({ path })), write_project_file: vi.fn(async () => ({ ok: true, path })) };
    setShell(api);
    const provider = useProjectLock.getState().provider as ReturnType<typeof freshLockProvider>;
    provider.store.set(path, { instanceId: "other", token: "t", acquiredAt: Date.now(), heartbeatAt: Date.now() });
    await useProjectLock.getState().openProject(path);
    useApp.getState().setCurrentProject({ name: "held.dwk", path });
    useApp.getState().addDataset({ id: "n", name: "n", data });
    provider.store.delete(path);
    await useApp.getState().saveWorkspace();
    expect(api.save_file_dialog).not.toHaveBeenCalled();
    expect(api.write_project_file).toHaveBeenCalledTimes(1);
    expect(useProjectLock.getState()).toMatchObject({ status: "held-by-me", needsSaveDialog: false });
  });

  it("does not ask when the refusal was this window's own lock", async () => {
    setShell({});
    await useProjectLock.getState().openProject(path);
    const provider = useProjectLock.getState().provider as ReturnType<typeof freshLockProvider>;
    // As the backend does: a live lock is not acquired twice, not even by its owner.
    provider.tryAcquire = async (p) => ({ acquired: false, record: provider.store.get(p)! });
    await useProjectLock.getState().openProject(path);
    expect(useProjectLock.getState()).toMatchObject({ status: "held-by-me", needsSaveDialog: false });
  });
});

describe("two Ctrl+S in a row", () => {
  const path = "/proj/big.dwk";
  let land: (() => void) | null; // set while a write waits
  let landed: boolean;
  const write = vi.fn();
  const ask = vi.fn();
  const waiting = () => vi.waitFor(() => expect(land).not.toBeNull());
  beforeEach(() => {
    land = null;
    landed = true;
    write.mockImplementation(async () => {
      landed = false;
      await new Promise<void>((done) => (land = done));
      land = null;
      landed = true;
      return { ok: true, path };
    });
    // While a write lands, its own bytes look like someone else's.
    const read = async () => (landed ? { record: null } : { record: null, writable: false, reason: "changed on disk" });
    setShell({ save_file_dialog: ask, write_project_file: write, project_lock_read: read });
    useApp.getState().setCurrentProject({ name: "big.dwk", path });
    useProjectLock.setState({ path, status: "held-by-me" });
  });

  it("write once: the second joins the first", async () => {
    const first = useApp.getState().saveWorkspace();
    await waiting();
    const second = useApp.getState().saveWorkspace();
    land!();
    await Promise.all([first, second]);
    expect(ask).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(1);
    const third = useApp.getState().saveWorkspace(); // a later press saves again
    await waiting();
    land!();
    await third;
    expect(write).toHaveBeenCalledTimes(2);
  });

  it("save an edit made in between, after the first is done", async () => {
    const first = useApp.getState().saveWorkspace();
    await waiting();
    useApp.getState().addDataset({ id: "late", name: "late", data });
    useApp.getState().markProjectDirty();
    const second = useApp.getState().saveWorkspace();
    land!();
    await first;
    await waiting();
    land!();
    await second;
    expect(ask).not.toHaveBeenCalled();
    expect(write.mock.calls.map((c) => String(c[1]).includes('"late"'))).toEqual([false, true]);
    expect(useApp.getState().projectDirty).toBe(false);
  });

  it("does not save another project opened in between", async () => {
    const press = () => runSaveWorkspace(useApp.getState); // no lazy load: the order below is exact
    const first = press();
    await waiting();
    useApp.getState().markProjectDirty();
    const second = press();
    useApp.setState((s) => ({ docEpoch: s.docEpoch + 1 }));
    land!();
    await Promise.all([first, second]);
    expect(write).toHaveBeenCalledTimes(1);
    // Changed on purpose (round four, item 5): the first write landed, and "cancelled before big.dwk was written" said it had not.
    expect(useApp.getState().status).toBe("the earlier save of big.dwk finished, but the changes made after it were not saved: the workspace was replaced or cleared first");
  });
});
