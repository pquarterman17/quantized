// Bundle diet slice 40: eight report / figure-document actions run from store/reportsFigureDocsRun.ts,
// a part of the on-demand seam in store/moreActionsLazy.ts. First use (bodies not yet loaded), two
// calls in a row, and undo behave as the in-store bodies did.
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resetMoreActionsForTests, warmMoreActions } from "./moreActionsLazy";
import { useApp } from "./useApp";

const report = (id: string, name: string) => ({ id, name, datasetId: null, report: { sections: [] } });
const doc = (id: string, name: string) => ({ id, name, live: false, datasetId: null });
const labels = () => useApp.getState().history.map((h) => h.label);
const settle = async () => {
  await warmMoreActions();
  await new Promise((r) => setTimeout(r, 0));
};

beforeEach(async () => {
  await warmMoreActions();
  useApp.setState({
    reports: [report("r1", "One"), report("r2", "Two")] as never,
    figureDocs: [doc("f1", "Fig")] as never,
    history: [],
    future: [],
    trash: [],
    status: "",
  });
  resetMoreActionsForTests();
});

afterEach(async () => {
  resetMoreActionsForTests();
  await warmMoreActions();
});

describe("report and figure-document actions on first use", () => {
  it("a rename made before the bodies are in lands once they are, as one undo step", async () => {
    useApp.getState().renameReport("r1", "Renamed");
    expect(useApp.getState().reports[0].name).toBe("One"); // not in yet
    await settle();
    expect(useApp.getState().reports[0].name).toBe("Renamed");
    expect(labels()).toEqual(["rename report"]);
    useApp.getState().undo();
    expect(useApp.getState().reports[0].name).toBe("One");
  });

  it("two quick calls in a row land in call order, each with its own undo step", async () => {
    useApp.getState().renameFigureDoc("f1", "A");
    useApp.getState().duplicateFigureDoc("f1");
    useApp.getState().renameFigureDoc("f1", "B");
    await settle();
    expect(useApp.getState().figureDocs.map((d) => d.name)).toEqual(["B", "A copy"]);
    expect(labels()).toEqual(["rename figure", "duplicate figure", "rename figure"]);
    useApp.getState().undo();
    useApp.getState().undo();
    expect(useApp.getState().figureDocs.map((d) => d.name)).toEqual(["A"]);
  });

  it("Remove report called cold moves it to the Trash and one undo brings it back", async () => {
    useApp.getState().removeReport("r2");
    expect(useApp.getState().reports).toHaveLength(2);
    await settle();
    expect(useApp.getState().reports.map((r) => r.id)).toEqual(["r1"]);
    useApp.getState().undo();
    expect(useApp.getState().reports.map((r) => r.id)).toEqual(["r1", "r2"]);
  });

  it("warm, the add and the open are synchronous", async () => {
    await warmMoreActions();
    useApp.getState().addFigureDoc(doc("f2", "Second") as never);
    expect(useApp.getState().figureDocs.map((d) => d.id)).toEqual(["f1", "f2"]);
    expect(labels()).toEqual(["save figure"]);
  });
});
