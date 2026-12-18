// A log-spaced sweep (X 1..1e6) opens linear; the import toast OFFERS "Log X" by the same decades rule as log Y
// and never applies it. A linear ramp over the same range does not qualify.
import { beforeEach, describe, expect, it } from "vitest";

import { xLogSpan } from "../lib/firstPlot";
import type { Dataset } from "../lib/types";
import { presentFirstPlot, withFirstPlot } from "./firstPlotNotice";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

const N = 120;
const mk = (id: string, x: number[]): Dataset =>
  withFirstPlot({
    id,
    name: `${id}.csv`,
    data: { time: x, values: x.map((_, i) => [Math.sin(i / 7) + 2]), labels: ["Z"], units: ["ohm"], metadata: { x_column_name: "Frequency", x_column_unit: "Hz", technique: "generic" } },
  });
const logSweep = Array.from({ length: N }, (_, i) => 10 ** ((6 * i) / (N - 1)));
const ramp = Array.from({ length: N }, (_, i) => 1 + (1e6 * i) / (N - 1));

describe("log X offer", () => {
  beforeEach(() => useApp.setState(useApp.getInitialState()));

  it("xLogSpan: log sweep spans ~6 decades, a linear ramp and non-positive X do not qualify", () => {
    expect(xLogSpan(mk("a", logSweep).data, null)).toBeGreaterThan(5);
    expect(xLogSpan(mk("b", ramp).data, null)).toBe(0);
    expect(xLogSpan(mk("c", [0, ...logSweep.slice(1)]).data, null)).toBe(0);
  });

  it("offers Log X for a log sweep without applying it", async () => {
    useApp.getState().addDataset(mk("sweep", logSweep));
    expect(await presentFirstPlot(useApp.getState, "imported 1 file", "sweep")).toBe(true);
    const t = useToasts.getState().toasts.at(-1)!;
    expect(t.msg).toMatch(/X spans [\d.]+ decades/);
    expect(useApp.getState().xScale).toBe("linear");
    t.actions!.find((a) => a.label === "Log X")!.onClick();
    expect(useApp.getState().xScale).toBe("log");
  });

  it("says nothing for a linear ramp", async () => {
    useApp.getState().addDataset(mk("ramp", ramp));
    expect(await presentFirstPlot(useApp.getState, "imported 1 file", "ramp")).toBe(false);
  });
});
