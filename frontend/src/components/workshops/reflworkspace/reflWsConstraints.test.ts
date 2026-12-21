import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { evaluate, evaluateSystem, exprNames, exprProblem } from "./reflWsConstraints";

const here = dirname(fileURLToPath(import.meta.url));
// frontend/src/components/workshops/reflworkspace -> repo root is six levels up.
const FIXTURE = JSON.parse(readFileSync(join(here, "../../../../../tests/fixtures/refl_expr_cases.json"), "utf-8")) as {
  cases: { expr: string; vars: Record<string, number>; value?: number; error?: string }[];
  systems: { name: string; system: Record<string, string>; vars: Record<string, number>; values?: Record<string, number>; error?: string }[];
};

const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b), 1e-300);

describe("refl expression grammar (shared fixture)", () => {
  it("reads the fixture", () => {
    expect(FIXTURE.cases.length).toBeGreaterThan(30);
    expect(FIXTURE.systems.length).toBeGreaterThan(5);
  });

  for (const c of FIXTURE.cases) {
    it(`case ${JSON.stringify(c.expr)}`, () => {
      const r = evaluate(c.expr, c.vars);
      if (c.error) {
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.kind).toBe(c.error);
      } else {
        expect(r.ok).toBe(true);
        if (r.ok) expect(close(r.value, c.value as number)).toBe(true);
      }
    });
  }

  for (const s of FIXTURE.systems) {
    it(`system ${s.name}`, () => {
      const r = evaluateSystem(s.system, s.vars);
      if (s.error) {
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.kind).toBe(s.error);
      } else {
        expect(r.ok).toBe(true);
        if (r.ok) for (const [k, v] of Object.entries(s.values ?? {})) expect(close(r.values[k], v)).toBe(true);
      }
    });
  }

  it("lists names with positions and flags unknown functions", () => {
    const n = exprNames("a + min(b.c, 2)");
    expect(Array.isArray(n) && n.map((x) => x.name)).toEqual(["a", "b.c"]);
    expect(exprProblem("sin(1)")).toMatch(/not a function/);
    expect(exprProblem("1+")).not.toBeNull();
    expect(exprProblem("a*2")).toBeNull();
  });
});
