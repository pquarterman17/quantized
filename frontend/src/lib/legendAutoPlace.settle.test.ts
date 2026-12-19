// The legend's compact mode must not feed on its own result. An OUTSIDE legend takes a column from the plot (`--qz-out-w`); the
// compact (narrow, tiny) legend is a narrower column; deciding "compact" from the plot's own width made the two chase each other at
// some stage sizes: compact legend -> wider frame -> not compact -> wider legend -> narrower frame -> compact ... and the plot was rebuilt
// for ever (CI, nine-curves.csv, stage about 354 x 308 under load). The decision is now made from the frame plus the columns taken from
// it, i.e. the stage's own size, so the same size always gives the same layout, from whichever size it is reached.
// This models the layout (frame = stage - gutters - the legend column - a table column) and runs `placeLegend` as the frame loop does.

import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { placeLegend } from "./legendAutoPlace";

const GUTTER = 90; // the Y axis, its title and the right padding
const WIDTH = { tiny: 75, narrow: 98, full: 110 }; // an outside legend's width in each mode (measured: 75 and 98)

function rig(room = 0) {
  const stage = document.createElement("div");
  const box = document.createElement("div");
  box.className = "qzk-legend out";
  Object.defineProperty(box, "offsetWidth", { get: () => (stage.hasAttribute("data-tiny-frame") ? WIDTH.tiny : stage.hasAttribute("data-narrow-frame") ? WIDTH.narrow : WIDTH.full) });
  Object.defineProperty(box, "offsetHeight", { value: 120 });
  stage.appendChild(box);
  if (room > 0) stage.style.setProperty("--qz-table-room", `${room}px`);
  let size = 400;
  const frame = () => size - GUTTER - ((parseFloat(stage.style.getPropertyValue("--qz-out-w")) || 200) + 16) - room;
  const xs = [0, 50, 100];
  // The plot is rebuilt when its frame changes, and a rebuilt plot measures 0 wide until it is laid out (as the product does).
  let lastFrame = frame();
  let fresh = false;
  const plot = {
    data: [xs, [10, 50, 90]],
    series: [{}, { show: true, scale: "y" }],
    valToPos: (v: number, key: string) => (key === "x" ? (v / 100) * 150 : 100 - (v / 100) * 100),
    over: { getBoundingClientRect: () => ({ width: fresh ? 0 : frame(), height: 108 }) },
  } as unknown as uPlot;
  const state = () => `${Math.round(frame())}|${stage.style.getPropertyValue("--qz-out-w")}|${stage.hasAttribute("data-tiny-frame")}|${stage.hasAttribute("data-narrow-frame")}`;
  /** Resize the stage, then run `n` frames of the legend loop; the state after each. */
  const run = (to: number, n: number): string[] => {
    size = to;
    const seen: string[] = [];
    for (let i = 0; i < n; i++) {
      placeLegend(plot, stage);
      fresh = Math.round(frame()) !== Math.round(lastFrame); // this pass changed the frame: the plot is rebuilt, and measures 0 next time
      lastFrame = frame();
      seen.push(state());
    }
    return seen;
  };
  return { run };
}

describe("the outside legend's compact mode", () => {
  it("settles at every stage size from 300 to 560 px, in one step, and stays settled", () => {
    const bad: string[] = [];
    for (let s = 300; s <= 560; s += 2) {
      const seen = rig().run(s, 12);
      const quiet = seen.slice(2); // the first frame may still be catching up with the CSS default column
      if (new Set(quiet).size !== 1) bad.push(`${s}: ${[...new Set(seen)].join(" , ")}`);
    }
    expect(bad).toEqual([]);
  });

  it("gives the same layout from a larger size and from a smaller one", () => {
    const bad: string[] = [];
    for (let s = 300; s <= 560; s += 4) {
      for (const room of [0, 120]) {
        if (s - GUTTER - (WIDTH.full + 16) - room < 60) continue; // no plot left to measure: not a layout
        const final = (from: number): string => { const r = rig(room); r.run(from, 6); return r.run(s, 8).at(-1)!; };
        const direct = rig(room).run(s, 8).at(-1)!;
        const [big, small] = [final(s + 80), final(s - 80)];
        if (big !== direct || small !== direct) bad.push(`${s}/${room}: direct ${direct}, from larger ${big}, from smaller ${small}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
