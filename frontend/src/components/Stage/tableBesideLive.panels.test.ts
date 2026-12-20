// One stage, several plots (the panels of a stack or an x-break row): each decides its own tables, and the stage gives up the widest
// room any of them asks, so the panels narrow together and a decision never depends on another panel's.

import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import type { GraphLayer } from "../../lib/graphLayers";
import { besideFor, releaseBeside } from "./tableBesideLive";

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect;

const lattice = (() => {
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const x = Array.from({ length: 300 }, (_, i) => i);
  return [x, ...[0, 1, 2, 3].map(() => x.map(() => rnd() * 30))];
})();

const table = (id: string, rows: string[][]): GraphLayer => ({ id, kind: "table", at: [0.6, 0.05, 0.3, 0.3], rows, header: true, auto: true });
const SMALL = [["P", "V"], ["a", "1"]];
const WIDE = [["Parameter", "Value"], ["A", "3.014 ± 0.010 (fixed)"], ["tau", "1.988 ± 0.018"], ["R²", "0.99955"]];

function stageWith(n: number) {
  const stage = document.body.appendChild(document.createElement("div"));
  stage.className = "qzk-stage";
  const host = stage.appendChild(document.createElement("div"));
  Object.defineProperty(host, "clientWidth", { value: 900, configurable: true });
  const plots = Array.from({ length: n }, (_, i) => {
    const cell = host.appendChild(document.createElement("div"));
    Object.defineProperty(cell, "clientWidth", { value: 900, configurable: true });
    const over = document.createElement("div");
    over.getBoundingClientRect = () => rect(60, 20 + i * 220, 700, 200);
    Object.defineProperty(over, "clientHeight", { value: 200, configurable: true });
    return { over, root: cell.appendChild(document.createElement("div")), data: lattice, scales: { x: { min: 0, max: 60 } } } as unknown as uPlot;
  });
  return { stage, host, plots };
}

describe("besideFor with several plots on one stage", () => {
  it("each plot decides its own tables and the stage gives up the widest room asked", () => {
    const { stage, host, plots } = stageWith(2);
    const a = [table("a", SMALL)];
    const b = [table("b", WIDE)];
    const la = besideFor(stage, plots[0]!, a, undefined, host);
    const lb = besideFor(stage, plots[1]!, b, undefined, host);
    expect(la?.boxes.has("a")).toBe(true);
    expect(lb?.boxes.has("b")).toBe(true);
    expect(lb!.room).toBeGreaterThan(la!.room);
    expect(stage.style.getPropertyValue("--qz-table-room")).toBe(`${lb!.room}px`);
    // the narrower stage (the room is given up) does not change either decision: the full width is read back
    Object.defineProperty(host, "clientWidth", { value: 900 - lb!.room, configurable: true });
    expect(besideFor(stage, plots[0]!, a, undefined, host)?.room).toBe(la!.room);
    expect(besideFor(stage, plots[1]!, b, undefined, host)?.room).toBe(lb!.room);
    releaseBeside(stage);
  });

  it("a plot that loses its tables does not take the other's room away", () => {
    const { stage, host, plots } = stageWith(2);
    const b = [table("b", WIDE)];
    besideFor(stage, plots[0]!, [table("a", SMALL)], undefined, host);
    const lb = besideFor(stage, plots[1]!, b, undefined, host);
    expect(besideFor(stage, plots[0]!, [], undefined, host)).toBeNull();
    expect(stage.style.getPropertyValue("--qz-table-room")).toBe(`${lb!.room}px`);
    expect(besideFor(stage, plots[1]!, [], undefined, host)).toBeNull();
    expect(stage.style.getPropertyValue("--qz-table-room")).toBe("");
  });
});
