// Sizing and scroll cues of the shared popup frame. The popup may use the window height less a 16 px margin top and bottom and is as tall
// as its content when that is shorter; it sits 18 % from the top, or higher when it would not fit below. A body that overflows is marked
// (`data-overflow`: bottom padding so the last whole row is not jammed against the footer, and it becomes a focus stop so PageDown scrolls it).
import { useEffect, type RefObject } from "react";

const MARGIN = 16;

export function useDialogFit(dialog: RefObject<HTMLElement | null>, body: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const dlg = dialog.current;
    const bd = body.current;
    if (!active || !dlg || !bd) return;
    const fit = () => {
      const room = window.innerHeight;
      dlg.style.top = `${Math.max(MARGIN, Math.min(room * 0.18, room - MARGIN - dlg.offsetHeight))}px`;
      const over = (bd.firstElementChild as HTMLElement | null ? (bd.firstElementChild as HTMLElement).offsetHeight : 0) > bd.clientHeight + 1;
      if (over) bd.setAttribute("data-overflow", ""); else bd.removeAttribute("data-overflow");
      bd.tabIndex = over ? 0 : -1;
      cue();
    };
    // `data-below` / `data-above`: more content behind that edge, which the CSS fades.
    const cue = () => {
      const below = bd.scrollTop + bd.clientHeight < bd.scrollHeight - 2;
      const above = bd.scrollTop > 2;
      if (below) bd.setAttribute("data-below", ""); else bd.removeAttribute("data-below");
      if (above) bd.setAttribute("data-above", ""); else bd.removeAttribute("data-above");
    };
    bd.addEventListener("scroll", cue, { passive: true });
    fit();
    window.addEventListener("resize", fit);
    if (typeof ResizeObserver === "undefined") return () => { window.removeEventListener("resize", fit); bd.removeEventListener("scroll", cue); };
    const ro = new ResizeObserver(fit);
    ro.observe(dlg);
    ro.observe(bd);
    if (bd.firstElementChild) ro.observe(bd.firstElementChild);
    return () => { window.removeEventListener("resize", fit); bd.removeEventListener("scroll", cue); ro.disconnect(); };
  }, [dialog, body, active]);
}
