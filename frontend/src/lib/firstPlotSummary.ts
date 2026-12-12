// "How this was plotted": what the first plot of an imported dataset decided
// (Y1 / Y2 columns, columns left off, an automatic log Y), in a form that stays
// readable after the import toast (store/firstPlotNotice.ts) is gone.
//
// Read from the recorded inference (`metadata.first_plot`, lib/firstPlot.ts),
// never re-inferred: the hint is stored with the dataset, so it survives a
// project save and reopen with no field of its own. What is NEW is checking
// each decision against the view as it stands now. A line is returned only
// while its decision is still in force (the column is still on the right axis,
// still not plotted, Y still on log), so the summary never describes something
// the user has since changed. When they changed the Y / Y2 selection or a
// column role, `edited` says so and the summary names it as theirs.

import { effectiveChannels } from "./plotdata";
import type { FirstPlotHint, OmitReason } from "./firstPlot";
import { techniqueViewDefaults } from "./techniqueDefaults";
import type { Dataset } from "./types";

/** The part of the live view the decisions are checked against. */
export interface SummaryView {
  xKey: number | null;
  yKeys: number[] | null;
  y2Keys: number[] | null;
  yScale: string;
  hiddenChannels: readonly number[];
}

export interface SummaryLine {
  /** The short statement ("Temperature on the right axis"). */
  text: string;
  /** Secondary rationale, shown in the expandable detail. */
  why: string;
}

export interface FirstPlotSummary {
  lines: SummaryLine[];
  /** The Y / Y2 selection or a column role was edited after the first plot. */
  edited: boolean;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The recorded pick, only while it was made for these very columns (a column edit or a derived copy that carried
 *  the metadata along makes its indices meaningless: store/windowDefaults.ts drops it the same way). */
export function firstPlotHint(ds: Dataset): FirstPlotHint | undefined {
  const fp = ds.data.metadata?.first_plot as FirstPlotHint | undefined;
  return fp && same(fp.of, ds.data.labels) ? fp : undefined;
}

const names = (ds: Dataset, cols: number[]): string => {
  const n = cols.map((c) => ds.data.labels[c]);
  return n.length > 3 ? `${n.slice(0, 3).join(", ")} and ${n.length - 3} more` : n.join(", ");
};

const OMIT_TEXT: Record<OmitReason, { tag: string; why: string }> = {
  monitor: {
    tag: "monitor channel",
    why: "A monitor channel (a temperature read against another X, a status or setpoint column, or a constant or repeated-X column) is not plotted, so it does not flatten the data.",
  },
  unit: {
    tag: "different unit",
    why: "Only one extra quantity is placed on the right axis; further units are left off rather than crowded onto one axis.",
  },
  cap: {
    tag: "series limit",
    why: "The first plot draws a limited number of series; the rest stay in Channels.",
  },
};

/** The decisions of `ds`'s first plot that are still in force in `view`, or null when it had none to show. */
export function firstPlotSummary(ds: Dataset, view: SummaryView): FirstPlotSummary | null {
  const fp = firstPlotHint(ds);
  if (!fp) return null;
  const shown = new Set(effectiveChannels(ds.data, view.yKeys, view.xKey, ds.channelRoles).filter((c) => !view.hiddenChannels.includes(c)));
  const lines: SummaryLine[] = [];

  const onRight = (fp.y2 ?? []).filter((c) => view.y2Keys?.includes(c) && shown.has(c));
  if (onRight.length > 0) {
    const left = [...shown].filter((c) => !view.y2Keys?.includes(c));
    lines.push({
      text: `${names(ds, onRight)} on the right axis`,
      why: `${onRight.length > 1 ? "These columns are" : "This column is"} in a different unit${left.length ? ` from ${names(ds, left)}` : ""}, so it gets its own scale instead of flattening the others.`,
    });
  }

  const byReason = new Map<OmitReason, number[]>();
  for (const [k, reason] of Object.entries(fp.why ?? {})) {
    const c = Number(k);
    if (!OMIT_TEXT[reason] || shown.has(c) || view.hiddenChannels.includes(c) || ds.data.labels[c] === undefined) continue;
    byReason.set(reason, [...(byReason.get(reason) ?? []), c]);
  }
  for (const [reason, cols] of byReason) {
    lines.push({ text: `${names(ds, cols)} omitted (${OMIT_TEXT[reason].tag})`, why: `${reason === "monitor" && cols.every((c) => fp.detail?.[c]) ? cols.map((c) => fp.detail?.[c]).join(" ") : OMIT_TEXT[reason].why} Add ${cols.length > 1 ? "them" : "it"} in Channels.` });
  }

  // The series cap is only counted, so it is claimed only while the Y selection is the one it was made for.
  if (fp.capped && same(view.yKeys, fp.y)) {
    lines.push({ text: `${fp.capped} more omitted (${OMIT_TEXT.cap.tag})`, why: `${OMIT_TEXT.cap.why} Add them in Channels.` });
  }

  if (fp.log && view.yScale === "log" && techniqueViewDefaults(ds).yScale !== "log") {
    lines.push({ text: "Log Y applied automatically", why: `Y is positive throughout and spans ${fp.log} decades. Switch to a linear scale in Axes.` });
  }

  // What the first plot would have left in the view, per datasetViewDefaults: the recorded picks, else the default.
  const edited =
    !same(view.yKeys, fp.y) || !same(view.y2Keys, fp.y2) || Object.keys(ds.channelRoles ?? {}).length > 0;
  if (edited) {
    lines.push({
      text: "Columns set by you",
      why: "The Y selection or a column role was changed after the first plot. The lines above describe only what is still in force.",
    });
  }
  return lines.length > 0 ? { lines, edited } : null;
}
