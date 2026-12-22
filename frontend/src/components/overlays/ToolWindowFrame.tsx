// A tool window's frame (see ./ToolWindowFrameBody.tsx for everything it does), drawn where it belongs: in place, or in
// a desktop window of its own (./usePopOutFrame; plans/MULTI_WINDOW_PLAN.md step 4).

import FrameBody, { type ToolWindowProps } from "./ToolWindowFrameBody";
import { useOpenerCapture } from "./openerCapture";
import { usePopOutFrame } from "./usePopOutFrame";

export type { ToolWindowProps };

export default function ToolWindowFrame(props: ToolWindowProps) {
  const { out, wrap } = usePopOutFrame(props.id, typeof props.title === "string" ? props.title : props.id);
  const opener = useOpenerCapture(true); // latched in the render that asks for the frame (what was focused when it was opened)
  return wrap(<FrameBody {...props} out={out} opener={opener} />);
}
