// The menu engine (GUI_REDESIGN_PLAN 2.1): delayed and aimed hover opening,
// Escape one level at a time, Tab, the check / radio gutter, and a disabled
// row that says why.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildAppActions } from "../../appCommands";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import { buildAppMenuItems } from "../Shell/appMenuModel";
import ContextMenu, { type ContextMenuItem } from "./ContextMenu";
import { AIM_GRACE_MS, OPEN_DELAY_MS } from "./useSubmenuHover";

const items: ContextMenuItem[] = [
  { label: "One", submenu: [{ label: "In one", run: vi.fn() }] },
  { label: "Two", submenu: [{ label: "In two", run: vi.fn() }] },
  { label: "Leaf", run: vi.fn() },
];
const wrap = (name: string) => screen.getByRole("menuitem", { name }).closest(".qzk-ctx-subwrap")!;
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const enter = (el: Element, x: number, y: number) => fireEvent.mouseEnter(el, { clientX: x, clientY: y });
const move = (x: number, y: number) => fireEvent.mouseMove(screen.getByRole("menu", { name: "Context menu" }), { clientX: x, clientY: y });
const has = (name: string) => screen.queryByRole("menuitem", { name }) !== null;

/** jsdom lays nothing out: give every flyout the box right of the root. */
function boxFlyouts(): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const fly = this.classList.contains("qzk-ctx") && !this.classList.contains("qzk-ctx-root");
    const [left, width, height] = fly ? [200, 200, 300] : [0, 0, 0];
    return { x: left, y: 0, left, top: 0, width, height, right: left + width, bottom: height, toJSON: () => ({}) } as DOMRect;
  });
}

describe("hover intent", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    boxFlyouts();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const openOne = () => {
    render(<ContextMenu x={0} y={0} onClose={vi.fn()} items={items} />);
    enter(wrap("One"), 100, 10);
    move(100, 10);
    wait(OPEN_DELAY_MS);
    expect(has("In one")).toBe(true);
  };

  it("does not open a flyout before the delay, so a sweep flashes nothing", () => {
    render(<ContextMenu x={0} y={0} onClose={vi.fn()} items={items} />);
    enter(wrap("One"), 100, 10);
    wait(OPEN_DELAY_MS - 1);
    expect(has("In one")).toBe(false);
    enter(wrap("Two"), 100, 34);
    wait(OPEN_DELAY_MS - 1);
    expect(has("In one") || has("In two")).toBe(false);
    wait(1);
    expect(has("In two")).toBe(true);
  });

  it("keeps the open flyout while the pointer heads for it across a sibling row", () => {
    openOne();
    enter(wrap("Two"), 130, 34);
    move(130, 34);
    wait(AIM_GRACE_MS - 1);
    expect(has("In one")).toBe(true);
    move(160, 60); // still on the way: the grace restarts
    wait(AIM_GRACE_MS - 1);
    expect(has("In one")).toBe(true);
    wait(1); // parked on Two: it wins
    expect(has("In one")).toBe(false);
    expect(has("In two")).toBe(true);
  });

  it("switches after the short delay when the pointer is not heading there", () => {
    openOne();
    enter(wrap("Two"), 100, 34);
    wait(OPEN_DELAY_MS);
    expect(has("In two")).toBe(true);
  });

  it("closes on a plain row, and not when the pointer only leaves the menu", () => {
    openOne();
    fireEvent.mouseLeave(wrap("One"));
    wait(1000);
    expect(has("In one")).toBe(true);
    enter(screen.getByRole("menuitem", { name: "Leaf" }), 100, 58);
    wait(OPEN_DELAY_MS);
    expect(has("In one")).toBe(false);
  });

  it("a pointer that leaves the menu on the way keeps the flyout", () => {
    openOne();
    enter(wrap("Two"), 130, 34);
    fireEvent.mouseLeave(screen.getByRole("menu", { name: "Context menu" }));
    wait(1000);
    expect(has("In one")).toBe(true);
  });

  it("reaching the flyout cancels a pending switch", () => {
    openOne();
    enter(wrap("Two"), 130, 34);
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: "In one" }).closest(".qzk-ctx")!);
    wait(1000);
    expect(has("In one")).toBe(true);
  });

  it("keyboard opening has no delay", () => {
    render(<ContextMenu x={0} y={0} onClose={vi.fn()} items={items} />);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "In one" }));
  });
});

describe("keys", () => {
  it("Escape closes one level and returns to the parent row, then closes the menu", () => {
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} onClose={onClose} items={items} />);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(has("In one")).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "One" }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("Tab closes the menu and hands focus back to the opener", () => {
    const onClose = vi.fn();
    const opener = document.body.appendChild(document.createElement("button"));
    render(<ContextMenu x={0} y={0} onClose={onClose} items={items} returnFocus={opener} />);
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(onClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("ArrowRight on a flyout's plain row moves on to the next menu", () => {
    const onNavigateRoot = vi.fn();
    render(<ContextMenu x={0} y={0} onClose={vi.fn()} items={items} onNavigateRoot={onNavigateRoot} />);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" }); // into the flyout
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(onNavigateRoot).toHaveBeenCalledWith(1);
  });
});

describe("state and disabled rows", () => {
  const rows: ContextMenuItem[] = [
    { label: "Grid lines", checked: true, run: vi.fn() },
    { label: "Log", checked: false, radio: true, run: vi.fn() },
    { label: "Plain", run: vi.fn() },
  ];

  it("draws check and radio rows with their roles, in one aligned gutter", () => {
    render(<ContextMenu x={0} y={0} onClose={vi.fn()} items={rows} />);
    expect(screen.getByRole("menuitemcheckbox", { name: "Grid lines" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "Log" })).toHaveAttribute("aria-checked", "false");
    expect(document.querySelectorAll(".qzk-ctx-gutter")).toHaveLength(3);
  });

  it("describes a disabled row by its reason and toasts it on activation, without running", () => {
    useToasts.setState({ toasts: [] });
    const run = vi.fn();
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} onClose={onClose} items={[{ label: "Fit", disabled: true, title: "Needs data", run }]} />);
    const row = screen.getByRole("menuitem", { name: "Fit" });
    expect(row).toHaveAccessibleDescription("Needs data");
    expect(row.querySelector(".qzk-ctx-reason")).toHaveTextContent("Needs data");
    fireEvent.click(row);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(["Needs data"]);
    expect(run).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says a reason shared by many rows once, at the top, and still describes each", () => {
    const off = (label: string): ContextMenuItem => ({ label, disabled: true, title: "Needs data", run: vi.fn() });
    render(<ContextMenu x={0} y={0} onClose={vi.fn()} items={[off("A"), off("B"), off("C")]} />);
    expect(document.querySelectorAll(".qzk-ctx-banner")).toHaveLength(1);
    expect(document.querySelector(".qzk-ctx-reason")).toBeNull();
    expect(screen.getByRole("menuitem", { name: "B" })).toHaveAccessibleDescription("Needs data");
  });
});

describe("row keys", () => {
  it("a row arriving above keeps the open flyout and the focused row mounted", () => {
    const { rerender } = render(<ContextMenu x={0} y={0} onClose={vi.fn()} items={items} />);
    fireEvent.click(screen.getByRole("menuitem", { name: "Two" }));
    const inside = screen.getByRole("menuitem", { name: "In two" });
    expect(document.activeElement).toBe(inside);
    rerender(<ContextMenu x={0} y={0} onClose={vi.fn()} items={[{ label: "Late", run: vi.fn() }, ...items]} />);
    expect(screen.getByRole("menuitem", { name: "In two" })).toBe(inside);
    expect(document.activeElement).toBe(inside);
  });

  it("the real Plot > Axes list, with its repeated radio labels, renders without a duplicate-key warning", () => {
    const error = vi.spyOn(console, "error");
    const axes = buildAppMenuItems("Plot", buildAppActions(useApp.getState), (s) => s).find((i) => "label" in i && i.label === "Axes");
    const list = (axes as { submenu: ContextMenuItem[] }).submenu;
    expect(list.filter((i) => "label" in i && i.label === "Log").length).toBeGreaterThan(1);
    render(<ContextMenu x={0} y={0} items={list} onClose={() => {}} />);
    expect(error.mock.calls.filter((c) => String(c[0]).includes("same key"))).toEqual([]);
    error.mockRestore();
  });
});
