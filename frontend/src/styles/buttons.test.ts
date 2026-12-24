// Plan step 1.4 (button bugs): a button may only carry classes some stylesheet
// defines, the destructive button is styled at rest, and buttons share one
// keyboard focus ring.
import { describe, expect, it } from "vitest";

import { declares, flatRules, readAllStyleSheets } from "./cssRules.testkit";

const sources = Object.entries(
  import.meta.glob("../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>,
).filter(([p]) => !/\.test\.tsx?$/.test(p));

const sheets = readAllStyleSheets();
const rules = Object.values(sheets).flatMap(flatRules);
const defined = new Set(rules.flatMap((r) => r.selector.match(/\.qz[a-z]?-[A-Za-z0-9_-]+/g) ?? []).map((c) => c.slice(1)));

describe("button classes", () => {
  it("every qz- class written on a button is defined by a stylesheet", () => {
    const dead: string[] = [];
    for (const [path, src] of sources) {
      // Every string literal that names a button class, wherever it is composed.
      for (const lit of src.match(/(["'`])(?:(?!\1)[^\n])*?\bqz-(?:btn|icon-btn)\b(?:(?!\1)[^\n])*?\1/g) ?? []) {
        for (const c of lit.match(/(?<![\w-])qzk?-[a-z0-9_-]*[a-z0-9](?![\w-])/g) ?? []) {
          if (!defined.has(c)) dead.push(`${path}: ${c}`);
        }
      }
    }
    expect(dead).toEqual([]);
  });

  it("styles the destructive button at rest, filled only on hover or press", () => {
    const body = (sel: RegExp) => rules.filter((r) => sel.test(r.selector.trim())).map((r) => r.body).join(";");
    const rest = body(/^\.qz-btn\.qz-danger$/);
    expect(declares(rest, "color", "var\\(--danger\\)")).toBe(true);
    expect(declares(rest, "border-color", "var\\(--danger\\)")).toBe(true);
    expect(rest).not.toMatch(/background/);
    expect(declares(body(/\.qz-btn\.qz-danger:hover/), "background", "var\\(--danger\\)")).toBe(true);
  });

  // A `variant="bare"` button has no qz-btn class: the class that draws it must grey `aria-disabled` itself, or a
  // button that gives a reason looks available.
  it("greys a blocked bare button through the class that draws it", () => {
    const missing: string[] = [];
    let seen = 0;
    for (const [path, src] of sources) {
      for (const tag of src.match(/<Button\s+variant="bare"[\s\S]*?<\/Button>/g) ?? []) {
        if (!/disabledReason=|loading=/.test(tag)) continue;
        seen++;
        const cls = tag.match(/className=\{?["'`](qzk-[\w-]+)/)?.[1] ?? "";
        const greyed = rules.some((r) => r.selector.includes(`.${cls}`) && r.selector.includes("aria-disabled") && declares(r.body, "opacity", "0\\.4"));
        if (!cls || !greyed) missing.push(`${path}: ${cls}`);
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it("draws one focus ring: no button rule declares an outline of its own", () => {
    const own = rules.filter(
      (r) =>
        /(btn|button|tab|toggle|menu|dock|help|ds\b|folder-head|option)[^,{]*:focus-visible/.test(r.selector) &&
        /outline\s*:/.test(r.body) &&
        !r.selector.includes(":where("),
    );
    expect(own.map((r) => r.selector)).toEqual([]);
    expect(rules.some((r) => r.selector.includes(":where(button") && r.body.includes("var(--focus-ring)"))).toBe(true);
  });
});
