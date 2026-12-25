// axe-core runner for the accessibility specs (specs/a11y-axe.spec.ts).
// The engine is evaluated over the DevTools protocol, so the app's CSP (no
// inline script) does not need to change for the audit.
import fs from "node:fs";
import { createRequire } from "node:module";

import type { Page } from "@playwright/test";

const source = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

export interface Violation {
  id: string;
  impact: string;
  help: string;
  nodes: { target: string; summary: string }[];
}

/** WCAG 2.0/2.1 A + AA, plus 2.2 target size. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function runAxe(page: Page, rules?: string[]): Promise<Violation[]> {
  // Entrance animations fade panels in; contrast read mid-fade is noise.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  if (!(await page.evaluate(() => "axe" in window))) await page.evaluate(source);
  return page.evaluate(
    async ({ tags, rules }) => {
      const axe = (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { id: string; impact: string; help: string; nodes: { target: string[]; failureSummary: string; html: string }[] }[] }> } }).axe;
      const res = await axe.run(document, { runOnly: rules ? { type: "rule", values: rules } : { type: "tag", values: tags }, resultTypes: ["violations"] });
      return res.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.map((n) => ({ target: n.target.join(" "), summary: `${n.failureSummary.replace(/\s+/g, " ")} :: ${n.html.slice(0, 160)}` })),
      }));
    },
    { tags: TAGS, rules: rules ?? null },
  );
}
