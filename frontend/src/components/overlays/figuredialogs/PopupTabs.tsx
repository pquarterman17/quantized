// The tab strip the plot-object popups share (Plot details' pattern): a tablist with roving tab stops and the arrow keys.
import { onTabListKeyDown } from "../../../lib/tabListKeys";

export default function PopupTabs<T extends string>({ tabs, tab, onTab, label, idPrefix }: {
  tabs: readonly T[];
  tab: T;
  onTab: (t: T) => void;
  label: string;
  idPrefix: string;
}) {
  return (
    <div role="tablist" aria-label={label} style={{ display: "flex", gap: 4, flexWrap: "wrap", position: "sticky", top: 0, zIndex: 1, background: "var(--surface-1)", paddingBottom: 4 }} onKeyDown={(e) => onTabListKeyDown(e, true)}>
      {tabs.map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${t}`}
          aria-selected={tab === t}
          aria-controls={`${idPrefix}-panel`}
          tabIndex={tab === t ? 0 : -1}
          className={tab === t ? "qz-btn qz-primary" : "qz-btn"}
          onClick={() => onTab(t)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
