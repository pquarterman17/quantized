// The "Add title" placeholder of a graph that has none (GUI_REDESIGN 5.2): click or Enter types it in place. The stage
// shows it on hover or focus only (styles/shell.css).

import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { openInPlaceText } from "../../store/inPlaceText";
import { useApp } from "../../store/useApp";
import { Button } from "../primitives/ButtonSelect";

/** The in-place box for a new title stands centred on the placeholder `el`. */
function addPlotTitle(el: HTMLElement): void {
  const r = el.getBoundingClientRect();
  const width = Math.max(r.width, 260);
  openInPlaceText({
    box: { left: r.left + (r.width - width) / 2, top: r.top, width, height: r.height },
    cover: { left: r.left, top: r.top, width: 0, height: 0 }, // nothing is drawn there yet: paint over nothing
    text: "",
    label: "Plot title",
    multiline: true,
    align: "center",
    onCommit: (typed) => void runLazy("Saving the title…", () => import("../../store/plotTitleText")).then((m) => m.setPlotTitleSource(typed), onLoadFailure),
  });
}

export default function AddTitle() {
  const empty = useApp((s) => !s.plotTitle.trim() && s.activeId !== null);
  if (!empty) return null;
  return (
    <Button type="button" variant="bare" className="qzk-add-title" onClick={(e) => addPlotTitle(e.currentTarget)}>
      Add title
    </Button>
  );
}
