// Pack Project keeps the focused window's per-technique view, as Save does.

import { beforeEach, describe, expect, it } from "vitest";

import { serializeCurrentWorkspaceForPack } from "./packProjectContent";
import { useApp } from "./useApp";

const data = { time: [1, 2], values: [[1], [2]], labels: ["Moment"], units: ["emu"], metadata: { technique: "magnetometry.mvsh" } };

describe("Pack Project view memory", () => {
  beforeEach(() => useApp.setState(useApp.getInitialState(), true));

  it("carries the live view of the focused window", async () => {
    useApp.getState().loadWorkspace({ datasets: [{ id: "a", name: "a.dat", data }] });
    useApp.setState({ yScale: "log" });
    const packed = await serializeCurrentWorkspaceForPack();
    expect(packed.ok).toBe(true);
    if (!packed.ok) return;
    expect(JSON.stringify(JSON.parse(packed.content).techniqueViewMemory)).toContain('"yScale":"log"');
  });
});
