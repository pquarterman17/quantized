// The ONE tab row every plot-object popup shares: underline tabs in a single row across the top of the window (the active one
// underlined in the accent colour). A row wider than the window scrolls sideways with small arrows at its ends, and the active tab
// is kept in view. A tablist with roving tab stops, the arrow keys, Home and End; sticky at the top of the popup's scroll.
import { useCallback, useEffect, useRef, useState } from "react";

import { onTabListKeyDown } from "../../../lib/tabListKeys";
import { observeResize } from "../../../lib/ownDocument";
import Icon from "../../primitives/Icon";
import { CHEVRON_RIGHT } from "../../../lib/glyphPaths";
import { CHEVRON_LEFT } from "../../../lib/glyphPathsPanels";

export default function PopupTabs<T extends string>({ tabs, tab, onTab, label, idPrefix, labels, disabled }: {
  tabs: readonly T[];
  tab: T;
  onTab: (t: T) => void;
  label: string;
  idPrefix: string;
  /** Visible text where it differs from the id. */
  labels?: Partial<Record<T, string>>;
  /** Tabs shown but off, each with the reason. */
  disabled?: Partial<Record<T, string>>;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState<[boolean, boolean]>([false, false]);
  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const l = el.scrollLeft > 1;
    const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setMore((p) => (p[0] === l && p[1] === r ? p : [l, r]));
    el.style.setProperty("--qz-fl", l ? "18px" : "0px");
    el.style.setProperty("--qz-fr", r ? "18px" : "0px");
  }, []);
  // The window asks for the whole row's width (the CSS caps it at the browser window), so the row scrolls only in a window too narrow for it.
  const size = useCallback(() => {
    const el = row.current;
    const dlg = el?.closest<HTMLElement>(".qz-dialog");
    if (!el || !dlg) return;
    const cs = getComputedStyle(dlg);
    const own = Array.from(el.children).reduce((w, c) => w + (c as HTMLElement).offsetWidth, 0);
    const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    dlg.style.setProperty("--qz-tabs-w", `${Math.ceil(own + pad + 2 * 22)}px`);
  }, []);
  useEffect(() => {
    size();
    measure();
    const el = row.current;
    const dlg = el?.closest<HTMLElement>(".qz-dialog");
    if (!el || typeof ResizeObserver === "undefined") return () => dlg?.style.removeProperty("--qz-tabs-w");
    const ro = observeResize([el, ...Array.from(el.children)], () => { size(); measure(); });
    return () => { ro(); dlg?.style.removeProperty("--qz-tabs-w"); };
  }, [measure, size, tabs]);
  useEffect(() => {
    row.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [tab]);
  // Whole tabs: the arrow brings the first tab cut off at that end fully into view.
  const by = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const tabsEls = Array.from(el.children) as HTMLElement[];
    const target = dir > 0
      ? tabsEls.find((t) => t.offsetLeft + t.offsetWidth > el.scrollLeft + el.clientWidth + 1)
      : [...tabsEls].reverse().find((t) => t.offsetLeft < el.scrollLeft - 1);
    if (!target) return;
    const left = dir > 0 ? target.offsetLeft + target.offsetWidth - el.clientWidth : target.offsetLeft;
    el.scrollTo?.({ left, behavior: "smooth" });
  };
  return (
    <div className="qz-ptabs">
      {more[0] && <button type="button" className="qz-ptabs-arrow" aria-label="Scroll the tabs left" tabIndex={-1} onClick={() => by(-1)}><Icon d={CHEVRON_LEFT} /></button>}
      <div ref={row} role="tablist" aria-label={label} className="qz-ptabs-row" onScroll={measure} onKeyDown={(e) => onTabListKeyDown(e, true)}>
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={tab === t ? 0 : -1}
            className="qz-ptab"
            disabled={disabled?.[t] !== undefined}
            title={disabled?.[t]}
            onClick={() => onTab(t)}
          >
            {labels?.[t] ?? t}
          </button>
        ))}
      </div>
      {more[1] && <button type="button" className="qz-ptabs-arrow" aria-label="Scroll the tabs right" tabIndex={-1} onClick={() => by(1)}><Icon d={CHEVRON_RIGHT} /></button>}
    </div>
  );
}
