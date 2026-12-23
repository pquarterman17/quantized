// The reflectometry workspace as a layout window, beside the data and figures like any tool. The
// workspace itself (workshops/reflworkspace) loads when the window first opens. Mounted by the layout
// host only while the window is open.

import { useState } from "react";

import { ownerWin } from "../../../lib/ownDocument";
import { lazyRegion } from "../../../lib/lazyRegion";
import { closeReflWindow, REFL_WORKSPACE_TOOL } from "../../../store/reflWsWindow";
import ToolWindowFrame, { type ToolWindowProps } from "../../overlays/ToolWindowFrame";
import LayoutToolWindow from "./LayoutToolWindow";
import { usePopOut } from "../../../store/popouts";

const ReflWorkspace = lazyRegion<{ onClose: () => void; hosted?: boolean }>(() => import("../reflworkspace/ReflWorkspace"), "Reflectometry");
// Rendered by the layout host: the tool is always hosted, never in the classic frame. Only a window of its own draws the frame.
const FrameWhenOut = (props: ToolWindowProps) => (usePopOut(props.id) ? <ToolWindowFrame {...props} /> : null);

/** The window opens using the room the screen has: about 90 % of its width, up to 1700 px. It is read once, when the window first
 *  opens; the size the user sets after that is the frame's and is kept. */
const openingWidth = (): number => Math.max(960, Math.min(1700, Math.round(0.9 * ownerWin().innerWidth)));

export default function ReflWorkspaceWindow() {
  const [width] = useState(openingWidth);
  return (
    <LayoutToolWindow Frame={FrameWhenOut} id={REFL_WORKSPACE_TOOL} title="Reflectometry" width={width} onClose={closeReflWindow}>
      <ReflWorkspace hosted onClose={closeReflWindow} />
    </LayoutToolWindow>
  );
}
