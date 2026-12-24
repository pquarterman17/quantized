import { afterEach, describe, expect, it, vi } from "vitest";

import { normalityFallback } from "./useDistributionByLevels";

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const values = (n: number) => Array.from({ length: n }, (_, i) => i % 7);
const urls = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map((c) => String(c[0]));

afterEach(() => vi.unstubAllGlobals());

describe("normalityFallback", () => {
  it("runs Anderson-Darling above the Shapiro-Wilk limit, never Shapiro", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(200, {
      A2: 1.25, critical_values: [0.5, 0.6, 0.787, 0.9, 1.0], significance_levels_pct: [15, 10, 5, 2.5, 1], reject_at_5pct: true,
    }));
    vi.stubGlobal("fetch", fetch);
    await expect(normalityFallback(values(5001))).resolves.toBe(
      "not normal · Anderson–Darling A²=1.25, 5% critical value 0.787 (Shapiro–Wilk stops at n = 5000)",
    );
    expect(urls(fetch)).toEqual(["/api/stats/anderson"]);
  });

  it("says so plainly when that test fails too", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(422, { detail: "no" })));
    await expect(normalityFallback(values(5001))).resolves.toBe(
      "n > 5000 is over the Shapiro–Wilk limit, and the Anderson–Darling test failed",
    );
  });

  it("asks nothing for a column Shapiro-Wilk covers", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(normalityFallback(values(2))).resolves.toBe("need ≥ 3 values");
    await expect(normalityFallback(values(100))).resolves.toBe("normality test unavailable");
    expect(urls(fetch)).toEqual([]);
  });
});
