// Smart auto-scale stays reachable (menu and palette) now that the window layout has no plot toolbar.
import { describe, expect, it, vi } from "vitest";

import { publishStageActions } from "../components/Stage/stageActionsBridge";
import type { PlotStageActions } from "../components/Stage/usePlotStageActions";
import { useApp } from "../store/useApp";
import { buildPlotCommands } from "./plotCommands";

const cmd = () => buildPlotCommands(useApp.getState).find((a) => a.id === "smart-autoscale")!;

describe("the Smart auto-scale command", () => {
  it("runs the mounted stage's own auto-scale", () => {
    const smartScale = vi.fn();
    const withdraw = publishStageActions({ smartScale } as unknown as PlotStageActions);
    cmd().run();
    expect(smartScale).toHaveBeenCalledOnce();
    withdraw();
  });

  it("says why when no graph is mounted", () => {
    cmd().run();
    expect(useApp.getState().statusWarn).toBe("No graph is ready for Smart auto-scale");
  });
});
