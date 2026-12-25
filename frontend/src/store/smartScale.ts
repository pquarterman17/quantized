// "Smart auto-scale" (#17): log or linear per axis from the plotted data's dynamic range, with the fixed limits cleared so
// the view re-fits. One undo step, limits included. Lazy: only the toolbar and menu command runs it.

import { suggestLogScale } from "../lib/autoscale";
import { createPopupSession } from "./popupSession";
import { useApp } from "./useApp";

export function smartScale(cols: readonly (readonly (number | null)[])[]): void {
  const st = useApp.getState();
  createPopupSession(useApp.getState, "smart auto-scale").run(() => {
    st.setXScale(suggestLogScale(cols[0] ?? []) ? "log" : "linear");
    st.setYScale(suggestLogScale(cols.slice(1).flat()) ? "log" : "linear");
    st.setXLim(null);
    st.setYLim(null);
  });
  st.setStatus("Smart autoscale applied");
}
