// The tab strip of an edge dock: Delete and a middle click close a tab, Ctrl+Tab cycles from inside
// the panel, and the title-bar button takes a window out of the tabs.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { activeTab, dock, emptyLayout, tabsOf } from "../../../lib/windowLayout/ops";
import type { WindowRef } from "../../../lib/windowLayout/types";
import { useApp } from "../../../store/useApp";
import DockButtons from "./DockButtons";
import DockTabs from "./DockTabs";

vi.mock("./LayoutWindowFrame", () => ({ default: ({ refId }: { refId: string }) => <input aria-label={`body ${refId}`} /> }));

const title = (ref: WindowRef) => ref.replace("tool:", "");
const L = () => useApp.getState().windowLayout!;

function Strip() {
  const layout = useApp((s) => s.windowLayout)!;
  return <DockTabs slot="right" refs={tabsOf(layout, "right")} active={activeTab(layout, "right")!} titleOf={title} />;
}

beforeEach(() => useApp.setState({ windowLayout: dock(dock(dock(emptyLayout(), "tool:a", "right"), "tool:b", "right"), "tool:c", "right") }));

const tab = (name: string) => screen.getByRole("tab", { name });

describe("dock tabs", () => {
  it("says how to close a tab, and closes it by Delete or a middle click", () => {
    render(<Strip />);
    expect(tab("a")).toHaveAttribute("aria-keyshortcuts", "Delete");
    expect(tab("a")).toHaveAccessibleDescription("Delete closes this tab.");
    fireEvent.keyDown(tab("c"), { key: "Delete" });
    expect(tabsOf(L(), "right")).toEqual(["tool:a", "tool:b"]);
    fireEvent(tab("a"), new MouseEvent("auxclick", { bubbles: true, button: 1 }));
    expect(tabsOf(L(), "right")).toEqual(["tool:b"]);
  });

  it("cycles with Ctrl+Tab and Ctrl+Shift+Tab from inside the panel", () => {
    render(<Strip />);
    const body = screen.getByLabelText("body tool:c");
    fireEvent.keyDown(body, { key: "Tab", ctrlKey: true });
    expect(activeTab(L(), "right")).toBe("tool:a");
    fireEvent.keyDown(body, { key: "Tab", ctrlKey: true, shiftKey: true });
    expect(activeTab(L(), "right")).toBe("tool:c");
  });

  it("offers a title-bar button that takes a window out of the tabs and puts it back", () => {
    render(<DockButtons refId="tool:a" slot="right" title="a" />);
    const out = screen.getByRole("button", { name: "Show a outside the tabs" });
    fireEvent.click(out);
    expect(tabsOf(L(), "right")).toEqual(["tool:b", "tool:c"]);
    expect(out).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(out);
    expect(tabsOf(L(), "right")).toContain("tool:a");
  });
});
