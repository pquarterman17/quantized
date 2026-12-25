import { describe, expect, it } from "vitest";

import { analyzeMerge } from "./appendWarnings";
import type { DataStruct } from "./types";

const sheet = (time: number[], g: number[], levels?: string[]): DataStruct => ({
  time,
  values: g.map((v) => [v]),
  labels: ["g"],
  units: [""],
  metadata: {},
  ...(levels ? { cat_levels: { 0: levels } } : {}),
});

describe("append warnings", () => {
  it("by name, says so when category names meet plain numbers", () => {
    const out = analyzeMerge([sheet([1], [0], ["ref"]), sheet([2], [5])], ["A", "B"], "name");
    expect(out.map((w) => w.text).join(" ")).toContain('Category names cannot be kept for "g"');
  });

  it("names an input that contributes no rows", () => {
    for (const match of ["position", "name"] as const) {
      const out = analyzeMerge([sheet([], []), sheet([2], [5])], ["A", "B"], match);
      expect(out.map((w) => w.code)).toContain("missing-rows");
    }
  });
});
