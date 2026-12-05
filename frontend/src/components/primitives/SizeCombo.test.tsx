import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { SIZE_PRESETS } from "../../lib/sizePresets";
import BufferedNumberField from "./BufferedNumberField";
import { NumberField } from "./NumberField";

function Plain({ onChange = () => {} }: { onChange?: (v: string) => void }) {
  const [v, setV] = useState("10");
  return <NumberField aria-label="Size" presets="font" value={v} onChange={(x) => { setV(x); onChange(x); }} />;
}
const box = () => screen.getByRole("combobox", { name: "Size" });

describe("SizeCombo on a plain number box", () => {
  it("is a combobox that lists the common values, the current one selected", () => {
    render(<Plain />);
    expect(box()).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "Size, common values" }));
    expect(box()).toHaveAttribute("aria-expanded", "true");
    const opts = screen.getAllByRole("option");
    expect(opts.map((o) => o.textContent)).toEqual(SIZE_PRESETS.font.map(String));
    expect(opts.find((o) => o.getAttribute("aria-selected") === "true")?.textContent).toBe("10");
    expect(box().getAttribute("aria-activedescendant")).toBe(opts.find((o) => o.textContent === "10")!.id);
  });

  it("moves with the arrows, takes with Enter, and typing still works", () => {
    const onChange = vi.fn();
    render(<Plain onChange={onChange} />);
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith("11");
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.change(box(), { target: { value: "13.5" } });
    expect(onChange).toHaveBeenLastCalledWith("13.5");
  });

  it("closes on Escape without passing it on, and on a click outside", () => {
    const outer = vi.fn();
    render(<div onKeyDown={outer}><Plain /></div>);
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(outer).not.toHaveBeenCalled(); // the arrow and the Escape were both claimed
    fireEvent.keyDown(box(), { key: "ArrowUp" });
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("does not take Enter when no list is open", () => {
    const onChange = vi.fn();
    render(<Plain onChange={onChange} />);
    const down = fireEvent.keyDown(box(), { key: "Enter" });
    expect(down).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("picks with the mouse", () => {
    const onChange = vi.fn();
    render(<Plain onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Size, common values" }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "24")!);
    expect(onChange).toHaveBeenCalledWith("24");
  });
});

describe("SizeCombo opens on the current value", () => {
  const optionsOf = () => screen.getAllByRole("option");
  const activeText = () => optionsOf().find((o) => o.id === box().getAttribute("aria-activedescendant"))?.textContent;

  it("marks the row equal to the box's value, makes it active, and scrolls it into view", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<NumberField aria-label="Size" presets="font" value="14" onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Size, common values" }));
    expect(optionsOf().filter((o) => o.getAttribute("aria-selected") === "true").map((o) => o.textContent)).toEqual(["14"]);
    expect(activeText()).toBe("14");
    expect(scroll).toHaveBeenCalled();
  });

  it("with a value that is not in the list, activates the nearest one and selects none", () => {
    render(<NumberField aria-label="Size" presets="font" value="7.4" onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Size, common values" }));
    expect(optionsOf().some((o) => o.getAttribute("aria-selected") === "true")).toBe(false);
    expect(activeText()).toBe("7");
  });

  it("with a blank box, goes by its default shown as the placeholder, and with a word, by nothing", () => {
    const { rerender } = render(<NumberField aria-label="Size" presets="font" value="" placeholder="5" onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Size, common values" }));
    expect(optionsOf().some((o) => o.getAttribute("aria-selected") === "true")).toBe(false);
    expect(activeText()).toBe("6");
    fireEvent.keyDown(box(), { key: "Escape" });
    rerender(<NumberField aria-label="Size" presets="font" value="auto" onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Size, common values" }));
    expect(box().getAttribute("aria-activedescendant")).toBeNull();
  });
});

describe("SizeCombo on a committed box", () => {
  it("writes a picked value once, within the range check", () => {
    const onValue = vi.fn();
    render(<BufferedNumberField aria-label="Size" presets="line" min={0} max={5} value={1} onValue={onValue} />);
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onValue).toHaveBeenCalledTimes(1);
    expect(onValue).toHaveBeenCalledWith(1.5);
    // 6 is in the list but above max 5: refused like a typed 6
    fireEvent.keyDown(box(), { key: "End" });
    fireEvent.keyDown(box(), { key: "ArrowUp" });
    fireEvent.keyDown(box(), { key: "End" });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onValue).toHaveBeenCalledTimes(1);
  });

  it("a box without presets is a plain box", () => {
    render(<BufferedNumberField aria-label="Size" value={1} onValue={() => {}} />);
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("is disabled with its box", () => {
    render(<BufferedNumberField aria-label="Size" presets="font" disabled value={1} onValue={() => {}} />);
    expect(screen.getByRole("button", { name: "Size, common values" })).toBeDisabled();
  });
});
