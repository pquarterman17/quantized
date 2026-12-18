// Status note when a log axis hides non-positive points (lib/logAxisNotice, lazy).

import { useEffect } from "react";

import type { LogAxisView } from "../../lib/logAxisNotice";
import type { PlotPayload } from "../../lib/plotdata";
import { useApp } from "../../store/useApp";

/** The note last posted. It describes ONE plot, so it is taken back when the plot in front stops hiding points. */
let posted = "";
const retract = (): void => useApp.setState((s) => (s.status === posted ? { status: "" } : s));

export function useLogAxisNotice(payload: PlotPayload | null, plotted: readonly number[], view: LogAxisView): void {
  const { xScale, yScale, y2Scale, y2Keys } = view;
  const setStatus = useApp((s) => s.setStatus);
  useEffect(() => {
    if (xScale !== "log" && yScale !== "log" && y2Scale !== "log") return void retract();
    let live = true;
    void import("../../lib/logAxisNotice")
      .then((m) => {
        const note = m.logHiddenNote(payload, plotted, { xScale, yScale, y2Scale, y2Keys });
        if (!live) return;
        if (note) setStatus((posted = note));
        else retract();
      })
      .catch(() => {}); // a missing note is not worth a toast
    return () => {
      live = false;
    };
  }, [payload, plotted, xScale, yScale, y2Scale, y2Keys, setStatus]);
}
