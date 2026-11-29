// @vitest-environment jsdom
// Curve Fit's fit-range edge lines are screen furniture: the reference-line plugin must never pick one up.

import { describe, expect, it } from "vitest";

import { refLinePlugin } from "./uplotRegionShades";

describe("a mouse drag on a fit-range edge line", () => {
  // The plugin's own pointer handlers on a stand-in plot: x identity in px, the plot area at the page origin.
  function drag(lines: { id: string; axis: "x"; value: number }[], at: number) {
    const over = document.createElement("div");
    over.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}) });
    document.body.append(over);
    const u = { over, valToPos: (v: number) => v, posToVal: (p: number) => p, redraw: () => undefined, scales: {} } as never;
    const moved: [string, number][] = [];
    const plugin = refLinePlugin(lines, "#000", { onMove: (id, v) => moved.push([id, v]), interactive: true });
    (plugin.hooks!.ready as (u: never) => void)(u);
    const down = new MouseEvent("mousedown", { button: 0, clientX: at, clientY: 10, bubbles: true, cancelable: true });
    over.dispatchEvent(down);
    document.dispatchEvent(new MouseEvent("mouseup", { clientX: at + 20, clientY: 10 }));
    over.remove();
    return { moved, grabbed: down.defaultPrevented };
  }

  it("moves nothing and grabs nothing (so no onMove, hence no undo entry); a user's own line still drags", () => {
    expect(drag([{ id: "__fit-range-lo", axis: "x", value: 30 }], 30)).toEqual({ moved: [], grabbed: false });
    expect(drag([{ id: "mine", axis: "x", value: 30 }], 30)).toEqual({ moved: [["mine", 50]], grabbed: true });
  });
});
