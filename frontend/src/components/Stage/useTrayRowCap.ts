// A wrapping tool tray capped to a share of its stage and scrolled past it was cut mid-row: the cap landed through
// a row of controls (the expanded Statistics tray at 800 x 600, 2026-12-06). The cap moves up to the foot of the last
// row that fits whole; what lies past it scrolls a whole row at a time.

import { useCallback, useLayoutEffect, useState } from "react";
import { observeResize } from "../../lib/ownDocument";

/** The max-height (px) that ends on a row boundary: the largest of `bottoms + tail` not over `cap`, but never less than
 *  the first row; null when the whole tray fits under `cap` (nothing to cap). `bottoms` are row feet, px from the tray's top. */
export function rowCap(bottoms: readonly number[], cap: number, tail: number): number | null {
  const feet = [...new Set(bottoms.map((b) => Math.round(b)))].sort((a, b) => a - b);
  if (!feet.length || feet[feet.length - 1] + tail <= cap) return null;
  const fits = feet.filter((b) => b + tail <= cap);
  return (fits.length ? fits[fits.length - 1] : feet[0]) + tail;
}

/** The foot of each row of boxes `[top, bottom]`: a box that starts above the lowest foot so far is on that row. */
export function rowFeet(boxes: readonly (readonly [number, number])[]): number[] {
  const feet: number[] = [];
  for (const [top, bottom] of [...boxes].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    if (feet.length && top < feet[feet.length - 1] - 1) feet[feet.length - 1] = Math.max(feet[feet.length - 1], bottom);
    else feet.push(bottom);
  }
  return feet;
}

/** The boxes that lay out as items of `el` (a `display: contents` wrapper hands over its children). */
function items(el: Element): Element[] {
  return [...el.children].flatMap((c) => (getComputedStyle(c).display === "contents" ? items(c) : [c]));
}

/** Cap the tray to `share` of its offset parent's height, on a row boundary. Takes the tray's other callback ref and returns
 *  the one to put on the element (it calls `outer` too). Re-measured when `deps` change and when the stage resizes. */
export function useTrayRowCap(outer: (el: HTMLElement | null) => void, share: number, ...deps: unknown[]): (el: HTMLElement | null) => void {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const ref = useCallback((node: HTMLElement | null) => {
    outer(node);
    setEl(node);
  }, [outer]);
  useLayoutEffect(() => {
    const host = el?.offsetParent;
    if (!el || !host) return;
    const apply = (): void => {
      el.style.maxHeight = `${share * 100}%`; // measure under the plain cap, then settle on a row
      const top = el.getBoundingClientRect().top;
      const cs = getComputedStyle(el);
      const tail = parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth);
      const boxes = items(el).map((c): [number, number] => {
        const r = c.getBoundingClientRect();
        return [r.top - top + el.scrollTop, r.bottom - top + el.scrollTop];
      });
      const px = rowCap(rowFeet(boxes), host.clientHeight * share, tail);
      if (px !== null) el.style.maxHeight = `${px}px`;
    };
    apply();
    // The tray's own rows change without the stage resizing (More/Fewer, a pick that adds a control). Its own
    // style writes are skipped, or each measure would ask for the next.
    const MO = el.ownerDocument.defaultView?.MutationObserver;
    const mo = MO && new MO((records) => records.some((r) => r.target !== el || r.type === "childList") && apply());
    mo?.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "hidden"] });
    const ro = typeof ResizeObserver === "undefined" ? undefined : observeResize(host, apply);
    return () => {
      mo?.disconnect();
      ro?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `deps` is the caller's spread of re-measure triggers, which the rule cannot check
  }, [el, share, ...deps]);
  return ref;
}
