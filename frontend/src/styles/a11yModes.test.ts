import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f: string) => readFileSync(join(here, f), "utf8");
const cssFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? cssFiles(join(dir, e.name)) : e.name.endsWith(".css") ? [join(dir, e.name)] : []));

describe("accessibility style layer", () => {
  const css = read("a11yModes.css");
  it("is imported after the component and shell styles, so it wins", () => {
    const index = read("index.css");
    expect(index.indexOf("a11yModes.css")).toBeGreaterThan(index.indexOf("platform.css"));
  });
  it("gives fields an outline on keyboard focus, not only a border colour", () => {
    expect(css).toMatch(/\.qz-input:focus-visible,\s*\.qz-select:focus-visible[^{]*\{\s*outline: 2px solid var\(--accent\)/);
  });
  // A lazy chunk's CSS is appended after this layer and wins a specificity tie
  // (the computed outline is checked in e2e/specs/a11y-axe-targets.spec.ts).
  it("no component stylesheet removes a field's outline", () => {
    const off = cssFiles(join(here, "../components")).flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/([^{}]*)\{[^{}]*outline:\s*(?:none|0)\b[^{}]*\}/g)]
        .filter((m) => /\.qz-(input|select)\b/.test(m[1]!))
        .map((m) => `${f}: ${m[1]!.trim()}`),
    );
    expect(off).toEqual([]);
  });
  it("answers forced-colors and more-contrast", () => {
    expect(css).toContain("@media (forced-colors: active)");
    expect(css).toContain("@media (prefers-contrast: more)");
  });
});
