// The arrow beside the plot toolbar's Export PNG (redesign 3.6): the same
// export choices as the Action bar's Export menu, for the classic layout. The
// rows load on the first press (lib ./exportAsItems).

import Icon from "../../lib/Icon";
import { CHEVRON_DOWN } from "../../lib/glyphPaths";
import { useRef, useState } from "react";

import { onLoadFailure, runLazy } from "../../lib/runLazy";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { IconButton } from "../primitives/IconButton";

export default function ExportAsButton() {
  const ref = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const open = () => {
    const r = ref.current?.getBoundingClientRect();
    void runLazy("Loading export…", () => import("./exportAsItems")).then(
      (m) => setMenu({ x: r?.left ?? 0, y: (r?.bottom ?? 0) + 4, items: m.exportAsItems() }),
      onLoadFailure,
    );
  };
  return (
    <>
      <IconButton
        ref={ref}
        className="qzk-tool-btn qzk-caret"
        label="Export as"
        description="Quick export, the export window, or the data"
        aria-haspopup="menu"
        style={{ width: 14, paddingInline: 1 }}
        onClick={open}
      >
        <Icon d={CHEVRON_DOWN} />
      </IconButton>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} help={{ label: "figure export", query: "export figure" }} onClose={() => setMenu(null)} />}
    </>
  );
}
