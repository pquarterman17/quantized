// An analysis tool's window in the window layout (WORKSPACE_LAYOUT_PLAN P4,
// D7/D8), rendered by ../../overlays/ToolWindow.tsx in windows mode. The tool
// stays where its workshop mounts it (its React state, its store), and this
// component only:
// - registers it (store/layoutTools) with its title, close and two DOM nodes,
//   its header band and its body, which the layout frame adopts wherever the
//   window is docked or floating (re-docking moves the nodes, never remounts
//   the workshop);
// - reports its `busy` prop (a run in progress);
// - gives focus back to whatever opened the tool when it closes;
// - Escape cancels a running job (and never closes over one it cannot stop),
//   else closes the tool (from a field it first steps out to the title bar, so one keystroke never drops a typed value).
// The host side (./ToolWindowsSync, lazy under the layout host) reacts to the
// registry: it opens the `tool:<id>` window where it was (one window per tool),
// closes it when the tool closes, restores a saved pin, pins a following tool
// while it runs, and moves focus to the window's title bar on open. Keeping
// this component to the registry keeps it out of the layout host's chunk.

import { useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";

import { useEscapeSurface } from "../../../lib/escapeStack";
import { escapeRunIn } from "../../overlays/toolFooterRegistry";
import { clearFocusReturn, setFocusReturn } from "./focusReturn";
import { focusTitleBar } from "./useLayoutKeyboard";
import { toolRef } from "../../../lib/windowLayout/refs";
import { isLayoutTool } from "../../../lib/windowLayout/toolCatalog";
import { patchLayoutTool, registerLayoutTool, useLayoutHostMounted } from "../../../store/layoutTools";
import type { ToolWindowProps } from "../../overlays/ToolWindowFrame";
import ToolSlot from "./ToolSlot";
import { popOutOf, usePopOut } from "../../../store/popouts";
import { useApp } from "../../../store/useApp";
import { SurfaceDoc } from "../../../lib/surfaceDoc";
import { isElement } from "../../../lib/ownDocument";

const node = (className: string): HTMLElement | null => {
  if (typeof document === "undefined") return null;
  const el = document.createElement("div");
  el.className = className;
  return el;
};

type Props = ToolWindowProps & { Frame: ComponentType<ToolWindowProps> };

/** In windows mode: an analysis tool's layout window, any other panel's classic frame. */
export default function LayoutToolWindow({ Frame, ...props }: Props) {
  return isLayoutTool(props.id) ? <ToolLayoutWindow {...props} Frame={Frame} /> : <Frame {...props} />;
}

/** Raise a classic frame from inside its adopted body (its own onMouseDown raises it). */
const raiseFrame = (box: HTMLElement) => box.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

function ToolLayoutWindow({ id, title, x, y, width = 360, onClose, helpTopic, header, children, busy = false, Frame }: Props) {
  // While a full-workspace view (Quick Figure Builder, Library tiles) replaces the layout host, the
  // tool shows in the classic floating frame, adopting the SAME nodes: nothing remounts, and the
  // registry entry (and a run's pin) stays as it was for when the host comes back.
  const hosted = useLayoutHostMounted();
  const setStatus = useApp((s) => s.setStatus);
  // Out in a window of its own: the layout window is gone (its place is remembered, as when the tool closes) and the
  // classic frame, adopting the SAME nodes, is drawn in that window; coming back registers the tool again.
  const out = usePopOut(id);
  const popped = out !== undefined;
  const [head] = useState(() => node("qzk-wl-tool-node"));
  const [body] = useState(() => node("qzk-wl-tool-node"));
  const text = typeof title === "string" ? title : id;
  const hasHead = header !== undefined && header !== null && header !== false;
  const opener = useRef<Element | null>(null);
  // The registry keeps one stable close that calls the latest prop: many workshops pass a new
  // function each render, and re-publishing the registry would re-render the whole layout.
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });
  const [close] = useState(() => () => closeRef.current?.());
  const hasClose = onClose !== undefined;

  // Register once per mount; the fields that change are patched below. The host
  // (./ToolWindowsSync) opens, focuses and closes the window from the registry.
  useLayoutEffect(() => {
    if (!body || popped) return;
    opener.current = document.activeElement;
    const unregister = registerLayoutTool({ id, title: text, onClose: hasClose ? close : undefined, helpTopic, width, x, y, head: hasHead ? head : null, body, busy, autoPin: null, pinRestored: false });
    return () => {
      // Focus in the tool, on its window's own chrome (its ✕), or already lost: give it back to the opener.
      if (popOutOf(id)) return unregister(); // moving out: the new window takes the keyboard
      const at = document.activeElement;
      const frame = at?.closest(`[data-wl-window="${CSS.escape(`tool:${id}`)}"], [data-tool-window="${CSS.escape(id)}"]`);
      const lost = body.contains(at) || !!head?.contains(at) || !!frame || at === document.body;
      unregister();
      const back = opener.current;
      // After React's commit (it puts focus back on the ✕ it is about to remove) and the window's
      // own removal: then, if focus has nowhere better to be, it goes back to the opener.
      if (lost && back instanceof HTMLElement) {
        if (back !== document.body) setFocusReturn(back);
        setTimeout(() => {
          const now = document.activeElement;
          const stranded = !now || now === document.body || !now.isConnected;
          if (stranded && back.isConnected) {
            back.focus({ preventScroll: true });
            clearFocusReturn(back);
          }
        }, 0);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omits the title/size/busy fields: one registration per tool; the patch effect below updates them
  }, [id, body, popped]);

  useLayoutEffect(() => {
    patchLayoutTool(id, { title: text, onClose: hasClose ? close : undefined, helpTopic, width, x, y, head: hasHead ? head : null, busy });
  }, [id, text, hasClose, close, helpTopic, width, x, y, hasHead, head, busy]);

  // Escape: cancel a running job first; one with no Cancel keeps the tool open. From a field it only steps out to the window's title bar (a
  // typed value is never dropped by one keystroke); from anywhere else in the window it closes the tool.
  useEscapeSurface("window", (e) => {
    const at = e.target;
    if (!isElement(at)) return false;
    const frame = at.closest(`[data-wl-window="${CSS.escape(`tool:${id}`)}"], [data-tool-window="${CSS.escape(id)}"]`);
    if (!frame) return false;
    const job = escapeRunIn(frame);
    if (job === "cancelled") return true;
    if (popped) return false; // Escape never closes a tool that is out (as the classic frame)
    if (!at.closest(".qzk-wl-title, .qzk-win-title") && at.matches("input, select, textarea, [contenteditable=true]")) {
      focusTitleBar(toolRef(id));
      return true;
    }
    if (!closeRef.current) return false;
    if (job === "running" || busy) setStatus(`${text} is still running, so it stays open.`);
    else closeRef.current();
    return true;
  }, true, out?.doc);

  if (!body) return null;
  return (
    <>
      {hasHead && head && createPortal(<SurfaceDoc.Provider value={out?.doc ?? null}>{header}</SurfaceDoc.Provider>, head)}
      {createPortal(<SurfaceDoc.Provider value={out?.doc ?? null}>{children}</SurfaceDoc.Provider>, body)}
      {(!hosted || popped) && (
        <Frame
          id={id}
          title={title}
          x={x}
          y={y}
          width={width}
          helpTopic={helpTopic}
          busy={busy}
          onClose={hasClose ? close : undefined}
          header={hasHead && head ? <ToolSlot el={head} className="qzk-wl-tool-head" onActivate={raiseFrame} /> : undefined}
        >
          <ToolSlot el={body} className="qzk-wl-tool-float" onActivate={raiseFrame} />
        </Frame>
      )}
    </>
  );
}
