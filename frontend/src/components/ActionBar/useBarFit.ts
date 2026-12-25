// Measures the row and asks ./barFit what to shrink. Both forms of a group stay mounted (the unused one hidden and out
// of the accessibility tree), so every width is known without a trial render.

import { useLayoutEffect, useState, type RefObject } from "react";

import { observeResize } from "../../lib/ownDocument";
import { EVERYTHING_FITS, fitBar, type BarFit, type FitStep } from "./barFit";

/** Room kept for the window's name (`.qzk-bar-target` has the same minimum), px. */
const NAME_ROOM = 64;

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((x) => b.has(x));

export function useBarFit(bar: RefObject<HTMLElement | null>, steps: readonly FitStep[], key: string): BarFit {
  const [fit, setFit] = useState<BarFit>(EVERYTHING_FITS);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const measure = () => {
      let next = EVERYTHING_FITS;
      // No layout (jsdom, a hidden tab): never hide anything on a guess.
      if (el.clientWidth > 0) {
        const w = (sel: string, root: Element = el) => root.querySelector<HTMLElement>(sel)?.offsetWidth;
        const cs = getComputedStyle(el);
        const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) || 0;
        const groups = [...el.querySelectorAll<HTMLElement>(":scope > [data-bar-group]")].map((g) => ({
          id: g.dataset.barGroup ?? "",
          width: w(":scope > [data-form='full']", g) ?? 0,
          compact: w(":scope > [data-form='compact']", g),
        }));
        next = fitBar(el.clientWidth - pad - NAME_ROOM, groups, steps, w(":scope > [data-bar-more]") ?? 0);
      }
      setFit((was) => (sameSet(was.compact, next.compact) && sameSet(was.more, next.more) ? was : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    // The bar for the window's width, its groups for late fonts and a density change.
    const offs = [el, ...el.querySelectorAll("[data-form]")].map((n) => observeResize(n, measure));
    return () => offs.forEach((off) => off());
  }, [bar, steps, key]);
  return fit;
}
