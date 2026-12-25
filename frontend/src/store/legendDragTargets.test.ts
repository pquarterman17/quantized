// Where a dragged legend row lands: on an axis band it re-plots the curve (the legend stays), elsewhere on the plot it
// moves the legend.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { beginLegendDrag, endLegendDrag, legendDrag } from "../lib/legendDrag";
import { armLegendDragTargets } from "./legendDragTargets";
import { useApp } from "./useApp";

const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

let stage: HTMLElement;
const stageDrop = vi.fn();

beforeEach(() => {
  stage = document.createElement("div");
  stage.innerHTML = '<div class="u-over"></div><div class="qzk-legend"></div>';
  document.body.appendChild(stage);
  stage.getBoundingClientRect = rect(0, 0, 800, 500);
  stage.querySelector(".u-over")!.getBoundingClientRect = rect(50, 10, 735, 440); // no Y2 axis: a 15 px right gutter
  stage.querySelector(".qzk-legend")!.getBoundingClientRect = rect(600, 20, 120, 40);
  stage.addEventListener("drop", stageDrop);
  stageDrop.mockClear();
  useApp.setState({ plotTool: "pointer", legendPos: "ne", legendXY: null, legendFrameXY: null, history: [], future: [] });
  beginLegendDrag({ datasetId: "d", channel: 0, box: stage.querySelector<HTMLElement>(".qzk-legend")!, grab: [10, 10] });
  armLegendDragTargets();
});
afterEach(() => {
  endLegendDrag();
  stage.remove();
});

const fire = (type: "dragover" | "drop", x: number, y: number) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  stage.querySelector(".u-over")!.dispatchEvent(e);
  return e;
};

describe("a legend row dragged over the plot", () => {
  it.each([["Y2", 740, 200], ["Y", 60, 200], ["X", 400, 440]])("leaves a drop on the %s band to the stage, though the band is inside the frame", (_band, x, y) => {
    fire("dragover", x, y);
    expect(legendDrag()?.moving).toBe(false);
    fire("drop", x, y);
    expect(stageDrop).toHaveBeenCalledTimes(1);
    expect(useApp.getState().legendFrameXY).toBeNull();
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("moves the legend when dropped clear of the bands", () => {
    fire("dragover", 400, 200);
    expect(legendDrag()?.moving).toBe(true);
    fire("drop", 400, 200);
    expect(stageDrop).not.toHaveBeenCalled();
    expect(useApp.getState().legendFrameXY).not.toBeNull();
  });
});

describe("what a row drop did, in the status line", () => {
  const data = { time: [1], values: [[1]], labels: ["Voltage"], units: ["V"], metadata: {} };
  const status = async () => {
    await new Promise((done) => setTimeout(done, 0));
    return useApp.getState().status;
  };
  beforeEach(() => useApp.setState({ datasets: [{ id: "d", name: "d", data }], y2Keys: null, status: "" }));

  it("names the axis a band drop re-plotted the curve on", async () => {
    stageDrop.mockImplementationOnce(() => useApp.setState({ y2Keys: [0] })); // the stage's own band drop
    fire("drop", 740, 200);
    expect(await status()).toBe("Voltage is now plotted on Y2 (Ctrl+Z undoes it)");
  });

  it("says the legend moved", async () => {
    fire("drop", 400, 200);
    expect(await status()).toBe("Legend moved (Ctrl+Z undoes it)");
  });

  it("says nothing when the drop changed nothing", async () => {
    fire("drop", 740, 200);
    expect(await status()).toBe("");
  });
});
