// Plots of a window of its own follow the monitor it is on (see lib/mountUPlot: a plot's root carries it as `__qzPlot`).

/** The window moved to a monitor of another scaling (or its zoom changed): its plots are drawn again at the new pixel ratio
 *  (they read it live: lib/mountUPlot). The `resolution` query of the current ratio fires once when it stops holding. */
export function followMonitor(win: Window, doc: Document): () => void {
  if (typeof win.matchMedia !== "function") return () => undefined;
  let off = (): void => undefined;
  const arm = (): void => {
    off();
    const r = win.devicePixelRatio || 1;
    const q = win.matchMedia(`(min-resolution: ${r - 0.001}dppx) and (max-resolution: ${r + 0.001}dppx)`);
    const on = (): void => {
      for (const el of doc.querySelectorAll<HTMLElement & { __qzPlot?: { syncPxRatio: () => void } }>(".uplot")) el.__qzPlot?.syncPxRatio(); // fonts again and the size forced, at the new ratio
      win.dispatchEvent(new (win as Window & typeof globalThis).Event("qz-pxratio")); // the canvas stages (maps, polar, picture) draw again at it
      arm();
    };
    q.addEventListener("change", on);
    off = () => q.removeEventListener("change", on);
  };
  arm();
  return () => off();
}
