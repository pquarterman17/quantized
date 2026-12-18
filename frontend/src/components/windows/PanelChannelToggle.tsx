// The window's "One panel per channel" option, in a slim bar above the cells: off (several datasets, the default) draws each dataset's
// channels in ONE cell; on gives every plotted Y channel its own cell. It toggles both ways (`setPanelChannelSplit`, one undo step).

import { useEffect, useRef } from "react";

import { setPanelChannelSplit } from "../../store/panelChannelSplit";

/** `state` is the layout as it is (`channelSplitState`): "mixed" shows the box indeterminate, and ticking it splits the rest. */
export default function PanelChannelToggle({ windowId, state }: { windowId: string; state: "on" | "off" | "mixed" }) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = state === "mixed";
  }, [state]);
  return (
    <label className="qzk-panel-channel-opt" style={{ flex: "none", padding: "3px 8px", fontSize: 11, whiteSpace: "nowrap" }} title="One panel per channel: give every plotted Y channel its own panel" onClick={(e) => e.stopPropagation()}>
      <input ref={box} type="checkbox" aria-label="One panel per channel" checked={state === "on"} onChange={(e) => setPanelChannelSplit(windowId, e.target.checked)} />
      {" One panel per channel"}
    </label>
  );
}
