// The merged top bar (GUI redesign 4.6) and the "Separate menu bar" preference.

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { panelPrefsSlot, setSeparateMenu } from "../../lib/panelPrefs";
import { preloadContextMenu } from "../overlays/ContextMenuLazy";
import PrefsAppearancePane from "../overlays/PrefsAppearancePane";
import MenuBar from "./MenuBar";
import TitleBar from "./TitleBar";

// The menu bar fetches these on mount; load them first so nothing lands after teardown.
beforeAll(async () => {
  await Promise.all([import("./appMenuModel"), preloadContextMenu()]);
});
afterEach(() => panelPrefsSlot.reset());

const merged = () => render(<TitleBar menu={(title) => <MenuBar actions={[]} onOpenPalette={() => {}} middle={title} />} />);

describe("merged top bar", () => {
  it("puts the menus, then the title, then search in the title bar's row", () => {
    const { container } = merged();
    const header = container.querySelector("header.qzk-titlebar.merged")!;
    const nav = header.querySelector(":scope > .qzk-menubar")!;
    expect([...nav.children].map((c) => c.getAttribute("role") ?? c.className)).toEqual(["menubar", "qzk-doc", "qzk-search"]);
    expect(screen.getByRole("heading", { name: "Quantized" })).toHaveClass("qz-sr-only");
  });

  it("separate mode keeps the title in the title bar with a visible brand name", () => {
    const { container } = render(<TitleBar />);
    expect(container.querySelector("header.merged")).toBeNull();
    expect(container.querySelector("header > .qzk-doc")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Quantized" })).toHaveClass("nm");
  });
});

describe("Separate menu bar preference", () => {
  it("is off by default and switches from Preferences > Appearance", () => {
    render(<PrefsAppearancePane />);
    const toggle = screen.getByRole("switch", { name: "Separate menu bar" });
    expect(panelPrefsSlot.load().separateMenu).toBe(false);
    fireEvent.click(toggle);
    expect(panelPrefsSlot.load().separateMenu).toBe(true);
    expect(toggle).toBeChecked();
  });

  it("leaves the panel choices alone", () => {
    panelPrefsSlot.save({ ...panelPrefsSlot.load(), left: "strip" });
    setSeparateMenu(true);
    expect(panelPrefsSlot.load()).toMatchObject({ left: "strip", separateMenu: true });
  });
});
