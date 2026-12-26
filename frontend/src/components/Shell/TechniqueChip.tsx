// The status bar's technique chip (GUI redesign 6.3): what the shown dataset is
// taken to be. Pressing it opens the tools for that technique and lets the user
// correct it.

import { useState } from "react";

import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { chipLabel } from "../../lib/techniqueGuidance";
import { useApp } from "../../store/useApp";
import { useShownDataset } from "../../store/useShownDataset";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { Button } from "../primitives/ButtonSelect";
import Icon from "../../lib/Icon";
import { CHEVRON_DOWN } from "../../lib/glyphPaths";

export default function TechniqueChip() {
  const ds = useShownDataset();
  const activeId = useApp((s) => s.activeId);
  const [menu, setMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  if (!ds) return null;
  const label = chipLabel(ds);
  const open = (el: HTMLElement) => {
    const { left, top } = el.getBoundingClientRect();
    void runLazy("Loading technique tools…", () => import("./techniqueMenu")).then(
      (m) => setMenu({ x: left, y: top, items: m.techniqueMenuItems(ds, activeId) }),
      onLoadFailure,
    );
  };
  return (
    <>
      <Button
        variant="bare"
        type="button"
        className="qzk-status-link qzk-techchip"
        data-technique-chip=""
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        aria-label={`Technique: ${label}`}
        title="Tools for this technique, and correct it if it is wrong"
        onClick={(e) => open(e.currentTarget)}
      >
        {label} <span className="qzk-caret"><Icon d={CHEVRON_DOWN} /></span>
      </Button>
      {menu && <ContextMenu {...menu} ariaLabel="Technique" onClose={() => setMenu(null)} />}
    </>
  );
}
