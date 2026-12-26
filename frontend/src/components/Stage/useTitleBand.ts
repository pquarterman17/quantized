// The band of a plot title a stage draws as an element of its own (the statistics plot, an x-break row, a facet grid): its height as laid
// out, by the rule of the single plot's title (`lib/titleRoom`), measured again when the element, its text or its font changes size.

import { useLayoutEffect, useState } from "react";

import { observeResize } from "../../lib/ownDocument";
import { fitTitle, titleMost } from "../../lib/titleRoom";
import type { AxisLabelStyle } from "../../lib/types";

/** `ref` goes on the title's text, `host` is the box it and the plot share; `band` is 0 until there is a title. `font`: set on that element itself. */
export function useTitleBand(title: string, font: AxisLabelStyle | undefined, hostOf: (el: HTMLElement) => HTMLElement | null): [ref: (el: HTMLElement | null) => void, band: number] {
  const [el, ref] = useState<HTMLElement | null>(null);
  const [band, setBand] = useState(0);
  useLayoutEffect(() => {
    const host = el && hostOf(el);
    if (!host) return setBand(0);
    const read = () => setBand(host.clientHeight ? fitTitle(el, titleMost(host.clientHeight), font) : 0);
    read();
    return observeResize([el, host], read);
  }, [el, title, font, hostOf]);
  return [ref, band];
}
