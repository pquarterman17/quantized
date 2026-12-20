import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../store/useApp";
import { useToasts } from "../store/toasts";
import { distinctTails } from "./overlayOpened";
import { plotSelectedTogether } from "./plotSelectedTogether";
import type { Dataset } from "./types";

// A polarised reflectometry file: ++ and -- with their uncertainties, as the parser lays it out, its first plot
// (store/firstPlotNotice) opening on log Y.
const LABELS = ["counts ++", "uncertainty ++", "counts --", "uncertainty --", "resolution"];
const q = Array.from({ length: 30 }, (_, i) => 0.01 + i * 0.004);
function pnr(id: string, name: string, log: boolean): Dataset {
  return {
    id,
    name,
    data: {
      time: q,
      values: q.map((x) => [Math.exp(-60 * x), 1e-4, 0.8 * Math.exp(-60 * x), 1e-4, 1e-3]),
      labels: LABELS,
      units: ["", "", "", "", "1/Ang"],
      metadata: {
        // a sheet with no technique of its own opens on linear Y unless its first plot says log
        ...(log ? { technique: "reflectometry" } : {}),
        default_value_channels: [0, 2],
        error_channels: { 0: 1, 2: 3 },
        first_plot: { of: LABELS, ...(log ? { log: 5 } : {}) },
      },
    },
  };
}

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  useApp.setState({ yScale: "linear" });
});

describe("Overlay in one plot opens the sources the way each opens alone", () => {
  it("draws both spin channels of every file and opens on log Y when all of them do", async () => {
    useApp.setState({ datasets: [pnr("a", "S3_150Oe", true), pnr("b", "S3_300Oe", true)], selectedIds: [] });
    await plotSelectedTogether(["a", "b"]);
    const s = useApp.getState();
    const graph = s.datasets.find((d) => d.linkedCurves);
    expect(graph?.linkedCurves?.map((c) => `${c.datasetId}:${c.yKey}`)).toEqual(["a:0", "a:2", "b:0", "b:2"]);
    expect(graph?.linkedCurves?.[1]?.label).toBe("S3_150Oe: --");
    expect(s.yScale).toBe("log");
  });

  it("stays linear and says why when the sources do not agree on the scale", async () => {
    useApp.setState({ datasets: [pnr("a", "S3_150Oe", true), pnr("b", "S3_300Oe", false)], selectedIds: [] });
    await plotSelectedTogether(["a", "b"]);
    expect(useApp.getState().yScale).not.toBe("log");
    expect(useToasts.getState().toasts.map((t) => t.msg).join(" ")).toMatch(/Y is linear because S3_300Oe opens on linear Y alone/);
  });

  it("keeps one curve per plain source, as before", async () => {
    const plain = (id: string, y: number): Dataset => ({
      id, name: `P${id}`, data: { time: [1, 2, 3], values: [[y], [y], [y]], labels: ["Y"], units: ["V"], metadata: {} },
    });
    useApp.setState({ datasets: [plain("a", 1), plain("b", 2)], selectedIds: [] });
    await plotSelectedTogether(["a", "b"]);
    expect(useApp.getState().datasets.find((d) => d.linkedCurves)?.linkedCurves?.map((c) => c.label)).toEqual(["Pa", "Pb"]);
  });
});

describe("distinctTails", () => {
  it("keeps only what tells the channel labels apart, from a word boundary", () => {
    expect(distinctTails(["counts per incident count ++", "counts per incident count --"])).toEqual(["++", "--"]);
    expect(distinctTails(["Rpp", "Rmm"])).toEqual(["Rpp", "Rmm"]); // shares a letter, not a word
    expect(distinctTails(["Moment", "Moment"])).toEqual(["Moment", "Moment"]);
    expect(distinctTails(["only"])).toEqual(["only"]);
  });
});
