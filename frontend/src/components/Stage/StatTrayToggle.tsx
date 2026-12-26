// The Statistics tool tray's fold button. A short window starts with the first row only and "More" opens the rest, so no control is cut
// mid-row behind a scrollbar nobody sees (the tray is capped to a share of the stage and scrolls past it); a tall window starts open.
// Pass 4: the open tray left ~100 px of plot at 1024 x 640 and ~130 px at 1360 x 768, so it also folds when the stage it sits in is short
// (measured, not the window: a docked layout's stage is shorter than the window), and the open tray is capped under half the stage.
import { useLayoutEffect, useRef } from "react";

import { Button } from "../primitives";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN } from "../../lib/glyphPaths";
import { CHEVRON_UP } from "../../lib/glyphPathsPanels";

export { useTrayRowCap } from "./useTrayRowCap"; // the tray's cap lands on a row boundary (the one import the stage takes)

/** The open tray's share of its stage at most: the plot keeps the larger part. */
export const TRAY_OPEN_SHARE = 0.45;
/** A stage shorter than this many px (measured when the tray mounts) starts folded: 1360 x 768 has ~640, 1024 x 640 ~480. */
export const STAGE_FOLD_BELOW = 700;

/** Is the tray open when the stage mounts: a window shorter than this many px starts folded. */
export const trayStartsOpen = (): boolean => typeof window === "undefined" || window.innerHeight >= 640;

export default function StatTrayToggle({ open, onToggle, onShortStage }: { open: boolean; onToggle: () => void; onShortStage: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fold = useRef(onShortStage); // the mount's own callback: measured once, when the tray mounts
  useLayoutEffect(() => {
    const h = ref.current?.closest(".qzk-stage")?.clientHeight ?? 0; // 0 = not laid out (a test DOM): leave the tray as it started
    if (h > 0 && h < STAGE_FOLD_BELOW) fold.current();
  }, []);
  return (
    <span ref={ref} style={{ display: "contents" }}>
    <Button size="sm" aria-expanded={open} aria-label={`${open ? "Fewer" : "More"} statistics plot options`} title={open ? "Fold the options away" : "Show every option of this graph"} onClick={onToggle}>
      {open ? <span>Fewer <Icon d={CHEVRON_UP} /></span> : <span>More <Icon d={CHEVRON_DOWN} /></span>}
    </Button>
    </span>
  );
}
