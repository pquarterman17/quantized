// The pin on a side panel: while the panel is a drop-over it docks the panel
// back as a column; while it is docked it collapses the panel to its strip.
// Either way the click is the user's own choice (useApp flips the flag, and
// usePanelLayout stores it so the automatic rules stop touching that panel).

import { closePanelOverlay } from "../../store/panelLayout";
import { toggleInspector } from "../../store/inspectorToggle";
import { useApp } from "../../store/useApp";
import Icon from "../primitives/Icon";
import { DOCK_LEFT, DOCK_RIGHT } from "../../lib/glyphPaths";

const NAME = { left: "Library", right: "Format panel" } as const;

/** `inStrip`: the button heads a strip (else it sits in a panel header). */
export function PanelPinButton({ panel, inStrip = false }: { panel: "left" | "right"; inStrip?: boolean }) {
  const collapsed = useApp((s) => (panel === "left" ? s.leftCollapsed : s.rightCollapsed));
  const toggleLeft = useApp((s) => s.toggleLeft);
  const name = NAME[panel];
  const act = (): void => {
    closePanelOverlay();
    if (panel === "left") toggleLeft();
    else toggleInspector();
  };
  return (
    <button
      type="button"
      className={`${inStrip ? "qzk-strip-btn" : "qz-icon-btn"} qzk-pin`}
      aria-label={collapsed ? `Dock the ${name}` : `Collapse the ${name} to a strip`}
      title={collapsed ? `Dock the ${name} as a column` : `Collapse the ${name} to a strip`}
      onClick={act}
    >
      <span className="qzk-strip-glyph" aria-hidden="true">{(panel === "left") === collapsed ? <Icon d={DOCK_RIGHT} /> : <Icon d={DOCK_LEFT} />}</span>
    </button>
  );
}
