// Generations this build cannot use: one written by a newer build (after a downgrade) must survive this build's saves,
// and a damaged record must not stop them.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  autosaveRestoreSettled, clearAutosave, listAutosaveGenerations, loadAutosaveGeneration, resetAutosaveStashState,
  saveAutosave, setAutosaveBackend,
} from "./autosave";
import { localStorageBackend, memoryBackend } from "./autosaveBackend";
import type { Generation } from "./autosaveGenerations";
import { useToasts } from "../store/toasts";
import type { Dataset } from "./types";

const ds = (id: string): Dataset => ({ id, name: id, data: { time: [1], values: [[1]], labels: ["a"], units: [""], metadata: {} } });
const NEWER = '{\n  "format": "quantized-workspace",\n  "version": 999,\n  "datasets": []\n}';

beforeEach(() => {
  localStorage.clear();
  resetAutosaveStashState();
  useToasts.setState({ toasts: [] });
});
afterEach(() => localStorage.clear());

async function saves(n: number): Promise<void> {
  const now = Date.now();
  for (let i = 1; i <= n; i++) expect(await saveAutosave({ datasets: [ds(`d${i}`)] }, now + i)).toBe(true);
}

describe("autosave generations from a newer build", () => {
  it("are kept through more saves than the rotation holds, and reported", async () => {
    setAutosaveBackend(memoryBackend([{ at: Date.now() - 1000, text: NEWER }]));
    expect(await loadAutosaveGeneration()).toBeNull();
    expect(useToasts.getState().toasts.map((t) => t.msg).join(" ")).toMatch(/newer version/);
    autosaveRestoreSettled(); // what startup does after finding nothing to restore
    await saves(5);
    expect((await listAutosaveGenerations()).filter((g) => g.text === NEWER)).toHaveLength(1);
  });

  it("are kept when the library is emptied, and removed by an explicit clear", async () => {
    setAutosaveBackend(memoryBackend([{ at: Date.now() - 1000, text: NEWER }]));
    autosaveRestoreSettled();
    await saves(1);
    expect(await saveAutosave({ datasets: [] }, Date.now() + 10)).toBe(true);
    expect((await listAutosaveGenerations()).map((g) => g.text)).toEqual([NEWER]);
    expect(await clearAutosave()).toBeNull();
    expect(await listAutosaveGenerations()).toEqual([]);
  });
});

describe("damaged autosave records", () => {
  it("a stored record without text does not stop later saves", async () => {
    setAutosaveBackend(memoryBackend([{ at: Date.now() - 1000, text: null } as unknown as Generation]));
    autosaveRestoreSettled();
    await saves(1);
    expect((await loadAutosaveGeneration())?.workspace.datasets[0].id).toBe("d1");
  });

  it("the same in the localStorage slot", async () => {
    localStorage.setItem("qz.autosave", JSON.stringify({ at: Date.now() - 1000, text: null }));
    setAutosaveBackend(localStorageBackend());
    autosaveRestoreSettled();
    await saves(1);
    expect((await loadAutosaveGeneration())?.workspace.datasets[0].id).toBe("d1");
  });
});
