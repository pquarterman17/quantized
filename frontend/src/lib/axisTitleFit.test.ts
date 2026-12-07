import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { planAxisTitles, planTitle, wrapTitle } from "./axisTitleFit";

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
  it("shrinks (to 70 % at most) only when wrapping into 4 lines is not enough", () => {
    const p = planTitle("a_very_long_unbreakable_title_word", 20, chars, false);
    expect(p?.scale).toBeGreaterThanOrEqual(0.7);
    expect(p?.scale).toBeLessThan(1);
  });
  it("never shrinks a title whose size the user set", () => expect(planTitle("a_very_long_unbreakable_title_word", 20, chars, true)?.scale).toBe(1));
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
  it("does nothing without a canvas (jsdom) and never throws", () => {
    const axes = [{ label: "x".repeat(400), labelFont: "600 12px sans", labelSize: 30 }] as never[];
    expect(() => planAxisTitles(axes, 300, 300, [false])).not.toThrow();
  });
});
