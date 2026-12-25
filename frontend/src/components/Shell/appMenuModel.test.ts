// The menu builder's rules (tidying, state, shortcuts); the menus' contents are
// pinned by menuTree.snapshot.test.ts.
import { describe, expect, it, vi } from "vitest";

import type { Action } from "../../store/commands";
import { buildAppActions } from "../../appCommands";
import { useApp } from "../../store/useApp";
import { buildAppMenuItems } from "./appMenuModel";
import { tidy } from "./menuTreeBuild";

const fmt = (s: string) => `key:${s}`;
const cmd = (id: string, group: string, label: string, extra: Partial<Action> = {}): Action => ({ id, group, label, run: vi.fn(), ...extra });

describe("buildAppMenuItems", () => {
  it("still shows a command the tree does not name yet", () => {
    const items = buildAppMenuItems("File", [cmd("brand-new", "File", "Brand new")], fmt);
    expect(items).toContainEqual(expect.objectContaining({ label: "Brand new" }));
  });

  it("leaves a palette-only command out of every menu", () => {
    const items = buildAppMenuItems("File", [cmd("deep-link", "File", "Deep link", { paletteOnly: true })], fmt);
    expect(JSON.stringify(items)).not.toContain("Deep link");
  });

  it("evaluates live checked and disabled state", () => {
    const items = buildAppMenuItems("File", [
      cmd("a", "File", "On", { checked: () => true }),
      cmd("b", "File", "Blocked", { disabled: () => true, disabledReason: "Open data first" }),
    ], fmt);
    expect(items).toContainEqual(expect.objectContaining({ label: "On", checked: true }));
    expect(items).toContainEqual(expect.objectContaining({ label: "Blocked", disabled: true, title: "Open data first" }));
  });

  it("formats shortcut hints without changing action behavior", () => {
    const action = cmd("z", "File", "Zed", { shortcut: "⌘K" });
    const item = buildAppMenuItems("File", [action], fmt).find((i) => "label" in i && i.label === "Zed")!;
    expect(item).toMatchObject({ shortcutLabel: "key:⌘K" });
    if ("run" in item) item.run();
    expect(action.run).toHaveBeenCalledOnce();
  });

  it("drops doubled, leading and trailing separators and headers with no rows", () => {
    const row = { label: "a", run: () => {} };
    const sep = { separator: true as const };
    expect(tidy([sep, { header: "empty" }, sep, { header: "h" }, row, sep, sep, row, { header: "tail" }, sep])).toEqual([{ header: "h" }, row, sep, row]);
  });

  it("Export animation opens the one window from File > Export", async () => {
    const file = buildAppMenuItems("File", buildAppActions(useApp.getState), fmt);
    const exportMenu = file.find((item) => "label" in item && item.label === "Export") as { submenu: { label?: string; run?: () => void }[] };
    exportMenu.submenu.find((i) => i.label === "Animation…")!.run!();
    const { useAnimationExport, closeAnimationExport } = await import("../../store/animationExportOpen");
    await vi.waitFor(() => expect(useAnimationExport.getState().seeds).not.toBeNull());
    closeAnimationExport();
  });
});
