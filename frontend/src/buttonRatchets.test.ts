// Button-system ratchets (plan 2.3), in the style of architecture.test.ts:
// PINS ONLY MOVE DOWN. A new button goes through primitives/ (Button,
// IconButton, SplitButton, MenuButton, DialogFooter). When a change removes an
// offender, lower the pin to the new count in the same commit.
import { describe, expect, it } from "vitest";

const modules = import.meta.glob("./**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** Non-test source outside the primitives, comments removed. */
const sources = Object.entries(modules)
  .filter(([p]) => !/\.(test|testkit)\.tsx?$/.test(p) && !p.includes("/components/primitives/") && !p.startsWith("./test/"))
  .map(([p, src]): [string, string] => [p, src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1")]);

/** The text of each opening tag of the named elements (braces and quotes skipped, so `=>` does not end it). */
function openingTags(src: string, names: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(new RegExp(`<(?:${names})(?=[\\s/>])`, "g"))) {
    let depth = 0;
    let quote = "";
    let i = m.index + m[0].length;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) {
        if (c === quote) quote = "";
      } else if (c === '"' || c === "'" || c === "`") quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    out.push(src.slice(m.index, i + 1));
  }
  return out;
}

function count(of: (src: string, path: string) => number): { total: number; worst: string } {
  const per = sources.map(([p, s]) => [p, of(s, p)] as const).filter(([, n]) => n > 0);
  per.sort((a, b) => b[1] - a[1]);
  return {
    total: per.reduce((n, [, k]) => n + k, 0),
    worst: per.slice(0, 15).map(([p, n]) => `${n} ${p}`).join("\n"),
  };
}

const matches = (re: RegExp) => (src: string) => (src.match(re) ?? []).length;

/** Where a greyed button most needs to say why: everything in a dialog, and a tool window's actions (its footer). */
const DIALOG = /Dialog[^/]*\.tsx$/;
const TOOL = /\/components\/(overlays|workshops)\//;
const ACTION = /variant=[{"][^}"]*(primary|danger)|qz-(primary|danger)/;
const silentlyDisabled = (tag: string, dialog: boolean) =>
  /\sdisabled(?=[\s=/>])/.test(tag) && !/\s(disabledReason|loading)=/.test(tag) && (dialog || ACTION.test(tag));

const RATCHETS: [string, number, (src: string, path: string) => number][] = [
  ["raw <button> elements", 251, (src, p) => (p.endsWith(".tsx") ? openingTags(src, "button").length : 0)],
  ["hand-typed qz-btn / qz-icon-btn class strings", 14, matches(/\bqz-(?:icon-)?btn(?![-\w])/g)],
  [
    "primary chosen by a condition (a selected state is `pressed`, not primary)",
    // 5, not 4: Phase identification was written before this ratchet reached it. Its
    // "Identify phases" hands the one primary to "Accept" once there is something to
    // accept: which action is next, not a selected state.
    5,
    matches(/variant=\{[^}]*\?[^}]*["']primary["'][^}]*\}|\?\s*["'`][^"'`]*\bqz-primary\b|&&\s*["'`]qz-primary/g),
  ],
  [
    "disabled buttons without a reason in dialogs and tool footers",
    53,
    (src, p) =>
      DIALOG.test(p) || TOOL.test(p)
        ? openingTags(src, "button|Button|IconButton").filter((t) => silentlyDisabled(t, DIALOG.test(p))).length
        : 0,
  ],
];

describe("button ratchets", () => {
  it.each(RATCHETS)("%s: at most %i", (_name, pin, of) => {
    const { total, worst } = count(of);
    expect(total, `over the pin. Worst files:\n${worst}`).toBeLessThanOrEqual(pin);
    expect(total, "under the pin: lower it in this commit").toBeGreaterThanOrEqual(pin);
  });
});
