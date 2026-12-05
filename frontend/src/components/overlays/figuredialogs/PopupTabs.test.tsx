import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import PopupTabs from "./PopupTabs";

afterEach(cleanup);
const TABS = ["One", "Two", "Three"] as const;

function Host({ disabled }: { disabled?: Partial<Record<(typeof TABS)[number], string>> }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("One");
  return <PopupTabs tabs={TABS} tab={tab} onTab={setTab} label="Test tabs" idPrefix="t" disabled={disabled} />;
}

describe("PopupTabs", () => {
  it("is one tablist; the arrow keys, Home and End move and select", () => {
    render(<Host />);
    const tabs = screen.getAllByRole("tab");
    expect(screen.getAllByRole("tablist")).toHaveLength(1);
    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Two" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Two" }), { key: "End" });
    expect(screen.getByRole("tab", { name: "Three" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Three" }), { key: "Home" });
    expect(screen.getByRole("tab", { name: "One" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows no arrows when the row fits and the right arrow when it overflows, which scrolls the row", () => {
    const { container, rerender } = render(<Host />);
    expect(screen.queryByLabelText("Scroll the tabs right")).toBeNull();
    const row = container.querySelector<HTMLElement>(".qz-ptabs-row")!;
    Object.defineProperty(row, "clientWidth", { configurable: true, value: 100 });
    Object.defineProperty(row, "scrollWidth", { configurable: true, value: 300 });
    Array.from(row.children).forEach((c, i) => {
      Object.defineProperty(c, "offsetLeft", { configurable: true, value: i * 100 });
      Object.defineProperty(c, "offsetWidth", { configurable: true, value: 100 });
    });
    row.scrollTo = vi.fn() as unknown as typeof row.scrollTo;
    fireEvent.scroll(row);
    rerender(<Host />);
    fireEvent.click(screen.getByLabelText("Scroll the tabs right"));
    expect(row.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 100 })); // the second tab, whole, ends at the right edge
  });

  it("a disabled tab is off, with its reason, and is never selected", () => {
    render(<Host disabled={{ Two: "Not here." }} />);
    const two = screen.getByRole("tab", { name: "Two" });
    expect(two).toBeDisabled();
    expect(two).toHaveAttribute("title", "Not here.");
    fireEvent.click(two);
    expect(screen.getByRole("tab", { name: "One" })).toHaveAttribute("aria-selected", "true");
  });
});
