// The reflectometry workspace as a layout window, beside the data and figures like any tool. The
// workspace itself (workshops/reflworkspace) loads when the window first opens. Mounted by the layout
// host only while the window is open.

import { lazyRegion } from "../../../lib/lazyRegion";
import { closeReflWindow, REFL_WORKSPACE_TOOL } from "../../../store/reflWsWindow";
import ToolWindowFrame, { type ToolWindowProps } from "../../overlays/ToolWindowFrame";
import LayoutToolWindow from "./LayoutToolWindow";
import { usePopOut } from "../../../store/popouts";

const ReflWorkspace = lazyRegion<{ onClose: () => void; hosted?: boolean }>(() => import("../reflworkspace/ReflWorkspace"), "Reflectometry");
// Rendered by the layout host: the tool is always hosted, never in the classic frame. Only a window of its own draws the frame.
const FrameWhenOut = (props: ToolWindowProps) => (usePopOut(props.id) ? <ToolWindowFrame {...props} /> : null);

export default function ReflWorkspaceWindow() {
  return (
    <LayoutToolWindow Frame={FrameWhenOut} id={REFL_WORKSPACE_TOOL} title="Reflectometry" width={1240} onClose={closeReflWindow}>
      <ReflWorkspace hosted onClose={closeReflWindow} />
    </LayoutToolWindow>
  );
}
