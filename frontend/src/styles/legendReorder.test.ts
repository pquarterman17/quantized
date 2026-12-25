// The legend's reorder buttons of a hand-placed or fitted box show beside the row they belong to. jsdom lays nothing out and has no
// hover, so the sheet is read: which of its rules apply to a button's strip, and what the later ones leave it with.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "shell.css"), "utf8").replace(/\r/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) => sel!.includes("qzk-legend-reorder") && !sel!.includes(":hover"));

/** The declarations of the reorder strip in a legend of `rows` (inner HTML of the box's content) on a stage flagged `flags`. */
function strip(rows: (it: string) => string, boxStyle: string, flags: string[] = []): Record<string, string> {
  const stage = document.createElement("div");
  stage.className = "qzk-stage";
  flags.forEach((f) => stage.setAttribute(f, ""));
  const it = `<div class="it"><span class="qzk-legend-reorder"></span></div>`;
  stage.innerHTML = `<div class="qzk-legend" style="${boxStyle}"><div class="qzk-legend-content">${rows(it)}</div></div>`;
  const el = stage.querySelector(".qzk-legend-reorder")!;
  const out: Record<string, string> = {};
  for (const [, selector, body] of rules) {
    if (!el.matches(selector!.trim())) continue;
    for (const d of body!.split(";")) {
      const [name, value] = d.split(":").map((v) => v.trim());
      if (name && value) out[name] = value;
    }
  }
  return out;
}

const HAND = "--lg-k: 0.5,0.5";
const one = (it: string) => it + it;
const cols = (it: string) => `<div class="qzk-legend-cols"><div class="qzk-legend-col">${it}</div><div class="qzk-legend-col">${it}</div></div>`;
const grid = (it: string) => `<div class="qzk-legend-grid">${it}${it}</div>`;

describe("the reorder buttons of a hand-placed or fitted legend", () => {
  it.each([["hand-placed", HAND, []], ["tight", "", ["data-lg-tight"]]])("start at the row's edge, with no gap the pointer drops through (%s)", (_name, style, flags) => {
    const s = strip(one, style as string, flags as string[]);
    expect(s.position).toBe("absolute");
    expect(s.left).toBe("100%");
    expect(s["margin-left"]).toBe("0");
  });

  it.each([
    ["a hand-placed list", one, HAND, ["data-lg-n"]],
    ["an imported place", one, "", ["data-lg-n", "data-lg-tight"]],
  ] as const)("stack in the gap after their row in columns the app fitted (%s)", (_name, rows, style, flags) => {
    const s = strip(rows, style, [...flags]);
    expect(s.position).toBe("absolute");
    expect(s["flex-direction"]).toBe("column");
    expect(s.width).toBe("min(0.9em, 13px)"); // within the columns' gap, 1.2em of the box's own text
    expect(s["margin-left"]).toBe("0");
  });

  it.each([
    ["columns", cols, HAND, []],
    ["a grid", grid, HAND, []],
    ["tight columns", cols, "", ["data-lg-tight"]],
  ] as const)("keep their own room in the row in %s, over no neighbour", (_name, rows, style, flags) => {
    const s = strip(rows, style, [...flags]);
    expect(s.position).toBe("static");
    expect(s["padding-left"]).toBe("0");
    expect(s["margin-left"]).toBe("6px");
  });
});
