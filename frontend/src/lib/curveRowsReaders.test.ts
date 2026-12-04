// Every reader of "the rows of a curve" calls the one resolver (lib/curveRows.ts) or says it reads none: a source file that calls
// the shared analysis resolver names `curveRows` in its call, so a new caller cannot silently read every row of a limited curve.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? (n === "node_modules" ? [] : walk(p)) : [p]; });

describe("callers of resolveAnalysisInputs", () => {
  it("each passes `curveRows` (the focused plot's rows, or null with the reason beside it)", () => {
    const callers = walk(SRC).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|testkit/.test(f) && f !== join(SRC, "lib", "analysisInputs.ts")).filter((f) => /resolveAnalysisInputs\(/.test(readFileSync(f, "utf8")));
    expect(callers.length).toBeGreaterThanOrEqual(10);
    const missing = callers.filter((f) => !/curveRows/.test(readFileSync(f, "utf8"))).map((f) => f.slice(SRC.length));
    expect(missing).toEqual([]);
  });
});
