// Copy Format / Paste Format carries the look of a statistics plot (plan item 53, P96) and never what it plots.

import { describe, expect, it } from "vitest";

import { DEFAULT_PARTS } from "./formatParts";
import { formatPartsPatch } from "./formatPartsPatch";
import { captureGraphFormat, graphFormatPatch, sanitizeGraphFormat } from "./graphFormat";
import { captureStatLook, statLookPatch } from "./graphFormatStat";
import { defaultPlotView } from "./plotview";
import type { StatMarksByMode } from "./plotviewSanitize";

const source: StatMarksByMode = {
  box: {
    points: "all", jitterWidth: 0.4, summary: "mean", errorBars: "sd", labelRotation: 45, boxRule: { whisker: "sd" },
    seriesLooks: { "*": { fillColor: "#112233" }, A: { edgeWidth: 2 } }, sigLook: { size: 9 }, tierBrackets: true,
    comparisons: "brackets", compareMethod: "dunnett", compareControl: "A", compareExact: true, sig: { source: { kind: "result", resultId: "r1" } },
  },
  violin: { errorBars: "column" }, // a column read and nothing else: no look
  paired: { seriesLooks: { "*": { lineWidth: 2.5 } } },
};
const view = (statMarks: StatMarksByMode) => ({ ...defaultPlotView(), statMarks });

it("a paste keeps the target's error bars read from a column", () => {
  expect(statLookPatch({ box: { points: "all", errorBars: "sd" } }, { statMarks: { box: { errorBars: "column", points: "none" } } }).statMarks!.box).toEqual({ errorBars: "column", points: "all" });
});

describe("what is captured", () => {
  it("is the look keys, never the test, the p-values or a column read", () => {
    const look = captureStatLook(source)!;
    expect(Object.keys(look).sort()).toEqual(["box", "paired"]);
    expect(look.box).toEqual({
      points: "all", jitterWidth: 0.4, summary: "mean", errorBars: "sd", labelRotation: 45, boxRule: { whisker: "sd" },
      seriesLooks: { "*": { fillColor: "#112233" }, A: { edgeWidth: 2 } }, sigLook: { size: 9 }, tierBrackets: true,
    });
  });
  it("a plot nobody styled captures nothing: the format has no key and equals the old one", () => {
    expect(captureStatLook(undefined)).toBeUndefined();
    expect(captureStatLook({ box: { comparisons: "letters" } })).toBeUndefined();
    expect("statLook" in captureGraphFormat(defaultPlotView(), [])).toBe(false);
  });
  it("the statistics picks (plot type, columns, colour by) are not in a format", () => {
    const f = captureGraphFormat({ ...view(source), statPicks: { mode: "box", cols: [1] } } as never, []);
    expect(JSON.stringify(f)).not.toContain('"cols"');
  });
});

describe("what a paste does", () => {
  const format = captureGraphFormat(view(source), []);
  const target = view({ box: { points: "none", labelWrap: true, comparisons: "letters", compareMethod: "tukey", seriesLooks: { B: { width: 50 } } }, strip: { points: "all" } });
  it("replaces the look keys of the plot types the format has and keeps the target's own tests", () => {
    const next = graphFormatPatch(format, [], {}, target).statMarks!;
    expect(next.box).toMatchObject({ points: "all", comparisons: "letters", compareMethod: "tukey", sigLook: { size: 9 } });
    expect(next.box?.labelWrap).toBeUndefined(); // the source had none: a restyle, not a merge
    expect(next.box?.seriesLooks).toEqual(source.box?.seriesLooks);
    expect(next.strip).toEqual({ points: "all" }); // a type the format lacks stays as it is
    expect(next.paired).toEqual(source.paired);
  });
  it("a format without a look leaves the target's marks alone (no statMarks key in the patch)", () => {
    expect("statMarks" in graphFormatPatch(captureGraphFormat(defaultPlotView(), []), [], {}, target)).toBe(false);
  });
  it("the parts paste takes it only with its part ticked", () => {
    expect(formatPartsPatch(format, new Set(DEFAULT_PARTS), [], target).patch.statMarks?.box?.points).toBe("all");
    expect(formatPartsPatch(format, new Set(["fontTicks"]), [], target).patch.statMarks).toBeUndefined();
    expect(formatPartsPatch(format, new Set(["statLook"]), [], target).patch.statMarks?.box?.points).toBe("all");
  });
  it("survives a saved template: sanitized on read, a wrong value dropped", () => {
    const saved = JSON.parse(JSON.stringify(format));
    expect(sanitizeGraphFormat(saved)?.statLook).toEqual(format.statLook);
    saved.statLook.box.points = "bogus";
    saved.statLook.violin = 5;
    expect(sanitizeGraphFormat(saved)?.statLook?.box?.points).toBeUndefined();
    expect(sanitizeGraphFormat({ ...saved, statLook: "x" })?.statLook).toBeUndefined();
  });
  it("statLookPatch ignores garbage", () => {
    expect(statLookPatch(7, target)).toEqual({});
    expect(statLookPatch({ box: { points: "bogus" } }, target)).toEqual({});
  });
});
