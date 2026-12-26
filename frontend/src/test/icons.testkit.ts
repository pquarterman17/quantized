/** The drawing(s) a control shows: the `d` of each icon inside it (`lib/Icon`). */
export const drawn = (el: Element): string => [...el.querySelectorAll("svg.qzk-icon path")].map((p) => p.getAttribute("d")).join(" ");
