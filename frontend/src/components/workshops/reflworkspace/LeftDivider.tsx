// Reflectometry workspace: the divider between the left side (Data and Sample) and the plots. It drags with the mouse and moves
// with the arrow keys (Shift: 1 px); a button folds the left side away completely and another brings it back. The width and the
// folding are remembered (store/reflWsLayout). Dragging sets the width live on the grid; it is written once, on release.

import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

import { LEFT_MIN, LEFT_STEP, useReflWsLayout } from "../../../store/reflWsLayout";
import Icon from "../../primitives/Icon";
import { CHEVRON_RIGHT } from "../../../lib/glyphPaths";
import { CHEVRON_LEFT } from "../../../lib/glyphPathsPanels";

export default function LeftDivider({ gridRef, leftRef }: { gridRef: RefObject<HTMLElement | null>; leftRef: RefObject<HTMLElement | null> }) {
  const width = useReflWsLayout((s) => s.width);
  const folded = useReflWsLayout((s) => s.folded);
  const setWidth = useReflWsLayout((s) => s.setWidth);
  const setFolded = useReflWsLayout((s) => s.setFolded);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const live = (px: number): void => void gridRef.current?.style.setProperty("--qzk-left", `${Math.max(LEFT_MIN, Math.round(px))}px`);

  const down = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || folded) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, w: leftRef.current?.getBoundingClientRect().width ?? width };
  };
  const move = (e: PointerEvent): void => {
    if (drag.current) live(drag.current.w + e.clientX - drag.current.x);
  };
  const up = (e: PointerEvent): void => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setWidth(d.w + e.clientX - d.x);
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setFolded(!folded);
      return;
    }
    const dir = ["ArrowLeft", "ArrowRight"].indexOf(e.key);
    if (dir < 0 || folded) return;
    e.preventDefault();
    const w = leftRef.current?.getBoundingClientRect().width ?? width;
    const next = w + (dir === 0 ? -1 : 1) * (e.shiftKey ? 1 : LEFT_STEP);
    live(next);
    setWidth(next);
  };

  return (
    <div className="qzk-wsw-divider" data-folded={folded}>
      <div
        className="qzk-wsw-grip"
        role="separator"
        tabIndex={0}
        aria-label="Width of the data and sample side"
        aria-orientation="vertical"
        aria-valuenow={folded ? 0 : width}
        aria-valuemin={folded ? 0 : LEFT_MIN}
        title={folded ? "Folded away. Press Enter to bring it back." : "Drag or use the arrow keys to resize. Press Enter to fold it away."}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={key}
      />
      <button
        type="button"
        className="qzk-wsw-fold"
        aria-label={folded ? "Show the data and sample side" : "Fold the data and sample side away"}
        title={folded ? "Show data and sample" : "Fold data and sample away"}
        onClick={() => setFolded(!folded)}
      >
        {folded ? <Icon d={CHEVRON_RIGHT} /> : <Icon d={CHEVRON_LEFT} />}
      </button>
    </div>
  );
}
