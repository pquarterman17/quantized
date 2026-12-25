import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../store/useApp";
import { plotMenuCommands } from "./plotMenuCommands";

const revealed = vi.hoisted((): string[] => []);
vi.mock("../lib/revealInspectorCard", () => ({ revealInspectorCard: (title: string) => (revealed.push(title), Promise.resolve(true)) }));

const run = (id: string): void => void plotMenuCommands.find((c) => c.id === id)!.run();

describe("Plot > Insert graph elements", () => {
  beforeEach(() => void revealed.splice(0));

  // Their Format panel cards are hidden off a graph, so the row has to go there.
  it.each(["insert-title", "insert-refline", "insert-shade"])("%s leaves the worksheet for the graph", async (id) => {
    useApp.setState({ stageTab: "worksheet" });
    run(id);
    expect(useApp.getState().stageTab).toBe("plot");
    await vi.waitFor(() => expect(revealed).toHaveLength(1));
  });

  it("stays on a map, which shows the cards itself", () => {
    useApp.setState({ stageTab: "map" });
    run("insert-refline");
    expect(useApp.getState().stageTab).toBe("map");
  });
});
