// Test helper for context menus whose rarer entries sit in submenus (the
// Library row menus, UX audit 10 P1-7): a flyout renders only while its parent
// is open, so finding an entry means opening the submenus one by one (by click: hovering is delayed).

import { fireEvent, screen } from "@testing-library/react";

type Matcher = string | RegExp;

const allRows = () => ["menuitem", "menuitemcheckbox", "menuitemradio"].flatMap((role) => screen.queryAllByRole(role));
/** The label alone: a row also draws a gutter mark, a shortcut and a disabled reason. */
const labelOf = (el: HTMLElement) => el.querySelector(".qzk-ctx-label")?.textContent ?? el.textContent ?? "";
/** The row as one string: label, shortcut, flyout arrow, and a trailing tick when checked. */
const entryText = (el: HTMLElement) => {
  // The flyout arrow is drawn: written here as "›" so a parent row and a toggle of the same name stay apart.
  const tail = (el.querySelector(".qz-shortcut")?.textContent ?? "") + (el.querySelector(".qzk-ctx-arrow") ? "›" : "");
  return `${labelOf(el)}${tail}${el.getAttribute("aria-checked") === "true" ? "✓" : ""}`;
};

/** The menu entry with this exact text (or matching this pattern), opening submenus until it appears. */
export function findMenuItem(text: Matcher): HTMLElement {
  const lookup = allRows;
  const matches = (el: HTMLElement) =>
    [entryText(el), el.querySelector(".qz-shortcut") ? labelOf(el) : "", el.querySelector(".qzk-ctx-arrow") ? "" : (el.textContent ?? "")].some((t) => (typeof text === "string" ? t === text : text.test(t)));
  const hit = () => lookup().find(matches);
  const direct = hit();
  if (direct) return direct;
  for (const wrap of document.querySelectorAll(".qzk-ctx-subwrap")) {
    fireEvent.click(wrap.querySelector("button")!);
    const found = hit();
    if (found) return found;
  }
  throw new Error(`no menu entry ${String(text)} (open submenus included)`);
}

/** Click the menu entry, wherever it sits. */
export function clickMenuItem(text: Matcher): void {
  fireEvent.click(findMenuItem(text));
}

/** Every entry's text, with each submenu opened in turn. */
export function allMenuLabels(): string[] {
  const seen = new Set<string>();
  const read = () => allRows().forEach((el) => seen.add(entryText(el)));
  read();
  for (const wrap of document.querySelectorAll(".qzk-ctx-subwrap")) {
    fireEvent.click(wrap.querySelector("button")!);
    read();
  }
  return [...seen];
}
