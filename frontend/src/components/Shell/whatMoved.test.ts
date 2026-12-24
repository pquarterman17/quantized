import { describe, expect, it } from "vitest";
import { movedHelpItems, WHAT_MOVED } from "../../lib/whatMoved";
import { menuPath } from "./menuPaths";
import { registry } from "./menuTestKit.testkit";

describe("What moved", () => {
  it("names a registered command in every row, once", () => {
    const ids = new Set(registry().map((a) => a.id));
    expect(WHAT_MOVED.filter(([, id]) => !ids.has(id))).toEqual([]);
    expect(new Set(WHAT_MOVED.map(([was]) => was)).size).toBe(WHAT_MOVED.length);
  });

  it("says where each one is now", () => {
    const items = movedHelpItems(registry(), menuPath);
    expect(items).toHaveLength(WHAT_MOVED.length);
    const at = (was: string) => items.find((i) => i.title === `What moved: ${was}`)?.detail;
    expect(at("Tools ▸ Calculators")).toBe("Now: Analyze ▸ Utilities ▸ Calculators…");
    expect(at("Insert ▸ Distance")).toBe("Now: command search (Ctrl+K): Distance annotation");
  });
});
