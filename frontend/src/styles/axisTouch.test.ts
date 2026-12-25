import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

const read = (path: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), path), "utf8");

// `touch-action: none` on a strip that only hears mouse events is a dead zone: a finger neither pans the axis nor scrolls.
it("axis strips keep the browser's touch handling while their gestures are mouse-only", () => {
  const rules = read("shell.css").match(/[^{}]*\.u-axis\[data-qz-axis\][^{]*\{[^}]*\}/g) ?? [];
  expect(rules.length).toBeGreaterThan(0);
  expect(rules.join("")).not.toContain("touch-action");
});
