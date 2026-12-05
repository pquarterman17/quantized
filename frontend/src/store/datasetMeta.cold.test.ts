// Bundle diet slice 40: setChannelRole and setChannelType run from store/datasetMetaRun.ts (the on-demand
// seam in store/moreActionsLazy.ts). First use, two calls in a row, and undo behave as before.
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resetMoreActionsForTests, warmMoreActions } from "./moreActionsLazy";
import { useApp } from "./useApp";

const sheet = {
  id: "a",
  name: "A",
  data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["Y1", "Y2"], units: ["", ""], metadata: {} },
};
const ds = () => useApp.getState().datasets[0];
const settle = async () => {
  await warmMoreActions();
  await new Promise((r) => setTimeout(r, 0));
};

beforeEach(async () => {
  await warmMoreActions();
  useApp.setState({ datasets: [sheet] as never, activeId: "a", history: [], future: [], status: "" });
  resetMoreActionsForTests();
});

afterEach(async () => {
  resetMoreActionsForTests();
  await warmMoreActions();
});

describe("channel role and type on first use", () => {
  it("a type set before the bodies are in lands once they are, as one undo step", async () => {
    useApp.getState().setChannelType("a", 0, "categorical" as never);
    expect(ds().channelTypes).toBeUndefined(); // not in yet
    await settle();
    expect(ds().channelTypes).toEqual({ 0: "categorical" });
    expect(useApp.getState().history.map((h) => h.label)).toEqual(["channel type"]);
    useApp.getState().undo();
    expect(ds().channelTypes).toBeUndefined();
  });

  it("a role then a type, called cold in a row, land in order", async () => {
    useApp.getState().setChannelRole(0, "x" as never);
    useApp.getState().setChannelType("a", 1, "categorical" as never);
    await settle();
    expect(ds().channelRoles).toEqual({ 0: "x" });
    expect(ds().channelTypes).toEqual({ 1: "categorical" });
    expect(useApp.getState().history.map((h) => h.label)).toEqual(["channel role", "channel type"]);
  });
});
