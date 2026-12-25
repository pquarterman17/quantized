// A session waiting for an answer survives ordinary work, the age cap, an
// unreadable build and every "not now" (lib/autosave.ts's pins).

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({ fetchBookData: vi.fn() }));
vi.mock("../commands/recentProjectReopen", () => ({ openRecentProject: vi.fn().mockResolvedValue("opened") }));

import type { AutosaveBackend } from "./autosaveBackend";

const ds = (name: string, n = 3) => ({
  id: name, name,
  data: { time: Array.from({ length: n }, (_, i) => i), values: Array.from({ length: n }, () => [1]), labels: ["M"], units: ["emu"], metadata: {} },
});

/** A fresh page: every module re-evaluated; localStorage and `backend` survive. */
async function page(backend: AutosaveBackend, mode: "welcome" | "reopen" = "welcome") {
  vi.resetModules();
  vi.doMock("./autosaveBackend", async (orig) => ({ ...(await orig<typeof import("./autosaveBackend")>()), defaultBackend: () => backend }));
  const autosave = await import("./autosave");
  const ws = await import("./workspace");
  const { useApp } = await import("../store/useApp");
  const held = (await import("../store/heldRestore")).useHeldRestore;
  const rec = (await import("../store/recoveryChoice")).useRecoveryChoice;
  const late = await import("./lateRestore");
  const { workflowPrefsSlot } = await import("./workflowPrefs");
  workflowPrefsSlot.save({ ...workflowPrefsSlot.load(), onStartup: mode });
  const { startAutosaveRestore } = await import("../autosaveStartupRestore");
  const boot = async () => {
    const stop = startAutosaveRestore(() => {});
    await vi.dynamicImportSettled();
    for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 0));
    return stop;
  };
  const stop = await boot();
  return { autosave, ws, useApp, held, rec, late, stop };
}
type Ws = typeof import("./workspace");
const names = async (backend: AutosaveBackend, ws: Ws) => (await backend.read()).map((g) => ws.parseWorkspace(g.text).datasets[0].name);

beforeEach(() => localStorage.clear());

describe("a waiting autosave is kept", () => {
  it("welcome: held newest session survives new work after a carried marker", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const t = Date.now() - 100_000;
    const backend = memoryBackend([{ at: t, text: serializeWorkspace({ datasets: [ds("A")] }) }]);
    // launch 2: A held; user ignores the card and works on B.
    let p = await page(backend);
    await p.autosave.saveAutosave({ datasets: [ds("B")] } as never, Date.now());
    p.stop();
    await new Promise((r) => setTimeout(r, 20));
    // launch 3: B held (welcome). User imports C and works.
    p = await page(backend);
    expect(p.held.getState().held?.names).toEqual(["B"]);
    for (let i = 0; i < 3; i++) await p.autosave.saveAutosave({ datasets: [ds("C" + i)] } as never, Date.now() + i);
    expect(await names(backend, p.ws)).toContain("B");
  });

  it("welcome: restoring the held session does not lose the older carried one", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const t = Date.now() - 100_000;
    const backend = memoryBackend([{ at: t, text: serializeWorkspace({ datasets: [ds("A")] }) }]);
    let p = await page(backend);
    await p.autosave.saveAutosave({ datasets: [ds("B")] } as never, Date.now());
    p.stop();
    await new Promise((r) => setTimeout(r, 20));
    p = await page(backend);
    await p.late.replaceRecovered();
    // Held for the status bar's label, not asked on top of the answer just given.
    expect(p.held.getState().held?.names).toEqual(["A"]);
    expect(p.autosave.autosaveHealth().restoreError).toContain("waiting");
    expect(p.autosave.autosaveHealth().restoreKept).toBe(true); // "kept", not "not restored": the restore just worked
    const { useToasts } = await import("../store/toasts");
    expect(useToasts.getState().toasts.filter((t) => t.actions?.length)).toEqual([]);
    for (let i = 0; i < 3; i++) await p.autosave.saveAutosave({ datasets: [ds("C" + i)] } as never, Date.now() + i);
    expect(await names(backend, p.ws)).toContain("A");
  });

  it("reopen: Cancel in the recovery dialog keeps the candidate across a reload", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const t = Date.now() - 100_000;
    const backend = memoryBackend([{ at: t, text: serializeWorkspace({ datasets: [ds("A")] }) }]);
    localStorage.setItem("qz.recentProjects", "");
    let p = await page(backend, "reopen");
    p.stop();
    const { useRecentProjects } = await import("../store/recentProjects");
    useRecentProjects.getState().pushRecentProject("p.dwk", "/p.dwk");
    // make the recent entry older than the autosave
    const list = useRecentProjects.getState().recentProjects.map((e) => ({ ...e, at: new Date(t - 1000).toISOString() }));
    useRecentProjects.setState({ recentProjects: list });
    for (const k of Object.keys(localStorage)) if (/recent/i.test(k)) localStorage.setItem(k, JSON.stringify(list));
    localStorage.removeItem("qz.autosave.pendingRecovery");
    p = await page(backend, "reopen");
    expect(p.rec.getState().pending?.workspace.datasets[0]?.name).toBe("A");
    const { applyCancelRecovery } = await import("./applyRecoveryChoice");
    applyCancelRecovery();
    await vi.waitFor(() => expect(p.held.getState().held?.names).toEqual(["A"]));
    const { useToasts } = await import("../store/toasts");
    expect(useToasts.getState().toasts.filter((t) => t.actions?.length)).toEqual([]);
    await p.autosave.saveAutosave({ datasets: [ds("P")] } as never, Date.now());
    p.stop();
    p = await page(backend, "reopen");
    for (let i = 0; i < 3; i++) await p.autosave.saveAutosave({ datasets: [ds("C" + i)] } as never, Date.now() + i);
    expect(await names(backend, p.ws)).toContain("A");
  });

  it("welcome: a held session is not evicted by the age cap or byte cap", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const old = Date.now() - 40 * 86_400_000;
    const backend = memoryBackend([{ at: old, text: serializeWorkspace({ datasets: [ds("A")] }) }]);
    const p = await page(backend);
    expect(p.held.getState().held?.names).toEqual(["A"]);
    await p.autosave.saveAutosave({ datasets: [ds("B")] } as never, Date.now());
    expect(await names(backend, p.ws)).toContain("A");
  });

  it("an autosave this build cannot read is not rotated away", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const newer = serializeWorkspace({ datasets: [ds("A")] }).replace(/"version":\s*\d+/, '"version":99');
    const backend = memoryBackend([{ at: Date.now() - 1000, text: newer }]);
    const p = await page(backend);
    for (let i = 0; i < 3; i++) await p.autosave.saveAutosave({ datasets: [ds("C" + i)] } as never, Date.now() + i);
    expect((await backend.read()).some((g) => g.text === newer)).toBe(true);
  });

  it("reopen: 'Keep <project>' leaves the autosave candidate reachable next launch", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const t = Date.now() - 100_000;
    const backend = memoryBackend([{ at: t, text: serializeWorkspace({ datasets: [ds("A")] }) }]);
    const recent = async (at: number) => {
      const { useRecentProjects } = await import("../store/recentProjects");
      useRecentProjects.getState().pushRecentProject("p.dwk", "/p.dwk");
      const list = useRecentProjects.getState().recentProjects.map((e) => ({ ...e, at: new Date(at).toISOString() }));
      useRecentProjects.setState({ recentProjects: list });
      for (const k of Object.keys(localStorage)) if (/recent/i.test(k)) localStorage.setItem(k, JSON.stringify(list));
    };
    await recent(t - 1000);
    let p = await page(backend, "reopen");
    expect(p.rec.getState().pending?.workspace.datasets[0]?.name).toBe("A");
    const { applyKeepLastProject } = await import("./applyRecoveryChoice");
    await applyKeepLastProject(p.rec.getState().pending!);
    await recent(Date.now()); // what reopening the project does
    await new Promise((r) => setTimeout(r, 10));
    await p.autosave.saveAutosave({ datasets: [ds("P")] } as never, Date.now());
    p.stop();
    p = await page(backend, "reopen");
    const offered = p.rec.getState().pending?.workspace.datasets[0]?.name;
    expect(JSON.stringify([offered, p.autosave.autosaveHealth().restoreError ?? ""])).toMatch(/"A"|waiting/);
  });
});

describe("what is kept stays bounded", () => {
  it("does not grow with every launch that leaves the offer unanswered", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const t = Date.now() - 100_000;
    const backend = memoryBackend([{ at: t, text: serializeWorkspace({ datasets: [ds("A")] }) }]);
    for (let launch = 0; launch < 10; launch++) {
      const p = await page(backend);
      for (let i = 0; i < 3; i++) await p.autosave.saveAutosave({ datasets: [ds(`L${launch}-${i}`)] } as never, Date.now() + i);
      p.stop();
      await new Promise((r) => setTimeout(r, 15));
    }
    const { parseWorkspace } = await import("./workspace");
    const kept = (await backend.read()).map((g) => parseWorkspace(g.text).datasets[0].name);
    expect(kept.length).toBeLessThanOrEqual(7);
    expect(kept).toContain("A"); // waiting longest
    expect(kept).toContain("L8-2"); // the session before this one
  });

  it("clearing reports success when only the browser's small storage is blocked", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const backend = memoryBackend([{ at: Date.now() - 1000, text: serializeWorkspace({ datasets: [ds("A")] }) }]);
    const p = await page(backend);
    const blocked = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    try {
      expect(await p.autosave.clearAutosave()).toBeNull();
    } finally {
      blocked.mockRestore();
    }
    expect(await backend.read()).toEqual([]);
  });

  it("reports an unreadable autosave once, not at every launch", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const newer = (n: string) => serializeWorkspace({ datasets: [ds(n)] }).replace(/"version":\s*\d+/, '"version":99');
    const backend = memoryBackend([{ at: Date.now() - 1000, text: newer("X") }]);
    const said: number[] = [];
    const launch = async (n: number) => {
      const p = await page(backend);
      const { useToasts } = await import("../store/toasts");
      said.push(useToasts.getState().toasts.filter((t) => t.msg.includes("could not be read")).length);
      await p.autosave.saveAutosave({ datasets: [ds(`C${n}`)] } as never, Date.now());
      p.stop();
      await new Promise((r) => setTimeout(r, 10));
    };
    for (let n = 0; n < 3; n++) await launch(n);
    await backend.write([...(await backend.read()), { at: Date.now(), text: newer("Y") }]);
    await launch(3); // another one is news again
    expect(said).toEqual([1, 0, 0, 1]);
  });

  it("keeps two unreadable generations, and forgets the mark once one reads", async () => {
    const { memoryBackend } = await import("./autosaveBackend");
    const { serializeWorkspace } = await import("./workspace");
    const newer = (n: string) => serializeWorkspace({ datasets: [ds(n)] }).replace(/"version":\s*\d+/, '"version":99');
    const good = serializeWorkspace({ datasets: [ds("G")] });
    const backend = memoryBackend([
      { at: Date.now() - 3000, text: good, unreadable: true },
      { at: Date.now() - 2000, text: newer("X") },
      { at: Date.now() - 1000, text: newer("Y") },
    ]);
    const p = await page(backend);
    for (let i = 0; i < 4; i++) await p.autosave.saveAutosave({ datasets: [ds(`C${i}`)] } as never, Date.now() + i);
    const after = await backend.read();
    expect(after.filter((g) => g.unreadable)).toHaveLength(2);
    expect(after.find((g) => g.text === good)?.unreadable).toBeUndefined();
  });
});
