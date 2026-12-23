// Reflectometry workspace: the divider between R(Q) and the SLD profile, when the two are stacked. Drags with the mouse, moves with
// the up and down arrows (Shift: 1 px), double-click (or Home) puts the default share back. The SLD part's height is remembered
// (store/reflWsLayout) and written once, on release; while dragging it is set live on the right-hand grid.

import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

import { SLD_MIN, SLD_STEP, useReflWsLayout } from "../../../store/reflWsLayout";

/** What the R(Q) part keeps, px, plus the divider: the SLD part can never take it. */
const R_FLOOR = 352;

export default function RightDivider({ rightRef }: { rightRef: RefObject<HTMLElement | null> }) {
  const height = useReflWsLayout((s) => s.sldHeight);
  const setHeight = useReflWsLayout((s) => s.setSldHeight);
  const drag = useRef<{ y: number; h: number } | null>(null);
  const sldNow = (): number => (rightRef.current?.querySelector(".qzk-wsw-sld") as HTMLElement | null)?.getBoundingClientRect().height ?? height ?? SLD_MIN;
  const clamp = (px: number): number => {
    const room = (rightRef.current?.getBoundingClientRect().height ?? 4000) - R_FLOOR;
    return Math.round(Math.max(SLD_MIN, Math.min(px, Math.max(SLD_MIN, room))));
  };
  const live = (px: number): void => {
    rightRef.current?.setAttribute("data-sldh", "live");
    rightRef.current?.style.setProperty("--qzk-sld-h", `${clamp(px)}px`);
  };
  const down = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { y: e.clientY, h: sldNow() };
  };
  const move = (e: PointerEvent): void => {
    if (drag.current) live(drag.current.h - (e.clientY - drag.current.y));
  };
  const up = (e: PointerEvent): void => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setHeight(clamp(d.h - (e.clientY - d.y)));
  };
  const reset = (): void => {
    rightRef.current?.removeAttribute("data-sldh");
    rightRef.current?.style.removeProperty("--qzk-sld-h");
    setHeight(null);
  };
  const key = (e: KeyboardEvent): void => {
    if (e.key === "Home") return void (e.preventDefault(), reset());
    const dir = ["ArrowDown", "ArrowUp"].indexOf(e.key);
    if (dir < 0) return;
    e.preventDefault();
    const next = clamp(sldNow() + (dir === 0 ? -1 : 1) * (e.shiftKey ? 1 : SLD_STEP));
    live(next);
    setHeight(next);
  };
  return (
    <div
      className="qzk-wsw-vdiv"
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label="Height of the SLD profile"
      aria-valuenow={Math.round(height ?? 0)}
      title="Drag or use the up and down arrows to resize. Double-click for the default."
      data-testid="ws-vdivider"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={reset}
      onKeyDown={key}
    />
  );
}
