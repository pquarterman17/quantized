// A renamed command is still found by the name the old menus used, and what the
// app remembers about a command (menu and palette recents) is keyed by its id.
import { beforeAll, describe, expect, it } from "vitest";

import { MENU_BASELINE } from "../../lib/menuBaseline";
import { rankActions } from "../../lib/paletteRank";
import { REPLACED_BY } from "../../lib/whatMoved";
import { loadUsage, recordUse } from "../../lib/paletteUsage";
import { loadMenuRecents, recordMenuUse } from "../../lib/menuRecents";
import type { Action } from "../../store/commands";
import { registry } from "./menuTestKit.testkit";

describe("old command names", () => {
  let actions: Action[];
  beforeAll(() => {
    actions = registry();
  });

  it("each finds its command in the palette", () => {
    const lost = MENU_BASELINE.flatMap(([id, , label]) => {
      const a = actions.find((x) => x.id === id);
      if (!a || a.label.replace(/…$/, "") === label) return [];
      const found = rankActions(actions, label, {}).slice(0, 8).map((r) => r.a.id);
      // A retired name is answered by the command that replaced it.
      return found.includes(a.retired ? REPLACED_BY[id][0] : id) ? [] : [`${id}: "${label}" -> ${found.join(", ")}`];
    });
    expect(lost).toEqual([]);
  });

  it("recents are stored by id, so a rename keeps them", () => {
    localStorage.clear();
    recordUse("save-workspace-quick");
    recordMenuUse("File", "save-workspace-quick");
    expect(Object.keys(loadUsage())).toEqual(["save-workspace-quick"]);
    expect(loadMenuRecents().File).toEqual(["save-workspace-quick"]);
  });
});
