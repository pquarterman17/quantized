// The title-bar buttons of a ToolWindow (split out of ToolWindow.tsx for the
// component ceiling), in one order on the right: Help, pin/dock (the layout's
// titleExtra), pop-out, Dock / Float (UX-F), Collapse, then Close (the frame's). The title bar IS the drag handle, so every button
// stops pointerdown reaching it, or pressing one would pick the window up.

import type { PointerEvent } from "react";

import PopOutIcon from "./PopOutIcon";
import { openHelpTopic } from "../../store/help";
import { useCanPopOut } from "../../store/popouts";

const stop = (e: PointerEvent) => e.stopPropagation();

/** "?": Help already filtered to this panel. The first title-bar button in every tool window. */
export function ToolWindowHelpButton({ panelName, topic }: { panelName: string; topic: string | undefined }) {
  if (!topic) return null;
  return (
    <button
      type="button"
      className="qz-card-help"
      aria-label={`Help for ${panelName}`}
      data-tip="Open related help"
      data-tip-desc="Show Help already filtered to this panel's related tools."
      onPointerDown={stop}
      onClick={(e) => {
        e.stopPropagation();
        openHelpTopic(topic);
      }}
    >
      {/* Decorative: the accessible name comes from aria-label above. */}
      <span aria-hidden="true">?</span>
    </button>
  );
}

export default function ToolWindowTitleButtons({
  panelName,
  dockable,
  docked,
  collapsed,
  onDock,
  onFloat,
  onCollapseToggle,
  popOut,
}: {
  panelName: string;
  dockable: boolean;
  docked: boolean;
  collapsed: boolean;
  onDock: () => void;
  onFloat: () => void;
  onCollapseToggle: () => void;
  /** Move out to a desktop window of its own, or back; absent where no second window can be opened. */
  popOut?: { out: boolean; toggle: () => void };
}) {
  const out = popOut?.out ?? false;
  const can = useCanPopOut();
  return (
    <>
      {popOut && (out || can) && (
        <button
          type="button"
          className="qzk-win-dock qzk-win-popout"
          aria-label={out ? `Bring ${panelName} back` : `Move ${panelName} to its own window`}
          data-tip={out ? "Bring back" : "Move to its own window"}
          data-tip-desc={out ? "Put this tool back in the main window, where it was." : "Show this tool in a separate desktop window, for example on a second monitor."}
          onPointerDown={stop}
          onClick={popOut.toggle}
        >
          <PopOutIcon out={out} />
        </button>
      )}
      {dockable && !out && (
        <button
          type="button"
          className="qzk-win-dock"
          aria-label={docked ? `Float ${panelName}` : `Dock ${panelName} in the side panel`}
          data-tip={docked ? "Float over the graph" : "Dock in the side panel"}
          data-tip-desc={
            docked
              ? "Undock this panel into a movable window; the Format panel comes back. Dragging the title bar does the same."
              : "Put this panel in the side column, in place of the Format panel, so it never covers the graph."
          }
          onPointerDown={stop}
          onClick={docked ? onFloat : onDock}
        >
          <span aria-hidden="true">{docked ? "⧉" : "⇥"}</span>
        </button>
      )}
      {!docked && !out && (
        <button
          aria-label={collapsed ? "Expand" : "Collapse"}
          className="qzk-win-collapse"
          title={collapsed ? "Expand" : "Collapse"}
          onPointerDown={stop}
          onClick={onCollapseToggle}
        >
          {collapsed ? "▸" : "▾"}
        </button>
      )}
    </>
  );
}
