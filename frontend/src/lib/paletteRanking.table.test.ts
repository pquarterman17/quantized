// The palette's ranking, written down: query -> the command that must be first.
// Rows are command IDS (labels and menu places change; ids do not), ranked
// against the real registry. The rules are at the top of lib/paletteRank.ts.
import { describe, expect, it } from "vitest";

import { buildAppActions } from "../appCommands";
import { mergeSearchable } from "../commands/hookCommandDocs";
import { useApp } from "../store/useApp";
import { rankActions } from "./paletteRank";

const REAL = mergeSearchable(buildAppActions(useApp.getState), []);

const TABLE: [rule: string, query: string, first: string][] = [
  ["alias: an app word", "settings", "preferences"],
  ["alias: an app word", "options", "preferences"],
  ["a label word beats the synonym for a destructive command", "remove", "remove-duplicate-rows"],
  ["a longer label still wins its own words", "remove all", "remove-all"],
  ["alias: a phrase", "save as png", "export-figure"],
  ["alias: a phrase", "save as pdf", "export-figure"],
  ["alias: a phrase", "reset zoom", "autoscale"],
  ["alias: technique nickname", "vsm", "hysteresis"],
  ["alias: technique nickname", "xrr", "reflectivity"],
  ["alias: technique nickname", "saxs", "sans"],
  ["alias: technique nickname", "scherrer", "reductions-wh"],
  ["alias: technique nickname", "afm", "force-curve"],
  ["exact label", "delete", "edit-delete"],
  ["exact label", "arrow", "insert-arrow"],
  ["label prefix, half-typed word", "prefer", "preferences"],
  ["label prefix, several words", "curve f", "curvefit"],
  ["the canonical command for a word", "fit", "curvefit"],
  ["acronym: initials of the label", "cf", "curvefit"],
  ["acronym: initials of the label", "gb", "graph-builder"],
  ["word start inside a label", "builder", "graph-builder"],
  ["keyword (old label)", "toggle theme", "theme"],
  ["description is the weakest word field", "frequency using fourier", "reductions-fft"],
  ["fuzzy: a dropped letter", "hysteresis anlysis", ""],
  ["fuzzy: a one-word typo-tolerant subsequence", "hsteresis", "hysteresis"],
];

describe("palette ranking table", () => {
  it.each(TABLE)("%s: %s", (_rule, query, first) => {
    const ids = rankActions(REAL, query).map((r) => r.a.id);
    if (first) expect(ids[0]).toBe(first);
    // Several words never fuzzy-match: better nothing than the wrong command.
    else expect(ids).toEqual([]);
  });

  it('"remove" lists Delete and Delete all below every command named Remove, recent or not', () => {
    const ranked = rankActions(REAL, "remove", { "edit-delete": { n: 50, t: 1 } }, 1);
    const at = ["edit-delete", "remove-all"].map((id) => ranked.findIndex((r) => r.a.id === id));
    const named = ranked.map((r, i) => (/\bremove\b/i.test(r.a.label) ? i : -1)).filter((i) => i >= 0);
    expect(named.length).toBeGreaterThan(0);
    expect(Math.min(...at)).toBeGreaterThan(Math.max(...named));
  });

  it("a recent command wins between equal matches, but not over a better one", () => {
    const now = 1_000_000_000;
    const used = { "export-svg": { n: 50, t: now } };
    const first = (q: string) => rankActions(REAL, q, used, now)[0]?.a.id;
    expect(rankActions(REAL, "export", {}, now)[0].a.id).not.toBe("export-svg");
    expect(first("export pdf")).toBe("export-figure");
  });

  it("equal scores keep one order from keystroke to keystroke", () => {
    const run = () => rankActions(REAL, "export", {}, 1).map((r) => r.a.id);
    expect(run()).toEqual(run());
  });
});
