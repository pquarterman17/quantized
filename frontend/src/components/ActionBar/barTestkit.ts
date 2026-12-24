// Drive the Action bar in jsdom: its menus open on a click and their rows are menu items.

import { fireEvent, screen, waitFor, within } from "@testing-library/react";

export const bar = (): HTMLElement => screen.getByRole("toolbar", { name: /^Actions for / });

/** Open one of the bar's menus and return it. */
export function openBarMenu(name: string | RegExp): HTMLElement {
  fireEvent.click(within(bar()).getByRole("button", { name }));
  return screen.getByRole("menu", { name });
}

export const row = (label: string | RegExp): HTMLElement =>
  screen.queryByRole("menuitem", { name: label }) ?? screen.getByRole("menuitemcheckbox", { name: label });

/** Pick a row of the Layout menu ("Tile all", "Data window", ...). */
export function pickLayout(label: string | RegExp): void {
  openBarMenu("Layout");
  fireEvent.click(row(label));
}

/** Is a Layout menu row checked? The menu is left closed. */
export function layoutChecked(label: string): boolean {
  openBarMenu("Layout");
  const on = row(label).getAttribute("aria-checked") === "true";
  fireEvent.click(within(bar()).getByRole("button", { name: "Layout" }));
  fireEvent.keyDown(bar(), { key: "Escape" });
  return on;
}

/** A row that needs the curated command list, which loads after the first render. */
export async function pickLayoutLater(label: string | RegExp): Promise<void> {
  await waitFor(() => {
    openBarMenu("Layout");
    const found = screen.queryByRole("menuitem", { name: label });
    if (!found) {
      fireEvent.keyDown(bar(), { key: "Escape" });
      throw new Error(`no row ${String(label)} yet`);
    }
    fireEvent.click(found);
  });
}

/** Open the window menu in a layout window's title bar. */
export function openWindowMenu(frame: HTMLElement): HTMLElement {
  const button = within(frame).getByRole("button", { name: /window menu$/ });
  fireEvent.click(button);
  return screen.getByRole("menu", { name: /window menu$/ });
}

/** Pick a row of a window's menu ("Dock left", "Float", ...). */
export function pickInWindow(frame: HTMLElement, label: string | RegExp): void {
  openWindowMenu(frame);
  fireEvent.click(row(label));
}

/** The place a window's menu marks as where it is now; the menu is left closed. */
export function placeOf(frame: HTMLElement): string[] {
  const menu = openWindowMenu(frame);
  const on = within(menu).getAllByRole("menuitemcheckbox").filter((i) => i.getAttribute("aria-checked") === "true").map((i) => i.getAttribute("aria-label") ?? (i.textContent ?? "").replace("✓", "").trim());
  fireEvent.keyDown(menu.querySelector("[role=menuitemcheckbox]") ?? menu, { key: "Escape" });
  return on;
}
