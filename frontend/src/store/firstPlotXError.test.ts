// The import toast offers "Bind as X error" for a left-off column named for the X axis (dq beside q); it never binds on its own.
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../lib/types";
import { presentFirstPlot, withFirstPlot } from "./firstPlotNotice";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const q = Array.from({ length: 30 }, (_, i) => 0.1 + i);
const D: Dataset = withFirstPlot({
  id: "xy",
  name: "XYerr.csv",
  data: {
    time: q,
    values: q.map((x) => [1000 / x, x * 0.08, 50 / x]),
    labels: ["I", "dq", "dI"],
    units: ["counts", "1/nm", "counts"],
    metadata: { x_column_name: "q", x_column_unit: "1/nm", technique: "generic" },
  },
});

beforeEach(() => {
  useApp.setState({ datasets: [], activeId: null, plotWindows: [], focusedWindowId: null, history: [], future: [], hiddenChannels: [], errKeys: {}, yKeys: null, y2Keys: null, yScale: "linear", stageTab: "plot", techniqueViewMemory: {} });
  useToasts.setState({ toasts: [] });
});

describe("Bind as X error", () => {
  it("is offered, does nothing until clicked, then binds dq to the X axis", async () => {
    useApp.getState().addDataset(D);
    await presentFirstPlot(useApp.getState, "imported 1 file", "xy");
    const toast = useToasts.getState().toasts.at(-1)!;
    const action = toast.actions?.find((a) => a.label === "Bind as X error");
    expect(action).toBeDefined();
    const before = useApp.getState().datasets[0].errorRoles ?? [];
    expect(before.some((r) => r.axis === "x")).toBe(false);
    action!.onClick();
    const roles = useApp.getState().datasets[0].errorRoles ?? [];
    expect(roles).toContainEqual({ channel: 1, target: -1, axis: "x", side: "both" });
    action!.onClick(); // idempotent
    expect((useApp.getState().datasets[0].errorRoles ?? []).filter((r) => r.channel === 1)).toHaveLength(1);
  });
});
