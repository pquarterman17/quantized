// The Action bar is one Tab stop (WAI-ARIA toolbar): the last control used, else the pressed one, else the first.
// Left and Right move and wrap, Home and End jump. DOM-driven, because the controls come from several components:
// every render re-stamps `tabindex`. A text field keeps its own arrows until the caret is at an end, and a list
// picker keeps Up and Down.

import { useEffect, useRef, type FocusEvent, type KeyboardEvent, type MouseEvent, type RefObject } from "react";

import { isDeleteKey } from "../../lib/deleteKey";
import { isEditingTarget } from "../../lib/editingTarget";
import { focusedDoc } from "../../lib/focusedDoc";

const STOP = "[data-bar-stop]";
/** Everything a set may contain that takes focus: a pane's own fields are stops without being marked. */
const STOPS = `${STOP}, input, select`;

function stops(bar: HTMLElement): HTMLElement[] {
  return Array.from(bar.querySelectorAll<HTMLElement>(STOPS)).filter((el) => !el.closest("[data-bar-hidden]") && !(el as HTMLInputElement).disabled);
}

/** May the bar take this Left/Right/Home/End from a field? Only a caret already at that end lets go. */
function fieldLetsGo(el: HTMLElement, key: string): boolean {
  if (el.tagName !== "INPUT") return true;
  if (key === "Home" || key === "End") return false;
  const { selectionStart: a, selectionEnd: b, value } = el as HTMLInputElement;
  if (a === null || b === null) return (el as HTMLInputElement).type !== "number";
  return a === b && (key === "ArrowLeft" ? a === 0 : a === value.length);
}

export function useBarRoving(bar: RefObject<HTMLElement | null>) {
  const last = useRef<HTMLElement | null>(null);
  const stamp = () => {
    if (!bar.current) return;
    const all = stops(bar.current);
    const stop = all.find((el) => el === last.current) ?? all.find((el) => el.getAttribute("aria-pressed") === "true") ?? all[0];
    for (const el of bar.current.querySelectorAll<HTMLElement>(STOPS)) el.tabIndex = el === stop ? 0 : -1;
  };
  useEffect(stamp);
  return {
    /** A mouse press leaves the keyboard where it was (the plot, the grid), so its next key still goes there. A field
     *  being typed in does lose focus: that is when it saves its value. */
    onMouseDown: (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest(STOP) && !isEditingTarget(focusedDoc().activeElement)) e.preventDefault();
    },
    onFocus: (e: FocusEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(STOPS);
      if (!el || !bar.current?.contains(el)) return;
      last.current = el;
      stamp();
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !bar.current) return;
      // A toolbar owns no object: Delete here must not reach the app and remove a dataset.
      if (isDeleteKey(e) && !isEditingTarget(e.target)) return e.preventDefault();
      const all = stops(bar.current);
      const at = all.indexOf(e.target as HTMLElement);
      const step = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity }[e.key];
      if (at < 0 || step === undefined || !fieldLetsGo(all[at], e.key)) return;
      e.preventDefault();
      const to = step === -Infinity ? 0 : step === Infinity ? all.length - 1 : (at + step + all.length) % all.length;
      all[to].focus();
    },
  };
}
