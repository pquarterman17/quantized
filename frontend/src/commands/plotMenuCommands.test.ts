import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../store/useApp";
import { plotMenuCommands } from "./plotMenuCommands";

const reveal = vi.hoisted(() => vi.fn(() => Promise.resolve(true)));
vi.mock("../lib/revealInspectorCard", () => ({ revealInspectorCard: reveal }));

const run = (id: string): void => void plotMenuCommands.find((c) => c.id === id)!.run();

describe("Plot > Insert graph elements", () => {
  beforeEach(() => reveal.mockClear());

  // Their Format panel cards are hidden off a graph, so the row has to go there.
  it.each(["insert-title", "insert-refline", "insert-shade"])("%s leaves the worksheet for the graph", async (id) => {
    useApp.setState({ stageTab: "worksheet" });
    run(id);
    expect(useApp.getState().stageTab).toBe("plot");
    await vi.waitFor(() => expect(reveal).toHaveBeenCalled());
  });

  it("stays on a map, which shows the cards itself", () => {
    useApp.setState({ stageTab: "map" });
    run("insert-refline");
    expect(useApp.getState().stageTab).toBe("map");
  });
});
