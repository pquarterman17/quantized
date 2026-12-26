import { describe, expect, it } from "vitest";

import * as CORE from "./glyphPaths";
import * as PANELS from "./glyphPathsPanels";

const entries = [...Object.entries(CORE), ...Object.entries(PANELS)] as [string, string][];

describe("chrome icon drawings", () => {
  it("has one name per drawing and one drawing per name", () => {
    expect(new Set(entries.map(([name]) => name)).size).toBe(entries.length);
    const owner = new Map<string, string>();
    const clashes: string[] = [];
    for (const [name, d] of entries) {
      if (owner.has(d)) clashes.push(`${owner.get(d)} and ${name}`);
      else owner.set(d, name);
    }
    expect(clashes).toEqual([]);
  });

  it("every drawing is a path that starts with a move", () => {
    for (const [name, d] of entries) expect(d, name).toMatch(/^M[-\d.a-zA-Z ]+$/);
  });
});
