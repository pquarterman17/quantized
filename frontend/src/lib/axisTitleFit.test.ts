import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { planAxisTitles, planTitle, titleAt, wrapTitle } from "./axisTitleFit";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/title_wrap.json"), "utf8")) as { cases: { text: string; width: number; lines: string[] }[] };
const chars = (s: string) => s.length;

describe("wrapTitle: the export's break rule (shared fixture)", () => {
  for (const c of fixture.cases) it(`${c.text.slice(0, 24)} @ ${c.width}`, () => expect(wrapTitle(c.text, c.width, chars)).toEqual(c.lines));
});

describe("planTitle", () => {
  const T = "Book7: Nuclear, Book2: Nuclear, Book6: Nuclear (10 A)";
  it("leaves a title that fits", () => expect(planTitle("Field", 100, chars, false)).toBeNull());
  it("wraps first, at full size, when wrapping is enough", () => {
    const p = planTitle(T, 30, chars, false);
    expect(p?.scale).toBe(1);
    expect(p?.lines.length).toBeGreaterThan(1);
    expect(p?.lines.every((l) => l.length <= 30)).toBe(true);
  });
  it("shrinks only when wrapping into 3 lines is not enough", () => {
    const p = planTitle("a_very_long_unbreakable_title_word", 20, chars, false);
    expect(p?.scale).toBeGreaterThanOrEqual(0.55);
    expect(p?.scale).toBeLessThan(1);
    expect(p?.lines.every((l) => l.length * (p?.scale ?? 1) <= 20)).toBe(true); // nothing is left to run past the axis
  });
  it("a word longer than a narrow tile goes smaller to the floor, then is broken: never clipped", () => {
    const p = planTitle("Temperature (K) / Time (s)", 5, chars, false);
    expect(p?.scale).toBe(0.55);
    expect(p?.lines.join("").replace(/\s/g, "")).toBe("Temperature(K)/Time(s)"); // every word kept
    expect(p?.lines.every((l) => l.length * 0.55 <= 5)).toBe(true);
  });
  it("never shrinks a title whose size the user set, but still breaks a word that cannot fit", () => {
    const p = planTitle("a_very_long_unbreakable_title_word", 20, chars, true);
    expect(p?.scale).toBe(1);
    expect(p?.lines.every((l) => l.length <= 20)).toBe(true);
  });
});

describe("planAxisTitles", () => {
  it("a short title of a compact panel stays whole: its room is the panel less its own narrow bands", () => {
    const compact = { size: 14, labelSize: 12, labelFont: "10px sans-serif" };
    const axes = [{ ...compact, label: "% error" }, { ...compact, side: 3, label: "Count" }] as Parameters<typeof planAxisTitles>[0];
    planAxisTitles(axes, 120, 90, []);
    expect(axes.map((a) => a.label)).toEqual(["% error", "Count"]);
    planAxisTitles(axes, 60, 90, []); // NEG: 24 px of plot are too few for it
    expect(axes[0].label).toBe("%");
  });
  it("a Y title of a panel under 80 px that would need more than two lines stays one line, at 70 %, with an ellipsis", () => {
    const compact = { size: 14, labelSize: 12, labelFont: "10px sans-serif" };
    const axes = [{ ...compact, label: "" }, { ...compact, side: 3, label: "SA, T SA (arb. units) of the spin channel" }] as Parameters<typeof planAxisTitles>[0];
    planAxisTitles(axes, 300, 60, []);
    expect(axes[1].label).toMatch(/…$/);
    expect(String(axes[1].labelFont)).toContain("7px"); // 70 % of 10 px
    expect((axes[1] as { _qzLines?: string[] })._qzLines).toBeUndefined(); // one line: nothing wrapped under it
    expect((axes[1] as { _qzFull?: string })._qzFull).toBe("SA, T SA (arb. units) of the spin channel"); // the page stage shares the whole title
  });
  it("a framed page's panel is built at its PLOT size: its titles run along the plot, not the plot less its bands (#1416)", () => {
    const mk = () => [{ size: 34, labelSize: 30, labelFont: "10px sans-serif", label: "State of Power from 1C HPPC test (W)" }, { size: 50, labelSize: 30, side: 3, labelFont: "10px sans-serif", label: "State (W)" }] as Parameters<typeof planAxisTitles>[0];
    const old = mk();
    planAxisTitles(old, 157, 157, []); // room 157 - 90 = 67 px: four short lines
    const framed = mk();
    planAxisTitles(framed, 157, 157, [], [157, 157]);
    const lines = (a: unknown) => 1 + ((a as { _qzLines?: string[] })._qzLines?.length ?? 0);
    expect(lines(old[0])).toBeGreaterThan(lines(framed[0]));
    expect(lines(framed[0])).toBeLessThanOrEqual(2);
  });
  it("a shrunk title font is a whole px count: uPlot reads the size from `(\\d+)px`, so \"8.4px\" would be 4 px and its extra lines would overlap", () => {
    const axes = [{ size: 34, labelSize: 30, labelFont: "bold 14px sans-serif", label: "State of Power from 1C HPPC test, CCCV test (W) and more words" }] as Parameters<typeof planAxisTitles>[0];
    planAxisTitles(axes, 120, 120, []);
    expect(String(axes[0].labelFont)).toMatch(/\d+px/);
    expect(String(axes[0].labelFont)).not.toMatch(/\d\.\d+px/);
  });
  it("a title cut at 60 characters is written whole where two lines of the axis hold it, and stays cut where they do not", () => {
    const whole = "Moment after field cooling, sample A (emu), Moment after zero field cooling, sample B (emu)";
    const cut = `${whole.slice(0, 59)}…`;
    const mk = () => [{ size: 34, labelSize: 30, labelFont: "10px sans-serif", label: "" }, { size: 50, labelSize: 30, side: 3, labelFont: "10px sans-serif", label: cut, _qzWhole: whole }] as Parameters<typeof planAxisTitles>[0];
    const roomy = mk();
    planAxisTitles(roomy, 800, 800, []);
    const drawn = (a: unknown) => [(a as { label: string }).label, ...((a as { _qzLines?: string[] })._qzLines ?? [])].join(" ");
    expect(drawn(roomy[1])).not.toContain("…");
    expect(drawn(roomy[1]).length).toBe(whole.length);
    const tight = mk();
    planAxisTitles(tight, 200, 130, []); // NEG: two lines of so short an axis cannot hold it
    expect(drawn(tight[1])).toContain("…");
  });
  it("names the whole title of the axis the pointer is on", () => {
    const axis = { side: 3, label: "cut…", _qzWhole: "the whole title", _lpos: 24, labelFont: ["14px sans-serif"] };
    const u = { bbox: { left: 60, top: 10, width: 300, height: 200 }, ctx: { canvas: {} }, axes: [{ side: 2, show: false }, axis], pxRatio: 1 } as never;
    expect(titleAt(u, 12, 110)).toBe("the whole title");
    expect(titleAt(u, 200, 100)).toBe(""); // NEG: inside the plot
  });
  it("does nothing without a canvas (jsdom) and never throws", () => {
    const axes = [{ label: "x".repeat(400), labelFont: "600 12px sans", labelSize: 30 }] as never[];
    expect(() => planAxisTitles(axes, 300, 300, [false])).not.toThrow();
  });
});
