// Finding elements across every document the app is shown in: only lazy callers (bundle diet).

import { trackedDocs } from "./focusedDoc";

/** The first match of `selector` in any document the app is shown in, the main one first. */
export function queryAnywhere<E extends Element = HTMLElement>(selector: string): E | null {
  for (const d of trackedDocs()) {
    const el = d.querySelector<E>(selector);
    if (el) return el;
  }
  return null;
}

/** Every match of `selector` in every document the app is shown in. */
export function queryAllAnywhere<E extends Element = HTMLElement>(selector: string): E[] {
  return trackedDocs().flatMap((d) => Array.from(d.querySelectorAll<E>(selector)));
}
