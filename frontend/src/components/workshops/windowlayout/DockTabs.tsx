// The tabs of an edge dock that holds several windows (GUI redesign step 4.4):
// Style, Data, Analysis, the tools and results share one slot instead of
// stacking. The tab strip is one Tab stop (arrows, Home, End; a middle click closes, and Delete does on
// a tab reached by keyboard -- never on one just clicked, where Delete means the selected thing),
// Ctrl+Tab cycles while the focus is in the dock, and a tab dragged out floats
// or docks on another edge like a title bar. Every panel stays mounted (hidden
// behind the front one), so switching tabs never remounts a tool.

import { useEffect, useRef } from "react";

import type { Slot, WindowRef } from "../../../lib/windowLayout/types";
import { onTabListKeyDown } from "../../../lib/tabListKeys";
import { focusRef } from "../../../store/windowLayoutActions";
import { closeFromChrome } from "./chromeActions";
import { dragFromPointerDown } from "./layoutDrag";
import LayoutWindowFrame from "./LayoutWindowFrame";
import Icon from "../../primitives/Icon";
import { CLOSE } from "../../../lib/glyphPaths";

/** A result window's tab says what it is; its title bar below names the result. */
const TAB_NAMES: Partial<Record<WindowRef, string>> = { "tool:analysis-result": "Results", "tool:report": "Report" };
const tabId = (ref: WindowRef) => `qz-wl-tab-${ref.replace(":", "-")}`;
const panelId = (ref: WindowRef) => `qz-wl-panel-${ref.replace(":", "-")}`;

export default function DockTabs({ slot, refs, active, titleOf }: {
  slot: Slot;
  refs: readonly WindowRef[];
  active: WindowRef;
  titleOf: (ref: WindowRef) => string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const state = useRef({ refs, active });
  const clicked = useRef<WindowRef | null>(null); // focused by the pointer, until focus leaves it
  useEffect(() => {
    state.current = { refs, active };
  });
  // Native, not React: a tool's content is a portal of the tool's own tree, so its keys reach only the DOM.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !e.ctrlKey || e.metaKey || e.altKey) return;
      const { refs, active } = state.current;
      const next = refs[(refs.indexOf(active) + (e.shiftKey ? refs.length - 1 : 1)) % refs.length];
      e.preventDefault();
      e.stopPropagation(); // elsewhere Ctrl+Tab cycles plot windows
      focusRef(next);
      requestAnimationFrame(() => document.getElementById(tabId(next))?.focus()); // own-document: main-only (the edge dock exists only in the main window)
    };
    box.addEventListener("keydown", onKey);
    return () => box.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="qzk-wl-tabgroup" ref={boxRef}>
      <div className="qzk-wl-tabs" role="tablist" aria-label={`Windows docked ${slot}`} onKeyDown={(e) => onTabListKeyDown(e, true)}>
        {refs.map((ref) => {
          const name = TAB_NAMES[ref] ?? titleOf(ref);
          return (
            <div
              key={ref}
              id={tabId(ref)}
              role="tab"
              className="qzk-wl-tab"
              data-wl-tab={ref}
              aria-selected={ref === active}
              aria-controls={panelId(ref)}
              tabIndex={ref === active ? 0 : -1}
              aria-keyshortcuts="Delete"
              aria-description="Delete closes this tab."
              title={`${titleOf(ref)}: drag to float or dock elsewhere; middle-click closes`}
              onClick={() => focusRef(ref)}
              onMouseDown={(e) => e.button === 1 && e.preventDefault()} // no autoscroll on middle press
              onAuxClick={(e) => e.button === 1 && closeFromChrome(ref)}
              onKeyDown={(e) => {
                if (e.key !== "Delete" || clicked.current === ref) return;
                e.preventDefault();
                e.stopPropagation();
                closeFromChrome(ref);
              }}
              onPointerDown={(e) => {
                clicked.current = ref;
                dragFromPointerDown(e, { ref, title: titleOf(ref), docked: true });
              }}
              onBlur={() => (clicked.current = null)}
            >
              <span className="qzk-wl-tab-name">{name}</span>
              <span
                className="qzk-wl-tab-close"
                aria-hidden="true"
                data-testid={`tab-close-${ref}`}
                title={`Close ${name}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  closeFromChrome(ref);
                }}
              >
                <Icon d={CLOSE} />
              </span>
            </div>
          );
        })}
      </div>
      {refs.map((ref) => (
        <div key={ref} className="qzk-wl-tabpanel" role="tabpanel" id={panelId(ref)} aria-labelledby={tabId(ref)} hidden={ref !== active}>
          <LayoutWindowFrame refId={ref} slot={slot} title={titleOf(ref)} />
        </div>
      ))}
    </div>
  );
}
