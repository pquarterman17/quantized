import type uPlot from "uplot";
import { beforeAll, describe, expect, it } from "vitest";

import type { RichNode } from "./richtext";
import { spanAst } from "./richSpans";
import { fitTitleBands, rotOf, styleTitleEl, styleTopTitle, weightOf, withSpans } from "./uplotTitleLook";

beforeAll(() => {
  // jsdom has no canvas: a measuring context of 8 px per character.
  HTMLCanvasElement.prototype.getContext = (() => ({ font: "", save() {}, restore() {}, measureText: (t: string) => ({ width: t.length * 8 }) })) as never;
});

const text = (t: string): RichNode[] => [{ kind: "text", text: t, italic: false }];
const axes = () => ({ axes: [{ label: "x", labelSize: 30 }, { label: "y", labelSize: 30 }, { label: "y2", labelSize: 30 }] }) as unknown as uPlot.Options;
const font = { family: "sans-serif", weight: "600" };

describe("fitTitleBands", () => {
  it("gives a hidden title's band back to the plot (no label, so uPlot reserves nothing)", () => {
    const o = axes();
    fitTitleBands(o, [null, text("Y"), null], {}, { x: true, y: true }, font, 14);
    expect(o.axes![0].label).toBeUndefined();
    expect(o.axes![1].label).toBe("y");
    expect(o.axes![1].labelSize).toBe(30);
  });

  it("widens the band of a title turned off its axis' angle, by what its box takes", () => {
    const o = axes();
    // 20 characters x 8 = 160 px wide, 14 px high: flat on Y (default 90) takes 160 across the band; X turned to 90 takes 160 high
    fitTitleBands(o, [text("x".repeat(20)), text("y".repeat(20)), null], { x: { look: { rot: 90 } }, y: { look: { rot: 0 } } }, { x: true, y: true }, font, 14);
    expect(o.axes![0].labelSize).toBe(30 + 160 - 14);
    expect(o.axes![1].labelSize).toBe(30 + 160 - 14);
  });

  it("leaves an untouched axis exactly as it was", () => {
    const o = axes();
    fitTitleBands(o, [text("x"), text("y"), null], { x: { bold: true } }, { x: true, y: true }, font, 14);
    expect(o.axes!.map((a) => a.labelSize)).toEqual([30, 30, 30]);
  });
});

it("rotOf: an axis' own angle unless set", () => {
  expect([rotOf("x", undefined), rotOf("y", undefined), rotOf("y2", undefined), rotOf("x", { look: { rot: 45 } })]).toEqual([0, 90, 270, 45]);
});

it("weightOf: a title with its own font is regular until Bold is ticked, as in the export; any other keeps the plot's weight", () => {
  const serif = { look: { family: "DejaVu Serif" } };
  expect([weightOf(undefined, "600"), weightOf({ look: { color: "#112233" } }, "600"), weightOf(serif, "600"), weightOf({ ...serif, bold: true }, "600"), weightOf({ bold: true }, "600")]).toEqual(["600", "600", "400", "700", "700"]);
  const o = { axes: [{ side: 0, label: "top" }] } as unknown as uPlot.Options;
  styleTopTitle(o, serif, "sans-serif", 14);
  expect(String(o.axes![0].labelFont)).toMatch(/^400 14px /);
});

describe("styleTitleEl", () => {
  it("aligns a left title at the plot's edge and moves it by its offset; a panel grid's titles take the font look only", () => {
    const el = document.createElement("div");
    styleTitleEl(el, { look: { family: "DejaVu Serif", color: "#112233", al: "l", dx: 5, dy: -2 } }, "sans-serif", 48, 12, true);
    expect(el.style.textAlign).toBe("left");
    expect(el.style.paddingLeft).toBe("48px");
    expect(el.style.transform).toBe("translate(5px, -2px)");
    expect(el.style.color).toBe("rgb(17, 34, 51)");
    expect(el.style.fontFamily).toContain("DejaVu Serif");
    expect(el.style.fontWeight).toBe("400");
    const panel = document.createElement("div");
    styleTitleEl(panel, { look: { al: "l", dx: 5, color: "#112233" } }, "sans-serif", 48, 12, false);
    expect(panel.style.textAlign).toBe("");
    expect(panel.style.transform).toBe("");
    expect(panel.style.color).toBe("rgb(17, 34, 51)");
  });
});

describe("spans", () => {
  const rich = "a<size=30>BIG</size>";
  it("a title with a larger run takes a taller band, and swaps in only for exactly its own text", () => {
    const o = axes();
    const ast = withSpans(text("aBIG"), { look: { rich } });
    expect(ast).toEqual(spanAst(rich));
    fitTitleBands(o, [ast, null, null], { x: { look: { rich } } }, { x: true }, font, 14);
    expect(o.axes![0].labelSize).toBe(30 + Math.ceil(40 - 14)); // 30 pt = 40 px, one em of line
    expect(withSpans(text("other"), { look: { rich } })).toEqual(text("other")); // stale: never drawn
    expect(withSpans(text("aBIG"), undefined)).toEqual(text("aBIG"));
  });
});
