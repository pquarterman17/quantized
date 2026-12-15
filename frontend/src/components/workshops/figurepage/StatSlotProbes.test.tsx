// The production path of a statistics slot: StatSlotProbes mounts the figure's own Stat stage over its sheet and the slot's
// `stat` body comes out of that stage (the box the full-page view would export), not an XY plot of the sheet.

import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { createFigureDocument } from "../../../lib/figureDocument";
import { statDocumentOf, statSlotKey, statPagePanel } from "../../../lib/figurePageStatSlots";
import { defaultPlotView } from "../../../lib/plotview";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import StatSlotProbes from "./StatSlotProbes";

const DATA: DataStruct = { time: [0, 1, 2, 3], values: [[1, 9], [2, 8], [3, 7], [4, 6]], labels: ["A", "B"], units: ["u", "u"], metadata: {} };
const MIXED: DataStruct = { ...DATA, units: ["u", "v"] };

function seed(data: DataStruct) {
  const view = { ...defaultPlotView(), statMode: true, plotTitle: "Two boxes", yKeys: [0, 1] };
  useApp.setState({
    datasets: [{ id: "d1", name: "scan.dat", data }],
    activeId: "d1", focusedWindowId: null, plotWindows: [], figureDocs: [], status: "",
    editableFigures: [createFigureDocument({ id: "fig-stat", name: "Boxes", datasetId: "d1", view })],
  });
}
beforeEach(() => seed(DATA));

describe("StatSlotProbes", () => {
  it("makes the slot's stat body from the figure's own stage", async () => {
    const source = { kind: "figure" as const, id: "fig-stat", name: "Boxes" };
    const doc = statDocumentOf(source)!;
    expect(doc).not.toBeNull();
    render(<StatSlotProbes found={[{ key: statSlotKey(0, doc.id), doc }]} />);
    const r = await statPagePanel(0, doc);
    expect(r).toHaveProperty("panel");
    if ("panel" in r) {
      expect(r.panel.figure).toEqual({});
      expect(r.panel.stat).toMatchObject({ kind: "box", title: "Two boxes" });
      expect(r.panel.stat?.labels).toHaveLength(2);
    }
  });

  it("a mixed-unit figure is that slot's notice, not an exception", async () => {
    seed(MIXED);
    const doc = statDocumentOf({ kind: "figure" as const, id: "fig-stat", name: "Boxes" })!;
    render(<StatSlotProbes found={[{ key: statSlotKey(0, doc.id), doc }]} />);
    const r = await statPagePanel(0, doc);
    expect(r).toEqual({ refusal: expect.stringContaining("different units") });
  });
});
