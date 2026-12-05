// Bundle diet slice 40: loadWorkspace and clearAll run from store/workspaceHydrationRun.ts, a part of
// the on-demand seam in store/moreActionsLazy.ts. First use (the bodies not yet loaded), two calls in
// a row, and undo behave as the in-store bodies did. Its own file because the cold path needs the
// seam reset before the first call.
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resetMoreActionsForTests, warmMoreActions } from "./moreActionsLazy";
import { useApp } from "./useApp";

const sheet = (id: string, name: string) => ({
  id,
  name,
  data: { time: [0, 1], values: [[1, 2]], labels: ["Y"], units: [""], metadata: {} },
});
const ws = (ids: string[]) => ({
  datasets: ids.map((i) => sheet(i, i.toUpperCase())),
  folders: [],
  activeId: ids[0] ?? null,
  selectedIds: [],
  expandedFolders: [],
  originFigures: [],
  originFidelity: [],
  reports: [],
  figureDocs: [],
  editableFigures: [],
});
const ids = () => useApp.getState().datasets.map((d) => d.id);

beforeEach(async () => {
  await warmMoreActions();
  useApp.getState().loadWorkspace(ws(["a"]) as never);
  useApp.setState({ history: [], future: [], status: "" });
  resetMoreActionsForTests();
});

afterEach(async () => {
  resetMoreActionsForTests();
  await warmMoreActions();
});

describe("loadWorkspace and clearAll on first use", () => {
  it("a load made before the bodies are in lands once they are, with its own docEpoch", async () => {
    const epoch = useApp.getState().docEpoch;
    useApp.getState().loadWorkspace(ws(["x", "y"]) as never);
    expect(ids()).toEqual(["a"]); // not in yet: nothing changed
    await warmMoreActions();
    await new Promise((r) => setTimeout(r, 0));
    expect(ids()).toEqual(["x", "y"]);
    expect(useApp.getState().activeId).toBe("x");
    expect(useApp.getState().docEpoch).toBeGreaterThan(epoch);
    expect(useApp.getState().status).toMatch(/^loaded workspace — 2 datasets/);
  });

  it("two loads in a row land in call order", async () => {
    useApp.getState().loadWorkspace(ws(["x"]) as never);
    useApp.getState().loadWorkspace(ws(["y", "z"]) as never);
    await warmMoreActions();
    await new Promise((r) => setTimeout(r, 0));
    expect(ids()).toEqual(["y", "z"]);
  });

  it("Remove all called cold keeps its steps together: one undo entry, then the status it sets", async () => {
    useApp.getState().clearAll();
    expect(ids()).toEqual(["a"]);
    await warmMoreActions();
    await new Promise((r) => setTimeout(r, 0));
    expect(ids()).toEqual([]);
    expect(useApp.getState().history.map((h) => h.label)).toEqual(["remove all"]);
    expect(useApp.getState().status).toBe("removed all datasets, folders, figures, and reports");
    // Undo brings the dataset back, exactly as before the move.
    useApp.getState().undo();
    expect(ids()).toEqual(["a"]);
  });

  it("warm, a load is synchronous and a second Remove all after it still undoes in order", async () => {
    await warmMoreActions();
    useApp.getState().loadWorkspace(ws(["x"]) as never);
    expect(ids()).toEqual(["x"]); // synchronous once warm
    useApp.getState().clearAll();
    expect(ids()).toEqual([]);
    useApp.getState().undo();
    expect(ids()).toEqual(["x"]);
  });
});
