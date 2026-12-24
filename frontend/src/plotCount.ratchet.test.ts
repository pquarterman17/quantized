// A test with a mock uPlot must not wait for an exact total of EVER-BUILT plots.
// An on-demand plot part that lands after the first build (Stage/
// useLazyPlotParts.ts) destroys every plot and builds them again, so the total
// depends on machine load: `waitFor(() => expect(created.length).toBe(2))`
// passes only when its first poll beats the rebuild, and then never returns to
// 2. `test/plotRecorder.ts` counts the live plots instead.
//
// No pins: there is nothing left to grandfather.
import { describe, expect, it } from "vitest";

const sources = import.meta.glob("./**/*.test.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** Names a mock pushes into that `waitFor` then counts exactly. */
function everBuiltWaits(source: string): string[] {
  const src = source.replace(/^\s*\/\/.*$/gm, ""); // a comment may quote the old shape
  if (!/vi\.mock\(\s*["']uplot["']/.test(src)) return [];
  const pushed = new Set([...src.matchAll(/\b(\w+)\.push\(\s*(?:this\b|\{\s*(?:opts|data)\b|opts\b)/g)].map((m) => m[1]!));
  // `const panels = () => created as uPlot[]` counts the same list
  for (const m of src.matchAll(/const (\w+) = \(\) => (\w+) as \w/g)) if (pushed.has(m[2]!)) pushed.add(m[1]!);
  const found: string[] = [];
  for (const m of src.matchAll(/waitFor\(\s*(?:async )?\(\) =>\s*\{?[^};]*?expect\((\w+)(?:\(\))?(?:\.length)?\)\.(?:toBe|toHaveLength)\([1-9]/g)) {
    if (pushed.has(m[1]!)) found.push(m[1]!);
  }
  return found;
}

/** A recorder's history compared with a fixed number: the same race. */
const fixedHistory = /expect\(\w+\.all(?:\.length)?\)\.(?:toBe|toHaveLength)\(\d/;

describe("plot-count ratchet", () => {
  it("no test waits for an exact number of ever-built plots", () => {
    const bad = Object.entries(sources)
      .filter(([path]) => !path.endsWith("plotCount.ratchet.test.ts"))
      .filter(([, src]) => everBuiltWaits(src).length > 0 || fixedHistory.test(src))
      .map(([path]) => path);
    expect(
      bad,
      "These tests count every plot ever built, so a rebuild (an on-demand plot part landing) breaks them on a slow machine. " +
        "Use livePlots() from src/test/plotRecorder.ts: count `live`; to check a rebuild, compare `all.length` with a count taken after the first render.",
    ).toEqual([]);
  });

  it("sees the shape it rejects", () => {
    const old = `const created: unknown[] = []; class M { constructor() { created.push(this); } }
      vi.mock("uplot", () => ({ default: M }));
      await waitFor(() => expect(created.length).toBe(2));`;
    expect(everBuiltWaits(old)).toEqual(["created"]);
    expect(everBuiltWaits(old.replace("toBe(2)", "toBeGreaterThanOrEqual(2)"))).toEqual([]);
  });
});
