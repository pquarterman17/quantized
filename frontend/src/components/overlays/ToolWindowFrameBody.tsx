// Adapted from fermiviewer frontend/src/components/overlays/ToolWindow.tsx.
// The classic tool-window FRAME (./ToolWindow.tsx picks it, or the window
// layout's frame for an analysis tool in windows mode). Draggable floating workshop window. GUI_INTERACTION_PLAN #10 ("floating
// workshops recoverable") lifted its geometry (position/size/collapsed) out
// of local `useState` into store/toolwindows.ts, keyed by the now-required
// `id` prop — a window survives close/reopen, round-trips through the .dwk
// workspace, and the View-menu "Reset window positions" command (commands/
// uiCommands.ts) can reach every open-or-ever-opened window from one place.
// Content/open-flag ownership still lives entirely in each workshop's own
// store field — only geometry moved here. Uses the kit's qzk-win* frame
// (shell.css).
//
// Recoverability (#10 item 1): the ENTIRE title bar — not just the top-left
// corner — is clamped inside the viewport on drag end and on every window
// resize (a monitor unplug is the classic loss scenario), so a window can
// never end up with its grab handle unreachable. The title bar is also a Tab
// stop whose arrow keys move the window and Shift+arrows resize it (R3).

import { useEffect, useEffectEvent, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { isModalOpen } from "../../lib/appShortcuts";
import { useEscapeSurface } from "../../lib/escapeStack";
import {
  clampToolWindowPos,
  clampToolWindowSize,
  defaultToolWindowLayout,
  keyboardLayout,
  MIN_HEIGHT,
  STATUS_BAR_HEIGHT,
  TITLE_BAR_HEIGHT,
  UNDOCK_DRAG,
  type ToolWindowLayout,
} from "../../lib/toolwindow";
import { Z } from "../../lib/layers";
import { nextToolZ, raiseToolWindow, registerToolWindow, type ToolZHandle } from "../../lib/toolWindowZ";
import { workshopHelpTopic } from "../../lib/workshopHelp";
import { useApp } from "../../store/useApp";
import { clearOfLibrary, floatingX } from "./floatingX";
import { useCascade, useNewToolPlacement, useStanding } from "./useNewToolPlacement";
import ToolWindowResizeGrip from "./ToolWindowResizeGrip";
import ToolWindowTitleButtons from "./ToolWindowTitleButtons";
import { titleHint, useRedockOnReturn } from "./useFrameOut";
import { isElement, ownerDoc, ownerWin } from "../../lib/ownDocument";
import { popOutOf, togglePopOut, type PopOut } from "../../store/popouts";
import { useOpenerRestore } from "./useDialogFocus";
import { useToolWindowDock } from "./useToolWindowDock";
import { useToolWindowMenu } from "./useToolWindowMenu";
import { openHelpTopic } from "../../store/help";

export interface ToolWindowProps {
  /** Stable identity for the persisted-layout registry (store/toolwindows.ts)
   *  — e.g. "baseline", "curvefit", "report". Must be unique across every
   *  concurrently-mountable ToolWindow (most workshops mount at most one
   *  instance at a time, so their own name is a natural id). */
  id: string;
  title: ReactNode;
  /** Default x of the floating window (a saved position wins). */
  x?: number;
  y?: number;
  width?: number;
  onClose?: () => void;
  /** P3.1 contextual help: when set, the title bar carries a `?` that opens
   *  Help already filtered to this string — the `Card` `helpTopic` affordance
   *  lifted to the panel level, because the complex workshops render no Card
   *  to hang one on. Pass the workshop's own command label (e.g. "Find peaks")
   *  so the search lands on that command's shared one-sentence description
   *  rather than a parallel catalog. */
  helpTopic?: string;
  /** UX-F: the window opens DOCKED in the side column, replacing the
   *  Inspector (store/toolDock.ts), with a title-bar button (or a drag) to
   *  float it and one to dock it again. */
  dockable?: boolean;
  /** A band between the title bar and the scrolling body that stays in view
   *  (e.g. Curve Fit's model, Fit button, status and tabs). */
  header?: ReactNode;
  /** Extra title-bar controls before the help/collapse buttons (the window
   *  layout's dock buttons, WORKSPACE_LAYOUT_PLAN P1). */
  titleExtra?: ReactNode;
  children: ReactNode;
  /** A run in progress (the window layout pins a following tool for it, P4). */
  busy?: boolean;
  /** Escape never closes this frame (the window layout's tool windows: Escape must not drop a tool's state). */
  keepOnEscape?: boolean;
}

export default function FrameBody({
  id, title, x, y, width = 360, onClose, helpTopic, dockable = false, header, titleExtra, keepOnEscape = false, children, out, opener,
}: ToolWindowProps & { out: PopOut | undefined; opener: RefObject<HTMLElement | null> }) {
  const stored = useApp((s) => s.toolWindowLayout[id]);
  const setLayout = useApp((s) => s.setToolWindowLayout);
  const toggleCollapsed = useApp((s) => s.toggleToolWindowCollapsed);
  const placed = useNewToolPlacement(width, x === undefined && y === undefined && !dockable);
  const base = { x: placed?.x ?? clearOfLibrary(x ?? (dockable ? floatingX(width, id) : 120)), y: placed?.y ?? y ?? 90 };
  const at = useCascade(id, base, width, !stored);
  const fallback = defaultToolWindowLayout(at.x, at.y, width);
  const layout = stored ?? fallback;
  // The window layout has no side column: this frame floats there (an analysis
  // tool is a layout window instead, ./ToolWindow.tsx, plan P4).
  const noColumn = useApp((s) => s.layoutMode === "windows");
  const dock = useToolWindowDock(id, dockable && !noColumn, layout.width);
  const popped = out !== undefined; // out: in a window of its own (no drag, no grip, fills the window)
  useRedockOnReturn(id, popped, dock);
  const docked = dock.docked;
  useStanding(id, layout.x, layout.y, !docked && !popped);
  // A docked window is never shown collapsed: the column would hold a bare bar.
  const collapsed = layout.collapsed && !docked && !popped; // out, a collapsed tool is shown open (the stored state is untouched)
  const undockDragRef = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  // P3.1: registry-driven by default (lib/workshopHelp.ts) so no panel needs
  // its own edit; an explicit `helpTopic` still wins, including for a window
  // with no registry entry.
  // UX10-D: a window with no registry entry still gets the `?` (the title as
  // the search), so every tool window carries the same title-bar controls.
  const topic = helpTopic ?? workshopHelpTopic(id) ?? (typeof title === "string" ? title : undefined);
  const panelName = typeof title === "string" ? title : "this panel";

  const [z, setZ] = useState(nextToolZ);
  const zHandle = useRef<ToolZHandle>({ z, set: setZ });
  useEffect(() => registerToolWindow(zHandle.current), []);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const winRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  const clampNow = (nx: number, ny: number, w: number) => {
    const th = titleRef.current?.offsetHeight ?? TITLE_BAR_HEIGHT;
    const win = ownerWin(winRef.current);
    return clampToolWindowPos(nx, ny, w, th, { width: win.innerWidth, height: win.innerHeight - STATUS_BAR_HEIGHT });
  };

  // A layout with its size inside the viewport and its title bar on screen (`anchored`: keyboard resize).
  const fit = (l: ToolWindowLayout, anchored = false): ToolWindowLayout => {
    const win = ownerWin(winRef.current);
    const z = clampToolWindowSize(l, { width: win.innerWidth, height: win.innerHeight }, anchored);
    return { ...z, ...clampNow(z.x, z.y, z.width) };
  };

  // Re-clamp on viewport resize (monitor unplug — the classic loss scenario) and once on mount (a
  // window whose position predates a later resize; a restored .dwk is already clamped by
  // sanitizeToolWindowLayout, but this stays correct without it). Reads the store directly, and is
  // an effect event, so the listener sees today's default (a panel may widen after it opened).
  const reclamp = useEffectEvent(() => {
    if (popOutOf(id)) return; // out: the window is the OS's to size
    const current = useApp.getState().toolWindowLayout[id] ?? fallback;
    const f = fit(current);
    if (f.x !== current.x || f.y !== current.y || f.width !== current.width || f.height !== current.height) setLayout(id, f);
  });
  useEffect(() => {
    const onResize = () => reclamp();
    onResize();
    window.addEventListener("resize", onResize); // own-document: main-only (a floating frame is clamped in the main window; out, the OS sizes it)
    return () => window.removeEventListener("resize", onResize); // own-document: main-only (as above)
  }, [id]);

  // Give focus back when the panel closes (round 2, review finding 1). The
  // frame takes focus on mount (below); taking it without returning it is the
  // exact regression `useDialogFocus` exists to prevent — Escape-closing a
  // workshop dropped the user on `<body>`, where `useGlobalShortcuts`'
  // Delete/Backspace removes the active dataset.
  // Same render-time opener latch as the dialogs, so the Library row or menu
  // item the workshop was opened from gets focus back. `closeNow` moves focus
  // BEFORE the panel goes away (lib/focusGuard.ts's `removeRowSafely`
  // pattern) — the hook's unmount cleanup is a later flush, and until it runs
  // focus sits on <body>; it stays as the backstop for closes that do not
  // come through this component.
  const restoreOpener = useOpenerRestore(winRef, true, opener);
  const closeNow = () => {
    restoreOpener();
    onClose?.();
  };

  // P3.3 "cancel": until this landed, NO workshop could be dismissed from the
  // keyboard — the only close affordance in the whole family of panels (40
  // production components render this host at round 6, 41 render sites) was
  // the title bar's ✕, reachable only by tabbing to it. The fix belongs here,
  // at the shared host, exactly once.
  //
  // ROUND 3 (review findings 1+2): this is no longer a React `onKeyDown` on
  // the frame. That shape had no way to outrank a workspace whose own
  // `document`/`window` listener `preventDefault()`s every Escape it sees, so
  // with Tiles or the Quick Figure Builder open the WORKSPACE closed and the
  // focused workshop stayed put — undismissable from the keyboard. The window
  // now registers on the shared ordered registry (`lib/escapeStack.ts`) in the
  // `window` layer, which is in front of every workspace; that module's header
  // carries the phase/deferral reasoning (round 2's finding 2) that used to
  // live here.
  //
  // One guard of its own:
  //  - focus must be INSIDE this frame. Several windows can be open at once,
  //    and Escape belongs to the one the user is in — not to whichever mounted
  //    last. Declining lets the walk fall through to the surface below, which
  //    is how Escape still closes Tiles while focus is on a Library row.
  // ROUND 4 (review of round 3, finding 1): the window CLAIMS Escape whenever
  // it is the innermost surface and it invoked `onClose`, whether or not that
  // unmounts it. Not every `onClose` does (`usePageLifecycle.requestClose`
  // asks "Close without saving?" and may leave the panel up; `PackProjectPanel`
  // stays put while packing). A per-mount `closed` latch used to kill every
  // later Escape for those panels and let the walk fall through to close the
  // workspace behind. "One keystroke, one close" is the registry's job
  // (`lib/escapeStack.ts` ignores `event.repeat` and clears a pending walk), and
  // a later SEPARATE keypress must reach the panel again.
  const closeLatest = useRef(closeNow);
  useEffect(() => {
    closeLatest.current = closeNow;
  });
  useEscapeSurface(
    "window",
    (e) => {
      const frame = winRef.current;
      if (keepOnEscape || popped || !frame || !isElement(e.target) || !frame.contains(e.target)) return false;
      closeLatest.current();
      return true;
    },
    onClose !== undefined,
    out?.doc,
  );

  // Take focus on open so that Escape — and Tab into the panel's controls —
  // works immediately. A workshop launched from the command palette or a menu
  // otherwise leaves focus on the unmounted trigger, i.e. on <body>, where a
  // root-level React handler never fires. Focus lands on the FRAME
  // (`tabIndex={-1}`), never on a control, so nothing is armed to activate.
  // Non-modal: nothing is trapped.
  //
  // Round 2 (review finding 5): skipped when something inside the frame is
  // already focused after the first commit. React applies a child's
  // `autoFocus` during that commit and this passive effect runs after it, so
  // the first cut took focus back off any panel that opens straight into a
  // field — the opposite of what its own commit body claimed.
  //
  // Never while a modal dialog is open: a window opened under it (from the
  // store, a background operation) is background and must not take focus.
  // The inert walk normally refuses it, but a DOCKED window's layout-effect
  // claim (useToolWindowDock) re-renders synchronously, which flushes this
  // passive effect early -- before the walk's MutationObserver has marked the
  // new node inert -- and WebKit and Firefox then moved focus out of the
  // dialog (modal-inert.spec, CI on PR #723). This gate does not race.
  useEffect(() => {
    const frame = winRef.current;
    if (frame && !isModalOpen() && !frame.contains(ownerDoc(frame).activeElement)) frame.focus({ preventScroll: true });
  }, []);

  const onTitleDown = (e: React.PointerEvent) => {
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
  const onTitleMove = (e: React.PointerEvent) => {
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
  const onTitleUp = (e: React.PointerEvent) => {
    undockDragRef.current = null;
    if (!dragRef.current) return;
    dragRef.current = null;
    (e.target as Element).releasePointerCapture(e.pointerId);
    clampLatest();
  };
  /** Re-clamp the latest stored layout (a drag or a resize just ended). */
  const clampLatest = () => {
    const current = useApp.getState().toolWindowLayout[id] ?? layout;
    setLayout(id, fit(current));
  };

  // Floated other than by a drag (its Float button, a double-click, the
  // Inspector toggle, another window taking the column): it lands just left
  // of the side column, at its own height -- never at a stale saved x over
  // the Inspector.
  const wasDocked = useRef(docked);
  useEffect(() => {
    if (wasDocked.current && !docked && !dragRef.current) {
      const cur = useApp.getState().toolWindowLayout[id] ?? layout;
      const next = { ...cur, collapsed: false, x: floatingX(cur.width, id) };
      setLayout(id, { ...next, ...clampNow(next.x, next.y, next.width) });
    }
    wasDocked.current = docked;
  });

  // R3: the focused title bar's keyboard twin of the drag and resize grip,
  // clamped like a drag end. Only on the bar itself: its buttons keep their
  // keys, and a claimed arrow never also steps the global dataset navigation.
  // A docked window does not move; its Float button is the keyboard route out.
  const onTitleKey = (e: React.KeyboardEvent) => {
    if (docked || e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    const next = keyboardLayout(layout, e.key, e.shiftKey, winRef.current?.offsetHeight ?? MIN_HEIGHT);
    if (!next) return;
    e.preventDefault();
    setLayout(id, fit(next, e.shiftKey));
  };

  const onCollapseToggle = () => {
    if (!docked) toggleCollapsed(id, fallback);
  };
  // Double-clicking a dock-capable window's title bar floats / docks it.
  const onTitleDouble = dockable ? (docked ? dock.undock : dock.dock) : onCollapseToggle;

  // Docked: over the column's slot (useToolWindowDock). No slot (no shell: an
  // error fallback, a unit test) leaves it where a floating one would be.
  const r = dock.rect;
  const place: CSSProperties = popped ? {} : docked && r
    ? { position: "fixed", left: r.left, top: r.top, width: r.width || layout.width, height: r.height || undefined }
    : { left: layout.x, top: layout.y, width: layout.width, height: collapsed ? undefined : (layout.height ?? undefined), "--qzk-win-top": `${layout.y}px` } as CSSProperties;

  const titleMenu = useToolWindowMenu({
    panelName,
    dock: dock.dockable && !popped ? { docked, toggle: docked ? dock.undock : dock.dock } : undefined,
    collapse: docked || popped ? undefined : { collapsed, toggle: onCollapseToggle },
    bringBack: popped ? () => togglePopOut(id, panelName) : undefined,
    onHelp: topic ? () => openHelpTopic(topic) : undefined,
    onCloseWindow: onClose && closeNow,
  });

  return (
    <div
      ref={winRef}
      className={`qzk-glass qzk-win${docked && r && !popped ? " qzk-win-docked" : ""}${popped ? " qzk-win-popped" : ""}`}
      data-tool-window={id}
      data-docked={docked ? "" : undefined}
      // A NON-modal dialog (no trap, no inert background), named by its
      // visible title, so a screen reader announces which panel focus is in.
      // Docked too: the dialog inventory ratchet audits every surface by this
      // literal role, and the docked panel keeps the same focus/Escape model.
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      // --qzk-win-top: shell.css caps a floating window above the status bar.
      style={popped ? undefined : { ...place, zIndex: Z.toolBase + z }}
      onMouseDown={() => raiseToolWindow(zHandle.current)}
      onContextMenu={titleMenu.onContextMenu}
    >
      <div
        ref={titleRef}
        className="qzk-win-title"
        tabIndex={0}
        role="group"
        aria-label={`${panelName} title bar`}
        title={titleHint(popped, docked, dockable)}
        onKeyDown={popped ? undefined : onTitleKey}
        onPointerDown={popped ? undefined : onTitleDown}
        onPointerMove={popped ? undefined : onTitleMove}
        onPointerUp={popped ? undefined : onTitleUp}
        onDoubleClick={popped ? undefined : onTitleDouble}
      >
        {onClose && (
          <button
            className="qzk-win-close"
            title={popped ? `Close ${panelName} and this window.` : "Close"}
            // R4: name the panel, like Help below, so two open ✕s differ.
            aria-label={`Close ${panelName}`}
            onPointerDown={(e) => e.stopPropagation()}
            // `closeNow`, not `onClose`: the ✕ unmounts the panel with focus
            // ON ITSELF, so the restore has to run before it disappears.
            onClick={closeNow}
          >
            {/* Decorative: the accessible name is the aria-label above. */}
            <span aria-hidden="true">✕</span>
          </button>
        )}
        <span className="grow" id={titleId}>{title}</span>
        {!popped && titleExtra}
        <ToolWindowTitleButtons
          panelName={panelName}
          topic={topic}
          dockable={dock.dockable}
          docked={docked}
          collapsed={collapsed}
          onDock={dock.dock}
          onFloat={dock.undock}
          onCollapseToggle={onCollapseToggle}
          popOut={(titleExtra && !popped) ? undefined : { out: popped, toggle: () => togglePopOut(id, panelName) }}
        />
      </div>
      {!collapsed && (
        <>
          {header && <div className="qzk-win-head">{header}</div>}
          <div className="qzk-win-body">{children}</div>
          {!docked && !popped && <ToolWindowResizeGrip id={id} layout={layout} frame={winRef} onEnd={clampLatest} />}
        </>
      )}
      {titleMenu.menu}
    </div>
  );
}
