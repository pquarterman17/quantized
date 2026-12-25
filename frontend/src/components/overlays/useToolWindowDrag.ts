// A tool window's title-bar gestures (split out of ToolWindowFrameBody.tsx): move
// by drag, "drag out to float" from a docked bar, and the keyboard twin of both
// move and resize on the focused title bar (R3).

import { useEffect, useRef, type MutableRefObject, type PointerEvent, type KeyboardEvent, type RefObject } from "react";

import { keyboardLayout, MIN_HEIGHT, UNDOCK_DRAG, type ToolWindowLayout } from "../../lib/toolwindow";
import { floatingX } from "./floatingX";
import type { ToolWindowDock } from "./useToolWindowDock";

export function useToolWindowDrag({ id, layout, docked, dock, winRef, dragRef, setLayout, latest, fit, clampNow }: {
  id: string;
  layout: ToolWindowLayout;
  docked: boolean;
  dock: ToolWindowDock;
  winRef: RefObject<HTMLDivElement | null>;
  dragRef: MutableRefObject<{ dx: number; dy: number } | null>;
  setLayout: (id: string, layout: ToolWindowLayout) => void;
  /** The stored layout now (a gesture reads past its own render). */
  latest: () => ToolWindowLayout;
  fit: (l: ToolWindowLayout, anchored?: boolean) => ToolWindowLayout;
  clampNow: (x: number, y: number, width: number) => { x: number; y: number };
}) {
  const undockDragRef = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const onTitleDown = (e: PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    if (docked) {
      // UX-F: a press on a docked bar arms "drag out to float"; a click alone
      // does nothing.
      const box = winRef.current?.getBoundingClientRect();
      const dx = Math.min(e.clientX - (box?.left ?? 0), layout.width - 24);
      undockDragRef.current = { x: e.clientX, y: e.clientY, dx: Math.max(0, dx), dy: e.clientY - (box?.top ?? 0) };
      return;
    }
    dragRef.current = { dx: e.clientX - layout.x, dy: e.clientY - layout.y };
  };
  const onTitleMove = (e: PointerEvent) => {
    const pending = undockDragRef.current;
    if (pending && Math.hypot(e.clientX - pending.x, e.clientY - pending.y) >= UNDOCK_DRAG) {
      undockDragRef.current = null;
      dragRef.current = { dx: pending.dx, dy: pending.dy };
      setLayout(id, { ...layout, collapsed: false, x: e.clientX - pending.dx, y: e.clientY - pending.dy });
      dock.undock();
      return;
    }
    if (!dragRef.current) return;
    setLayout(id, { ...layout, x: e.clientX - dragRef.current.dx, y: e.clientY - dragRef.current.dy });
  };
  const onTitleUp = (e: PointerEvent) => {
    undockDragRef.current = null;
    if (!dragRef.current) return;
    dragRef.current = null;
    (e.target as Element).releasePointerCapture(e.pointerId);
    clampLatest();
  };
  /** Re-clamp the latest stored layout (a drag or a resize just ended). */
  const clampLatest = () => {
    const current = latest();
    setLayout(id, fit(current));
  };

  // Floated other than by a drag (its Float button, a double-click, the
  // Inspector toggle, another window taking the column): it lands just left
  // of the side column, at its own height -- never at a stale saved x over
  // the Inspector.
  const wasDocked = useRef(docked);
  useEffect(() => {
    if (wasDocked.current && !docked && !dragRef.current) {
      const cur = latest();
      const next = { ...cur, collapsed: false, x: floatingX(cur.width, id) };
      setLayout(id, { ...next, ...clampNow(next.x, next.y, next.width) });
    }
    wasDocked.current = docked;
  });

  // R3: the focused title bar's keyboard twin of the drag and resize grip,
  // clamped like a drag end. Only on the bar itself: its buttons keep their
  // keys, and a claimed arrow never also steps the global dataset navigation.
  // A docked window does not move; its Float button is the keyboard route out.
  const onTitleKey = (e: KeyboardEvent) => {
    if (docked || e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    const next = keyboardLayout(layout, e.key, e.shiftKey, winRef.current?.offsetHeight ?? MIN_HEIGHT);
    if (!next) return;
    e.preventDefault();
    setLayout(id, fit(next, e.shiftKey));
  };

  return { onTitleDown, onTitleMove, onTitleUp, onTitleKey, clampLatest };
}
