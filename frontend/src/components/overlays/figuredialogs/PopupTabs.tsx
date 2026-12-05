// The ONE tab row every plot-object popup shares: underline tabs in a single row across the top of the window (the active one
// underlined in the accent colour). A row wider than the window scrolls sideways with small arrows at its ends, and the active tab
// is kept in view. A tablist with roving tab stops, the arrow keys, Home and End; sticky at the top of the popup's scroll.
import { useCallback, useEffect, useRef, useState } from "react";

import { onTabListKeyDown } from "../../../lib/tabListKeys";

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
  }, []);
  useEffect(() => {
    measure();
    const el = row.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, tabs]);
  useEffect(() => {
    row.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [tab]);
  const by = (dx: number) => row.current?.scrollBy?.({ left: dx, behavior: "smooth" });
  return (
    <div className="qz-ptabs">
      {more[0] && <button type="button" className="qz-ptabs-arrow" aria-label="Scroll the tabs left" tabIndex={-1} onClick={() => by(-120)}>‹</button>}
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
      {more[1] && <button type="button" className="qz-ptabs-arrow" aria-label="Scroll the tabs right" tabIndex={-1} onClick={() => by(120)}>›</button>}
    </div>
  );
}
