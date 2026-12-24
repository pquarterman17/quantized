// Menu-bar mechanics (GUI_REDESIGN_PLAN 1.2 / 2.1): a second click closes,
// titles answer ArrowUp and type-ahead, Tab closes, Alt underlines.

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Action } from "../../store/commands";
import MenuBar from "./MenuBar";

const action = (id: string, label: string): Action => ({ id, group: "Edit", label, run: vi.fn() });
const actions = [action("history-undo", "First"), action("history-redo", "Last")];
const title = (name: string) => screen.getByRole("menuitem", { name });
const open = async (name: string) => {
  render(<MenuBar actions={actions} onOpenPalette={vi.fn()} />);
  const user = userEvent.setup();
  await user.click(title(name));
  await screen.findByRole("menu", { name });
  return user;
};

describe("MenuBar mechanics", () => {
  it("closes on a second click of the open title", async () => {
    const user = await open("Edit");
    await user.click(title("Edit"));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(title("Edit")).toHaveAttribute("aria-expanded", "false");
  });

  it("Tab closes the menu", async () => {
    const user = await open("Edit");
    await user.tab();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("ArrowUp on a title opens with the last row focused", async () => {
    render(<MenuBar actions={actions} onOpenPalette={vi.fn()} />);
    const user = userEvent.setup();
    title("Edit").focus();
    await user.keyboard("{ArrowUp}");
    await screen.findByRole("menu", { name: "Edit" });
    const rows = screen.getByRole("menu", { name: "Edit" }).querySelectorAll("[role^=menuitem]");
    expect(document.activeElement).toBe(rows[rows.length - 1]);
  });

  it("a letter on a title moves to the next title starting with it", async () => {
    render(<MenuBar actions={actions} onOpenPalette={vi.fn()} />);
    title("File").focus();
    fireEvent.keyDown(title("File"), { key: "v" });
    expect(document.activeElement).toBe(title("View"));
  });

  it("underlines the mnemonics only while Alt is held", () => {
    render(<MenuBar actions={actions} onOpenPalette={vi.fn()} />);
    expect(document.querySelector(".qzk-mnemonic")).toBeNull();
    fireEvent.keyDown(window, { key: "Alt", altKey: true });
    expect([...document.querySelectorAll(".qzk-mnemonic")].map((e) => e.textContent)).toContain("F");
    fireEvent.keyUp(window, { key: "Alt", altKey: false });
    expect(document.querySelector(".qzk-mnemonic")).toBeNull();
  });

  it.each([
    ["AltGr typing (Ctrl+Alt)", { key: "@", altKey: true, ctrlKey: true }, "Win32"],
    ["AltGraph", { key: "AltGraph", altKey: true, modifierAltGraph: true }, "Win32"],
    ["Option on macOS, which composes characters", { key: "Alt", altKey: true }, "MacIntel"],
  ])("does not underline for %s", (_n, init, platform) => {
    const spy = vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
    render(<MenuBar actions={actions} onOpenPalette={vi.fn()} />);
    fireEvent.keyDown(window, init);
    expect(document.querySelector(".qzk-mnemonic")).toBeNull();
    spy.mockRestore();
  });
});
