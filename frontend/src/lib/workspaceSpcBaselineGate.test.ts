// A saved control chart with a baseline is a v11 field (workspaceValueGates.ts RESULT_SPC_BASELINE); "off" is not.
import { describe, expect, it } from "vitest";

import { checkResultRange, RESULT_SPC_BASELINE } from "./workspaceValueGates";

const result = (baseline: unknown) => ({ parameters: { params: { spc: { baseline } } } });
const found = (r: unknown): string[] => { const s = new Set<string>(); checkResultRange(r, s); return [...s]; };

describe("RESULT_SPC_BASELINE gate", () => {
  it("fires for baseline rows and for a frozen set", () => {
    expect(found(result({ mode: "rows", from: 1, to: 9, frozen: null }))).toEqual([RESULT_SPC_BASELINE]);
    expect(found(result({ mode: "frozen", from: 1, to: 9, frozen: { version: 1 } }))).toEqual([RESULT_SPC_BASELINE]);
  });
  it("stays quiet for off, for no baseline and for other results", () => {
    expect(found(result({ mode: "off", from: 1, to: 20, frozen: null }))).toEqual([]);
    expect(found({ parameters: { params: { spc: {} } } })).toEqual([]);
    expect(found({ parameters: {} })).toEqual([]);
  });
});
