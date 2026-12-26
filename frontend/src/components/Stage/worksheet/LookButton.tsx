// The toolbar's "Look" button: fill and font colour, bold, italic and alignment for the selection (cells, columns or
// rows; ./lookScope.ts). The entries are the same ones the right-click menus offer (./lookMenu.ts).

import { useRef, useState } from "react";

import type { Dataset } from "../../../lib/types";
import ContextMenu from "../../overlays/ContextMenu";
import { lookItems } from "./lookMenu";
import { lookTargetOf, type LookSelection } from "./lookScope";
import { useCellLooks } from "./useCellLooks";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN } from "../../../lib/glyphPaths";

export default function LookButton({ ds, selection }: { ds: Dataset; selection: LookSelection }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const { map } = useCellLooks(ds.data.metadata);
  const target = lookTargetOf(selection);
  const items = lookItems(ds, target, map);
  return (
    <>
      <Button
        ref={ref}
        type="button"
        aria-haspopup="menu"
        disabled={!target}
        title={target ? "Fill and font colour, bold, italic and alignment for the selection (display and Excel only)" : "Select cells, rows or columns first"}
        onClick={() => {
          const r = ref.current?.getBoundingClientRect();
          setAt({ x: r?.left ?? 0, y: (r?.bottom ?? 0) + 4 });
        }}
      >
        <span>Look <Icon d={CHEVRON_DOWN} /></span>
      </Button>
      {at && items[0] && "submenu" in items[0] && <ContextMenu x={at.x} y={at.y} help={{ label: "worksheets", query: "worksheet" }} items={items[0].submenu} onClose={() => setAt(null)} />}
    </>
  );
}
