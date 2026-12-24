// Menus show state (GUI_REDESIGN_PLAN 2.2): over every command the app lists,
// no menu row is a "Toggle…", a "Cycle…" or a "(now …)" label, and every state
// entry names a real command.

import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildAppActions } from "../../appCommands";
import { MENU_STATE_IDS } from "../../commands/menuState";
import { useProjectLockCommands } from "../../commands/projectLockCommands";
import { useRelinkCommands } from "../../commands/relinkCommands";
import type { Dataset } from "../../lib/types";
import { mergeCommands, useCommands } from "../../store/commands";
import { useApp } from "../../store/useApp";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { useWindowCommands } from "../windows/useWindowCommands";
import { layoutCommands } from "../workshops/windowlayout/useLayoutCommands";
import { buildAppMenuItems } from "./appMenuModel";

const MENUS = ["File", "Edit", "Data", "Plot", "Insert", "Analyze", "Tools", "View", "Window", "Help"];
const ds = { id: "d1", name: "a.csv", data: { time: [0, 1], values: [[1], [2]], labels: ["A"], units: [""], metadata: {} } } as unknown as Dataset;

function published() {
  renderHook(() => {
    useWindowCommands();
    useProjectLockCommands();
    useRelinkCommands();
  });
  return mergeCommands(buildAppActions(useApp.getState), [...useCommands.getState().menuCommands, ...layoutCommands()]);
}

const labels = (items: ContextMenuItem[]): string[] =>
  items.flatMap((i) => ("label" in i ? [i.label, ...("submenu" in i ? labels(i.submenu) : [])] : []));

describe("no menu label cycles or toggles", () => {
  beforeEach(() => useApp.setState({ datasets: [ds], activeId: "d1" }));

  it("over every menu", () => {
    const actions = published();
    const all = MENUS.flatMap((m) => labels(buildAppMenuItems(m, actions, (s) => s)));
    expect(all.length).toBeGreaterThan(150);
    expect(all.filter((l) => /^(Toggle|Cycle)\b|\(now /i.test(l))).toEqual([]);
  });

  it("every state entry names a real command", () => {
    const ids = new Set(published().map((a) => a.id));
    expect(MENU_STATE_IDS.filter((id) => !ids.has(id))).toEqual([]);
  });
});

describe("picking the radio row that is already checked", () => {
  beforeEach(() => useApp.setState({ datasets: [ds], activeId: "d1", history: [], future: [] } as never));

  it("records no undo step and keeps redo", () => {
    useApp.getState().recordHistory("an edit");
    useApp.getState().undo();
    const before = useApp.getState();
    expect(before.future.length).toBe(1);
    const actions = published();
    const checked = (items: ContextMenuItem[]): (() => void)[] =>
      items.flatMap((i) => ("submenu" in i ? checked(i.submenu) : "radio" in i && i.radio && i.checked && !i.disabled ? [i.run] : []));
    const rows = MENUS.flatMap((m) => checked(buildAppMenuItems(m, actions, (s) => s)));
    expect(rows.length).toBeGreaterThan(8);
    for (const run of rows) run();
    expect(useApp.getState().history).toBe(before.history);
    expect(useApp.getState().future).toBe(before.future);
  });
});

describe("a radio group ends before the rows after it", () => {
  beforeEach(() => useApp.setState({ datasets: [ds], activeId: "d1" }));

  it("over every menu and flyout", () => {
    const actions = published();
    const open: string[] = [];
    const walk = (items: ContextMenuItem[], where: string) =>
      items.forEach((it, i) => {
        if ("submenu" in it) walk(it.submenu, `${where} > ${it.label}`);
        const prev = items[i - 1];
        const radio = (x: ContextMenuItem) => "radio" in x && !!x.radio;
        if (prev && radio(prev) && !radio(it) && !("separator" in it) && !("header" in it)) open.push(where);
      });
    for (const m of MENUS) walk(buildAppMenuItems(m, actions, (s) => s), m);
    expect(open).toEqual([]);
  });
});

describe("tick format on a date axis", () => {
  beforeEach(() => useApp.setState({ datasets: [ds], activeId: "d1" }));
  afterEach(() => useApp.setState({ xFmt: { mode: "auto", digits: 2 } }));

  it("checks a row naming the mode the radios do not offer", () => {
    useApp.setState({ xFmt: { mode: "date", digits: 2 } });
    const flat = (items: ContextMenuItem[]): ContextMenuItem[] => items.flatMap((i) => ("submenu" in i ? [i, ...flat(i.submenu)] : [i]));
    const rows = flat(buildAppMenuItems("Plot", published(), (s) => s));
    const tick = rows.find((i) => "submenu" in i && i.label === "Tick format") as { submenu: ContextMenuItem[] };
    const x = tick.submenu.slice(0, tick.submenu.findIndex((i) => "header" in i && i.header === "Y axis"));
    expect(x.filter((i) => "checked" in i && i.checked)).toMatchObject([{ label: "Date (UTC)", disabled: true }]);
  });
});
