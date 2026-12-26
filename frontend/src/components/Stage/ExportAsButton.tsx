// The arrow beside the plot toolbar's Export PNG (redesign 3.6): the same
// export choices as the Action bar's Export menu, for the classic layout. The
// rows load on the first press (lib ./exportAsItems).

import { useRef, useState } from "react";

import { onLoadFailure, runLazy } from "../../lib/runLazy";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";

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
      <button
        ref={ref}
        className="qzk-tool-btn"
        aria-label="Export as"
        aria-haspopup="menu"
        data-tip="Export as"
        data-tip-desc="Export figure, its formats, or the data"
        style={{ width: 14, paddingInline: 1 }}
        onClick={open}
      >
        ▾
      </button>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </>
  );
}
