// The export request for a control chart: the result's own per-point arrays, unchanged, so the table
// (statsTestsResultsSpc chartTables), the on-screen chart and the exported figure carry the same limits.

import type { SpcChartFigureSpec } from "./api/exportSpc";
import type { ControlChartResult } from "./api/statsTestsSpc";
import { appliedCaption } from "./spcFrozenMatch";

const TITLES: Record<string, string> = { "xbar-r": "X-bar and R chart", "xbar-s": "X-bar and S chart", imr: "Individuals and moving range chart", p: "P chart", np: "NP chart", c: "C chart", u: "U chart" };

/** The figure title does not wrap by itself: break between words so that long worksheet and column names stay on the page. */
const wrapped = (text: string, width = 70): string => {
  const lines = [""];
  for (const word of text.split(" ").flatMap((w) => w.match(new RegExp(`.{1,${width}}`, "gu")) ?? [])) {
    const last = lines[lines.length - 1];
    if (last && last.length + 1 + word.length > width) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines.join("\n");
};

export function spcFigureSpec(r: ControlChartResult, names?: string[], fmt = "pdf"): SpcChartFigureSpec {
  return {
    panels: r.panels.map((p) => ({
      name: p.name, values: p.values, center: p.center, ...(p.center_line ? { center_line: p.center_line } : {}),
      ucl: p.ucl, lcl: p.lcl, beyond_limits: p.beyond_limits, flagged: p.flagged,
    })),
    phases: r.phases ?? null, limits_mode: r.limits_mode ?? "computed", point_labels: names ?? null,
    title: `${TITLES[r.chart] ?? r.chart}${r.limits_mode === "frozen" && r.limit_set ? `\n${wrapped(appliedCaption(r.limit_set))}` : ""}`, fmt, filename: `control-chart-${r.chart}`,
  };
}
