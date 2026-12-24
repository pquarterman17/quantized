import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// jsdom has no layout, so this pins the rules that give the Library's small
// controls a 24px click target (UX-021); the sizes were measured in Chromium.
const css = readFileSync("src/styles/shell.css", "utf8");

describe("Library hit targets (UX-021)", () => {
  it.each([".qzk-drag-handle", ".qzk-menu-btn", ".qzk-lib-view-option", '.qzk-group-caret[role="button"]', ".qzk-details-caret", ".qzk-tag-add"])(
    "%s carries a 24px-tall ::after target",
    (selector) => {
      const rule = css.match(/([^{}]*)\{\s*content: ""; position: absolute;[^}]*height: 24px;[^}]*\}/);
      expect(rule?.[1]).toContain(`${selector}::after`);
    },
  );

  it("does not clip the view switch's targets", () => {
    expect(css.match(/^\.qzk-lib-view-switch \{ display: grid;[^}]*\}/m)?.[0]).not.toContain("overflow");
  });
});
