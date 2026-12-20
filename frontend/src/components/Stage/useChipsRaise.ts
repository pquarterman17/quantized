// The armed-tool strip (ToolHud) and the result chips (PlotResultChips) both stand at the bottom of the plot frame,
// and the chip for an Integrate or Peak/FWHM result was printed over the strip's hint (S18 A-5: text over text).
// The chips publish their height on the stage as `--qz-chips-h`; the strip's CSS (shell.css) lifts itself by it, so
// the two never overlap, whatever the frame size or the number of chips.

import { useLayoutEffect, type RefObject } from "react";

const GAP_PX = 6;

/** Keep `--qz-chips-h` on the stage that holds `ref` equal to the element's height plus a gap, while it is shown. */
export function useChipsRaise(ref: RefObject<HTMLElement | null>, shown: boolean): void {
  useLayoutEffect(() => {
    const el = ref.current;
    const stage = el?.closest<HTMLElement>(".qzk-stage");
    if (!shown || !el || !stage) return;
    const set = () => stage.style.setProperty("--qz-chips-h", `${Math.ceil(el.getBoundingClientRect().height) + GAP_PX}px`);
    set();
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(set) : null;
    watch?.observe(el);
    return () => {
      watch?.disconnect();
      stage.style.removeProperty("--qz-chips-h");
    };
  }, [ref, shown]);
}
