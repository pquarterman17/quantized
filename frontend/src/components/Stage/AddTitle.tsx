// The "Add title" placeholder of a graph that has none (GUI_REDESIGN 5.2): click or Enter types it in place. The stage
// shows it on hover or focus only (styles/shell.css).

import { addPlotTitle } from "../../store/inPlaceTitles";
import { useApp } from "../../store/useApp";

export default function AddTitle() {
  const empty = useApp((s) => !s.plotTitle.trim() && s.activeId !== null);
  if (!empty) return null;
  return (
    <button type="button" className="qzk-add-title" onClick={(e) => addPlotTitle(e.currentTarget)}>
      Add title
    </button>
  );
}
