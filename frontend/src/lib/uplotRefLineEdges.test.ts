// @vitest-environment jsdom
// The range edge lines are screen furniture. An X range's two edges drag (the plugin hands the id on); the ends of a
// ROW range have no X position, so the plugin never picks them.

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

  it("an X edge drags, a row range's end moves nothing and grabs nothing; a user's own line still drags", () => {
    expect(drag([{ id: "__fit-range-rows-lo", axis: "x", value: 30 }], 30)).toEqual({ moved: [], grabbed: false });
    expect(drag([{ id: "__fit-range-lo", axis: "x", value: 30 }], 30)).toEqual({ moved: [["__fit-range-lo", 50]], grabbed: true });
    expect(drag([{ id: "mine", axis: "x", value: 30 }], 30)).toEqual({ moved: [["mine", 50]], grabbed: true });
  });
});
