// browser-look37 W1 (found beside it): SOP_meas Graph4's histogram strips carry the layer's own "Divide by 0.5" (the
// axis reads percent, 2 x the count) on the PANEL, not on the window. The on-demand axis-extras chunk was only asked
// for by the window's shared formats, so a page whose every extra lives on a panel never loaded it and drew the strip's
// ticks undivided, while the export (which always divides) read 0..50. The stage now asks for the panels' own formats.
import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { axisExtrasApplier } from "../../lib/axisExtrasHook";
import { spatialComposition } from "../../lib/composition";
import type { SpatialPanel } from "../../lib/multipanel";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";
import { spatialPanelFmts } from "./spatialFrameFit";

vi.mock("uplot", () => ({
  default: class {
    static pxRatio = 1;
    scales = { x: { min: 0, max: 1 } };
    width = 0;
    height = 0;
    bbox = { left: 0, top: 0, width: 0, height: 0 };
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
  },
}));

const ds: Dataset = {
  id: "d1", name: "Book1",
  data: { time: [1, 2, 3], values: [[5], [6], [7]], labels: ["B"], units: [""], metadata: {} },
};
const panel = (fmt?: SpatialPanel["fmt"]): SpatialPanel => ({
  datasetId: "d1", xKey: null, yKeys: [0], xLim: [0, 4], yLim: [0, 25], xLog: false, yLog: false, row: 0, col: 0,
  ...(fmt ? { fmt } : {}),
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
});

describe("a panel's own axis format reaches the lazy plot parts", () => {
  it("lists every panel's x, y and y2 format, and nothing for a panel without one", () => {
    const divide = { y: { divide: 0.5, divideMark: false }, y2: {} };
    expect(spatialPanelFmts([panel(), panel(divide)])).toEqual([{ divide: 0.5, divideMark: false }, {}]);
    expect(spatialPanelFmts([panel()])).toEqual([]);
  });

  it("loads the axis-extras chunk for a page whose only extra is a panel's Divide by", async () => {
    expect(axisExtrasApplier()).toBeNull(); // nothing asked for it yet in this test file
    const comp = spatialComposition([panel({ y: { divide: 0.5, divideMark: false }, y2: {} })]);
    useApp.setState({ datasets: [ds], activeId: "d1", composition: comp });
    render(<MultiPanelStage composition={comp} />);
    await waitFor(() => expect(axisExtrasApplier()).not.toBeNull());
  });
});
