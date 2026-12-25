// View ▸ "Window layout" (WORKSPACE_LAYOUT_PLAN P1): a checked
// toggle that switches layoutMode both ways and persists it in qz.prefs.
import { beforeEach, describe, expect, it } from "vitest";

import { MENU_TREE } from "../components/Shell/menuTree";
import { PREFS_KEY } from "../store/prefs";
import { useApp } from "../store/useApp";
import { buildLayoutModeCommands } from "./layoutModeCommands";

const toggle = () => buildLayoutModeCommands(useApp.getState).find((a) => a.id === "window-layout-preview")!;
const saved = () => JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}").layoutMode;

beforeEach(() => {
  localStorage.clear();
  useApp.setState({ layoutMode: "classic", windowLayout: null });
});

describe("Window layout toggle", () => {
  it("is off by default, sits in View, and turns windows mode on, persisted", async () => {
    const a = toggle();
    expect(a.group).toBe("View");
    expect((a.checked as () => boolean)()).toBe(false);
    a.run();
    await expect.poll(() => useApp.getState().layoutMode).toBe("windows");
    expect(saved()).toBe("windows");
    expect(useApp.getState().windowLayout).not.toBeNull();
    expect((toggle().checked as () => boolean)()).toBe(true);
  });

  it("turns it off again, keeping the layout for the next time", async () => {
    toggle().run();
    await expect.poll(() => useApp.getState().layoutMode).toBe("windows");
    const kept = useApp.getState().windowLayout;
    toggle().run();
    await expect.poll(() => useApp.getState().layoutMode).toBe("classic");
    expect(saved()).toBe("classic");
    expect(useApp.getState().windowLayout).toBe(kept);
  });

  it("'Switch to the classic layout' is available only while the layout is on", async () => {
    const classic = () => buildLayoutModeCommands(useApp.getState).find((a) => a.id === "window-layout-classic")!;
    expect((classic().disabled as () => boolean)()).toBe(true);
    toggle().run();
    await expect.poll(() => useApp.getState().layoutMode).toBe("windows");
    expect((classic().disabled as () => boolean)()).toBe(false);
    classic().run();
    await expect.poll(() => useApp.getState().layoutMode).toBe("classic");
  });

  it("View ▸ Layout ▸ Docked windows is a choice: picking the checked row keeps the layout", async () => {
    const pick = () => buildLayoutModeCommands(useApp.getState).find((a) => a.id === "window-layout-windows")!;
    expect((pick().disabled as () => boolean)()).toBe(false);
    pick().run();
    await expect.poll(() => useApp.getState().layoutMode).toBe("windows");
    expect([(pick().checked as () => boolean)(), (pick().disabled as () => boolean)()]).toEqual([true, true]);
    pick().run();
    expect(useApp.getState().layoutMode).toBe("windows");
    expect(MENU_TREE.View!.flatMap((e) => (typeof e === "object" && "flyout" in e && e.flyout === "Layout" ? e.items : [])))
      .toContainEqual({ id: "window-layout-windows", as: "Docked windows" });
  });
});
