// The "?" popover: what the thing beside it does, from the same topics Help
// searches, with "Full help" for the rest. Non-modal; Escape or a click outside
// closes it. Lazy.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { buildAppActions } from "../../appCommands";
import { useEscapeSurface } from "../../lib/escapeStack";
import { actionToHelpItem, searchHelpItems, type HelpItem } from "../../lib/helpContent";
import { REFERENCE_HELP_ITEMS } from "../../lib/helpIndex";
import { openHelpTopic } from "../../store/help";
import { useApp } from "../../store/useApp";
import { Button } from "../primitives";
import { openFloating } from "./floating";

const SHOWN = 3;
const GAP = 6;

let cache: HelpItem[] | null = null;
const topics = (): HelpItem[] =>
  (cache ??= [...buildAppActions(useApp.getState).filter((a) => a.description).map(actionToHelpItem), ...REFERENCE_HELP_ITEMS]);

export default function HelpPopover({ anchor, topic, onClose }: { anchor: HTMLElement; topic: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: 0, top: 0 });
  const found = searchHelpItems(topics(), topic).slice(0, SHOWN);
  const back = () => {
    onClose();
    anchor.focus();
  };

  // Not modal, and mounted at the end of the page: Tab off either end closes it and goes back to the "?".
  const leaveByTab = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const stops = e.currentTarget.querySelectorAll("button");
    const edge = e.shiftKey ? e.target === e.currentTarget || e.target === stops[0] : e.target === stops[stops.length - 1];
    if (!edge) return;
    e.preventDefault();
    back();
  };

  // Below the control and ending at its right edge; above it when there is no room, never off screen.
  useLayoutEffect(() => {
    const view = anchor.ownerDocument.defaultView ?? window;
    const a = anchor.getBoundingClientRect();
    const box = ref.current!.getBoundingClientRect();
    const left = Math.max(GAP, Math.min(a.right - box.width, view.innerWidth - box.width - GAP));
    const below = a.bottom + GAP;
    const top = below + box.height <= view.innerHeight ? below : Math.max(GAP, a.top - GAP - box.height);
    setAt({ left, top });
    ref.current!.focus();
  }, [anchor]);

  useEffect(() => {
    const doc = anchor.ownerDocument;
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    doc.addEventListener("pointerdown", outside, true);
    return () => doc.removeEventListener("pointerdown", outside, true);
  }, [anchor, onClose]);

  useEscapeSurface("menu", () => {
    back();
    return true;
  });

  return (
    <div ref={ref} className="qzk-help-pop" role="dialog" aria-label={`Help: ${topic}`} tabIndex={-1} style={at} onKeyDown={leaveByTab}>
      {found.length === 0 && <div className="qzk-help-detail">No short topic for this. Open the full help to search.</div>}
      {found.map((t) => (
        <div key={t.key}>
          <div className="qzk-help-title">{t.title}</div>
          <div className="qzk-help-detail">{t.detail}</div>
        </div>
      ))}
      <div className="qz-btn-row">
        {/* Focus goes to the "?" first: closing Help then returns there, not to this removed button. */}
        <Button onClick={() => { back(); openHelpTopic(topic); }}>Full help</Button>
        <Button onClick={back}>Close</Button>
      </div>
    </div>
  );
}

export function openHelpPopover(anchor: HTMLElement, topic: string): void {
  openFloating(anchor.ownerDocument, (close) => <HelpPopover anchor={anchor} topic={topic} onClose={close} />);
}
