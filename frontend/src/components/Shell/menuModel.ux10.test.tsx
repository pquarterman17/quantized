// UX audit 10 lane B: the menu model's structure, labels, enablement and
// shortcut hints, asserted over the REAL registry (curated list plus the
// hook-published Window / History / Relink / Project-lock commands).

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { LEGACY_LABELS } from "../../commands/legacyLabels";
import { AVAILABILITY_RULE_IDS } from "../../commands/menuAvailability";
import { rankActions } from "../../lib/paletteRank";
import { SHORTCUT_GROUPS } from "../../lib/shortcuts";
import { useCommands, type Action } from "../../store/commands";
import { useApp } from "../../store/useApp";
import { BROWSER_RESERVED } from "./appMenuPlacement";
import { menuPath } from "./menuPaths";
import { findRow as find, fmt, menuOf as menu, MENUS, registry, rows, walk } from "./menuTestKit.testkit";

// Proper nouns, product names and acronyms that keep their capitals mid-label.
const EXCEPTIONS = new Set([
  "Origin", "Excel", "SQLite", "DiraCulator", "Analysis", "Center", "Curie–Weiss", "Williamson-Hall", "Pawley", "Tauc",
  "Quantized", "Z-score", "Curie-Weiss", "Data", "PDF", "SANS", "SIMS", "AFM", "XRD", "Dunnett", "Fit", "Y", "X", "Z", "Builder", "Group",
]);
function badWords(label: string): string[] {
  const words = label.replace(/[()…·→/,:;“”"—]/g, " ").split(/\s+/).filter(Boolean).slice(1);
  return words.filter((w) => /^[A-Z]/.test(w) && w !== w.toUpperCase() && !EXCEPTIONS.has(w) && !/\d/.test(w));
}

describe("UX10-B menu model", () => {
  let all: Action[];
  beforeEach(() => {
    useApp.setState({ datasets: [], activeId: null, selectedIds: [] });
    all = registry();
  });
  afterEach(() => useCommands.getState().setMenuCommands("windows", []));

  it("menu labels are sentence case (proper nouns and acronyms excepted)", () => {
    const offenders: string[] = [];
    for (const g of MENUS) for (const r of walk(menu(g, all))) if (badWords(r.label).length) offenders.push(`${g}: ${r.label}`);
    expect(offenders).toEqual([]);
  });

  it("uses American spelling in menu labels", () => {
    const labels = MENUS.flatMap((g) => walk(menu(g, all)).map((r) => r.label));
    expect(labels.filter((l) => /colour/i.test(l))).toEqual([]);
  });

  it("File: Preferences is a top-level item with its shortcut, Save and Save as are separate", () => {
    expect(rows(menu("File", all)).find((r) => r.label === "Preferences…")?.shortcutLabel).toBe("Ctrl+,");
    expect(find(all, "Save")?.shortcutLabel).toBe("Ctrl+S");
    expect(find(all, "Save as…")?.shortcutLabel).toBe("Ctrl+Shift+S");
    const top = rows(menu("File", all)).map((r) => r.label);
    expect(top.indexOf("Open project…")).toBeLessThan(top.indexOf("Save"));
  });

  it("Edit lists Undo and Redo first", () => {
    expect(rows(menu("Edit", all)).slice(0, 2).map((r) => r.label)).toEqual(["Undo", "Redo"]);
  });

  it("figure export is listed once (File > Export), not again under Plot", () => {
    const plot = walk(menu("Plot", all)).map((r) => r.label);
    for (const l of ["Export figure…", "Page setup…"]) {
      expect(plot).not.toContain(l);
      expect(walk(menu("File", all)).map((r) => r.label)).toContain(l);
    }
  });

  it("Window lists the open windows with the focused one checked", () => {
    const open = rows(menu("Window", all)).filter((r) => r.checked !== undefined);
    expect(open.length).toBeGreaterThan(0);
    expect(open.filter((r) => r.checked)).toHaveLength(1);
  });

  it("with nothing loaded, commands with nothing to act on are disabled with a reason", () => {
    const expectOff = (label: string) => {
      const r = find(all, label);
      expect(r, label).toBeDefined();
      expect(r!.disabled, `${label} disabled`).toBe(true);
      expect(r!.title, `${label} reason`).toBeTruthy();
    };
    expectOff("Duplicate dataset");
    expectOff("Re-import from source");
    expectOff("Grid lines");
    expectOff("Legend");
    expectOff("Close window");
    expectOff("Duplicate window");
    expectOff("New graph window");
    expectOff("Undo");
    expectOff("Redo");
    expectOff("Save figure");
    expectOff("Delete all…");
    expectOff("Arrow");
    expectOff("Table…");
    expectOff("Merge selected datasets…");
    // UX11 N3: these were enabled with nothing to act on (Exchange X-Y left a ghost window).
    expectOff("Exchange X and Y axes");
    expectOff("Magnifier inset");
    expectOff("Recalculate now");
  });

  it("UX11 N6: the palette category follows where a command is listed", () => {
    const home = (id: string) => menuPath(id, all.find((x) => x.id === id)!.group).split(" ▸ ")[0];
    expect(home("trash")).toBe("File");
    expect(home("page-setup")).toBe("File");
    expect(home("export-figure")).toBe("File");
    expect(home("autoscale")).toBe("Plot");
  });

  it("UX11 N5: a disabled reason and the browser-reserved note are joined with a full stop", () => {
    const r = find(all, "New graph window");
    expect(r?.title).toBe("Import or select a dataset first. Ctrl+Shift+N works in the desktop app only: browsers reserve it.");
  });

  it("UX11 N7: Theme: Dark / Light are explicit, palette-only commands that set the theme", () => {
    for (const [id, mode] of [["theme-dark", "dark"], ["theme-light", "light"]] as const) {
      const a = all.find((x) => x.id === id)!;
      useApp.getState().setTheme(mode === "dark" ? "light" : "dark");
      void a.run();
      expect(useApp.getState().theme).toBe(mode);
      void a.run(); // idempotent: never a flip
      expect(useApp.getState().theme).toBe(mode);
    }
  });

  it("UX11 N5: a disabled reason and the browser-reserved note are joined with a full stop", () => {
    const r = find(all, "New graph window");
    expect(r?.title).toBe("Import or select a dataset first. Ctrl+Shift+N works in the desktop app only: browsers reserve it.");
  });

  it("every availability rule names a real command", () => {
    const ids = new Set(all.map((a) => a.id));
    expect(AVAILABILITY_RULE_IDS.filter((id) => !ids.has(id))).toEqual([]);
  });

  it("every shortcut-sheet entry that has a command shows its one chord on that command's row", () => {
    // A row may carry a shorter name than the command (a flyout supplies the rest), so look by chord then.
    const hint = (id: string): string => find(all, all.find((x) => x.id === id)!.label)?.shortcutLabel
      ?? MENUS.flatMap((g) => walk(menu(g, all))).find((r) => r.shortcutLabel === fmt(all.find((x) => x.id === id)!.shortcut!))?.shortcutLabel ?? "";
    const sheet = new Map<string, string>(); // chord (windows form) -> command id
    const pairs: [string, string][] = [
      ["⌘ O", "open-workspace"], ["⌘ I", "import"], ["⌘ E", "export-figure"], ["⌘ ⇧ E", "export-worksheet"], ["⌘ D", "duplicate"], ["⌘ ⇧ F", "find-in-project"], ["⌘ A", "select-all-datasets"], ["⌘ ⇧ C", "copy-as"], ["⌘ S", "save-workspace-quick"], ["⌘ ⇧ S", "save-workspace"], ["⌘ N", "new-project"],
      ["⌘ J", "copy-figure"], ["F2", "rename-dataset"], ["⌘ ⇧ L", "theme"], ["⌘ Z", "history-undo"], ["⌘ ⇧ Z", "history-redo"], ["⌘ Y", "history-redo"], ["⌘ ,", "preferences"], ["⌘ [", "left"], ["⌘ B", "left"],
      ["⌘ ]", "right"], ["⌘ ⌥ B", "right"], ["⌘ R", "autoscale"], ["A", "autoscale"], ["⌥ ←", "view-back"], ["⌥ →", "view-forward"],
      ["F", "curvefit"], ["Y", "hysteresis"], ["P", "peaks"], ["⌘ ⇧ N", "window-new"], ["⌘ ⇧ D", "window-duplicate"],
      ["⌘ ⇧ W", "window-close"], ["⌃ Tab", "window-focus-next"], ["⌃ ⇧ Tab", "window-focus-prev"],
    ];
    for (const [k, id] of pairs) sheet.set(k, id);
    const sheetKeys = new Set(SHORTCUT_GROUPS.flatMap((g) => g.items.map((i) => i.keys)));
    const SECOND = new Set(["⌘ Y", "⌘ [", "⌘ ]", "⌘ R"]);
    const missing: string[] = [];
    for (const [k, id] of sheet) {
      if (!sheetKeys.has(k)) missing.push(`sheet lacks ${k}`);
      const want = fmt(k.replace(/\s+/g, ""));
      // A second chord lives in the sheet only; a chord a browser keeps is not shown in a tab.
      const expected = SECOND.has(k) ? undefined : BROWSER_RESERVED.has(id) ? "" : want;
      const got = id === "theme" ? walk(menu("View", all)).find((r) => r.shortcutLabel === want)?.shortcutLabel ?? "" : hint(id);
      if (expected !== undefined && got !== expected) missing.push(`${id} hint "${got}" is not ${expected}`);
    }
    expect(missing).toEqual([]);
  });

  it("browser-reserved window chords carry a desktop-only note", () => {
    const close = find(all, "Close window");
    expect(close?.shortcutLabel).toBeUndefined();
    expect(close?.title).toContain("desktop app only");
  });

  it("every relabelled command is still found in the palette under its old name", () => {
    const misses: string[] = [];
    for (const [id, old] of Object.entries(LEGACY_LABELS)) {
      const query = old.split(" ").slice(0, 3).join(" ");
      const ids = rankActions(all, query).slice(0, 5).map((r) => r.a.id);
      if (!ids.includes(id)) misses.push(`${query} -> ${id} (got ${ids.join(",")})`);
    }
    expect(misses).toEqual([]);
  });

  it("hook-published renames keep their old label as a palette synonym", () => {
    for (const [old, id] of [["Pin Window", "window-pin"], ["Focus Next Window", "window-focus-next"], ["Take Over Editing", "take-over-editing"], ["Open as Copy", "open-as-copy"], ["Save Editable Figure", "figure-save"], ["Duplicate Window", "window-duplicate"]] as const) {
      expect(rankActions(all, old).slice(0, 3).map((r) => r.a.id), old).toContain(id);
    }
  });
});
