import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import IconSelect, { listPlacement } from "./IconSelect";

const OPTS = [
  { value: "a", label: "Alpha", icon: <i /> },
  { value: "b", label: "Beta", icon: <i /> },
  { value: "bb", label: "Bravo", icon: <i /> },
  { value: "c", label: "Charlie", icon: <i /> },
];

function Harness({ onChange = () => {} }: { onChange?: (v: string) => void }) {
  const [v, setV] = useState("a");
  return (
    <>
      <IconSelect aria-label="Pick" options={OPTS} value={v} onChange={(x) => { setV(x); onChange(x); }} />
      <button>outside</button>
    </>
  );
}
const box = () => screen.getByRole("combobox", { name: "Pick" });
const key = (k: string) => fireEvent.keyDown(box(), { key: k });

describe("IconSelect", () => {
  it("opens on click as a listbox of options with the chosen one selected, and names the active one", () => {
    render(<Harness />);
    expect(box()).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(box());
    expect(box()).toHaveAttribute("aria-expanded", "true");
    const opts = screen.getAllByRole("option");
    expect(opts.map((o) => o.getAttribute("aria-selected"))).toEqual(["true", "false", "false", "false"]);
    expect(box().getAttribute("aria-activedescendant")).toBe(opts[0]!.id);
  });

  it("moves with arrows, Home and End, and takes with Enter", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    key("ArrowDown"); // opens on the chosen one
    key("ArrowDown");
    expect(box().getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[1]!.id);
    key("End");
    expect(box().getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[3]!.id);
    key("Home");
    key("ArrowUp"); // clamped at the first
    expect(box().getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[0]!.id);
    key("End");
    key("Enter");
    expect(onChange).toHaveBeenCalledWith("c");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box()).toHaveAttribute("data-value", "c");
  });

  it("jumps by typing, and repeated typing extends the prefix", () => {
    render(<Harness />);
    fireEvent.click(box());
    key("b");
    expect(box().getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[1]!.id);
    key("r");
    expect(box().getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[2]!.id);
  });

  it("closes on Escape without taking, claiming the key, and on an outside click", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(box());
    key("ArrowDown");
    const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => { document.body.dispatchEvent(esc); });
    expect(esc.defaultPrevented).toBe(true);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(box());
    fireEvent.mouseDown(screen.getByText("outside"));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("takes an option by click and does nothing when disabled", () => {
    const onChange = vi.fn();
    const { rerender } = render(<IconSelect aria-label="Pick" options={OPTS} value="a" onChange={onChange} />);
    fireEvent.click(box());
    fireEvent.click(screen.getByRole("option", { name: "Beta" }));
    expect(onChange).toHaveBeenCalledWith("b");
    rerender(<IconSelect aria-label="Pick" options={OPTS} value="a" disabled onChange={onChange} />);
    fireEvent.click(box());
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

describe("listPlacement", () => {
  const win = { left: 0, top: 0, right: 800, bottom: 600 };
  it("opens below when it fits, flips upward near the bottom edge, and scrolls when neither side fits", () => {
    const below = listPlacement({ left: 100, right: 200, top: 100, bottom: 124 }, win, { width: 150, height: 300 });
    expect(below.top).toBe(126);
    expect(below.maxHeight).toBeGreaterThanOrEqual(300);
    const up = listPlacement({ left: 100, right: 200, top: 520, bottom: 544 }, win, { width: 150, height: 300 });
    expect(up.top + Math.min(300, up.maxHeight)).toBeLessThanOrEqual(520);
    const tight = listPlacement({ left: 100, right: 200, top: 100, bottom: 124 }, { ...win, bottom: 200 }, { width: 150, height: 300 });
    expect(tight.top + tight.maxHeight).toBeLessThanOrEqual(200);
  });
  it("caps a list that must scroll at a whole number of rows", () => {
    const p = listPlacement({ left: 100, right: 200, top: 100, bottom: 124 }, { ...win, bottom: 300 }, { width: 150, height: 500 }, 26);
    expect((p.maxHeight - 2) % 26).toBe(0);
    expect(p.top + p.maxHeight).toBeLessThanOrEqual(300);
  });
  it("keeps the list inside the right edge", () => {
    const p = listPlacement({ left: 750, right: 790, top: 10, bottom: 34 }, win, { width: 200, height: 100 });
    expect(p.left + p.width).toBeLessThanOrEqual(800);
  });
});
