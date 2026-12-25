// The label rules of GUI_REDESIGN_PLAN (section 2 and 6), pinned over every
// command: sentence case, no parentheses or ticket ids, "…" if and only if the
// command opens something the user must answer, and no two commands that read
// the same. A new command either follows them or adds its id to OPENS_INPUT
// (commands/dialogCommands.ts).
import { describe, expect, it } from "vitest";

import { buildAppActions } from "../appCommands";
import { buildHistoryActions } from "../components/history/useHistoryCommands";
import { useApp } from "../store/useApp";
import { OPENS_INPUT, OPENS_VIEW } from "./dialogCommands";

const COMMANDS = [...buildAppActions(useApp.getState), ...buildHistoryActions(null, null)];


/** Toggle and Cycle rows are restated as check and radio rows by the menu engine
 *  work (plan step 2.2), which rewrites their labels; they are left alone here. */
const STATE_ROWS: ReadonlySet<string> = new Set([
  "recalc-mode", "panel-fit", "yTickFormat", "xTickFormat", "window-bg-cycle", "window-link-cycle",
]);

/** Words that keep their capital inside a sentence-case label: proper nouns,
 *  acronyms, axis letters and feature names. */
const PROPER = new Set([
  "Origin", "SQLite", "CSV", "HDF5", "SVG", "PDF", "PNG", "XRD", "XYZ", "RSM", "ROI", "AFM", "SIMS", "FFT",
  "PLS", "Bland-Altman", "Pareto", "Argand", "Nyquist", "Williamson-Hall", "Pawley", "Tauc", "Curie-Weiss",
  "Dark", "Light", "Quantized", "X", "Y", "Z", "A", "PSD", "MAD", "dY/dX", "d²Y/dX²", "dlog(Y)/dlog(X)", "Z-score",
]);

/** Parentheses the redesign plan's own menu tree (section 4) prints. */
const ALLOWED_PARENS = ["(.ogs)", "(.opj)", "(Tauc)", "(AFM)", "(FFT)"];

const stateRow = (id: string, label: string) => STATE_ROWS.has(id) || /^(Toggle|Cycle) /.test(label);
const bare = (label: string) => label.replace(/…$/, "");
const ruled = COMMANDS.filter((c) => !stateRow(c.id, c.label));

describe("command label rules", () => {
  it("is sentence case", () => {
    const bad = ruled.flatMap((c) => {
      const words = bare(c.label).split(/[\s/–]+/).filter(Boolean);
      const caps = words.slice(1).map((w) => w.replace(/[:,()]/g, "")).filter((w) => /^[A-Z]/.test(w) && !PROPER.has(w));
      // "Fit Y by X" reads as JMP writes it; the first word of any label is free.
      return caps.length ? [`${c.id}: "${c.label}" (${caps.join(", ")})`] : [];
    });
    expect(bad).toEqual([]);
  });

  it("carries no parenthetical explanation and no ticket id", () => {
    const bad = ruled.flatMap((c) => {
      const rest = ALLOWED_PARENS.reduce((label, p) => label.replace(p, ""), c.label);
      return /[()]|#\d|\b[A-Z]{1,3}-\d{2,}\b/.test(rest) && !/d²?Y\/dX|dlog/.test(rest) ? [`${c.id}: ${c.label}`] : [];
    });
    expect(bad).toEqual([]);
  });

  it("ends in … exactly when the command opens something to answer", () => {
    const bad = ruled.flatMap((c) =>
      c.label.endsWith("…") === OPENS_INPUT.has(c.id) ? [] : [`${c.id}: ${c.label}`],
    );
    expect(bad).toEqual([]);
    expect(COMMANDS.filter((c) => c.label.includes("...")).map((c) => c.id)).toEqual([]);
  });

  it("never gives two commands the same label, or labels that differ only in case or punctuation", () => {
    const seen = new Map<string, string>();
    const bad: string[] = [];
    for (const c of COMMANDS) {
      // "²" and "Z-score" style marks carry meaning; only separators are folded.
      const key = c.label.toLowerCase().replace(/[\s.,:;·…|\-–—]/g, "");
      const other = seen.get(key);
      if (other) bad.push(`${other} and ${c.id}: ${c.label}`);
      else seen.set(key, c.id);
    }
    expect(bad).toEqual([]);
  });

  it("names a real command in every dialog list entry", () => {
    const ids = new Set(COMMANDS.map((c) => c.id));
    expect([...OPENS_INPUT, ...OPENS_VIEW].filter((id) => !ids.has(id))).toEqual([]);
  });

  // These open a view with no "…", so only this list can say they are reopenable.
  it.each(["waterfall", "plot-polar-map", "plot-parallel", "plot-hexbin", "plot-kde2d", "plot-pareto", "plot-blandAltman"])(
    "%s is remembered by Reopen last dialog",
    (id) => expect(COMMANDS.find((c) => c.id === id)?.opensDialog).toBe(true),
  );

  it("marks every command that opens a dialog or view, whatever its label says", () => {
    const unmarked = COMMANDS.filter((c) => (c.label.endsWith("…") || OPENS_VIEW.has(c.id)) && !c.opensDialog);
    expect(unmarked.map((c) => c.id)).toEqual([]);
  });
});
