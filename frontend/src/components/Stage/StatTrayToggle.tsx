// The Statistics tool tray's fold button. A short window starts with the first row only and "More" opens the rest, so no control is cut
// mid-row behind a scrollbar nobody sees (the tray is capped to a share of the stage and scrolls past it); a tall window starts open.
import { Button } from "../primitives";

export { useTrayRowCap } from "./useTrayRowCap"; // the tray's cap lands on a row boundary (the one import the stage takes)

/** Is the tray open when the stage mounts: a window shorter than this many px starts folded. */
export const trayStartsOpen = (): boolean => typeof window === "undefined" || window.innerHeight >= 640;

export default function StatTrayToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Button size="sm" aria-expanded={open} aria-label="Statistics plot options" title={open ? "Fold the options away" : "Show every option of this plot"} onClick={onToggle}>
      {open ? "Fewer ▴" : "More ▾"}
    </Button>
  );
}
