// The Action bar (GUI redesign step 4.1): one fixed row under the menu bar that acts on the window in front. Its set
// follows that window's TYPE, never a selection, so it does not move while the user works. The window layout mounts it;
// App keeps the row's place (`#qz-actionbar`), so nothing shifts when a full-workspace view replaces the windows.
//
// Two things take over the row while they last, as they did in the old Window row: the keyboard move mode's banner,
// and the notice that a view is not in the window layout yet. The set stays mounted under them (a half-typed formula
// survives), only out of sight.

import { useEffect, useRef, useState } from "react";

import type { WindowLayoutV1 } from "../../lib/windowLayout/types";
import { barTargetOf, NO_TARGET, useActionBar } from "../../store/actionBar";
import { useApp } from "../../store/useApp";
import { takeFocusAfterClose } from "../workshops/windowlayout/chromeActions";
import { useOutIds } from "../workshops/windowlayout/useOutIds";
import MoveBanner from "../workshops/windowlayout/MoveBanner";
import GraphBar from "./GraphBar";
import { useBarTitle } from "./useBarTitle";
import { useOverlayEscape } from "./useOverlayEscape";
import { Button } from "../primitives/ButtonSelect";
import "./actionbar.css";
import Icon from "../primitives/Icon";
import { CLOSE } from "../../lib/glyphPaths";

/** Keep the store's target on the window in front. With no windows on screen (`idle`) there is none, and the store
 *  keeps the last one for the host's return. */
function useTarget(idle: boolean) {
  const dataOver = useActionBar((s) => s.dataOver);
  const kind = useApp((s) => barTargetOf(s, dataOver).kind);
  const ref = useApp((s) => barTargetOf(s, dataOver).ref);
  useEffect(() => {
    if (!idle) useActionBar.setState({ target: { kind, ref } });
  }, [idle, kind, ref]);
  return idle ? NO_TARGET : { kind, ref };
}

/** Why nothing on the bar works while another view stands where the windows were. */
const useIdleReason = (idle: boolean): string | null => {
  const builder = useApp((s) => s.quickFigureBuilderDatasetId !== null);
  return idle ? `Close the ${builder ? "Quick Figure Builder" : "Library tiles"} to work on a graph` : null;
};

function Notice({ view, onDismiss }: { view: string; onDismiss: () => void }) {
  const setLayoutMode = useApp((s) => s.setLayoutMode);
  return (
    <span className="qzk-wl-notice" role="status">
      The {view} view is not in the window layout yet.
      <Button variant="bare" type="button" className="qzk-wl-tbtn" onClick={() => void setLayoutMode("classic")}>
        Open the classic layout
      </Button>
      <Button variant="bare" type="button" className="qzk-wl-close" aria-label="Dismiss" title="Stay in the window layout." onClick={onDismiss}>
        <Icon d={CLOSE} />
      </Button>
    </span>
  );
}

export default function ActionBar({ layout }: { layout: WindowLayoutV1 | null }) {
  const bar = useRef<HTMLDivElement>(null);
  const target = useTarget(layout === null);
  const idle = useIdleReason(layout === null);
  const title = useBarTitle(target.ref);
  const moving = useActionBar((s) => s.moving);
  const notice = useActionBar((s) => s.notice);
  const claimed = useActionBar((s) => s.claimed);
  const outIds: readonly string[] = useOutIds();
  const [refocus, setRefocus] = useState(0);
  useOverlayEscape(target.kind === "plot");

  // Closing Style, Data or Analysis drops focus to the page: give it to Layout, which reopens them.
  useEffect(() => {
    if (takeFocusAfterClose((r) => layout?.placements[r]?.open === true)) bar.current?.querySelector<HTMLElement>("[data-bar-menu='layout']")?.focus();
  }, [layout]);
  useEffect(() => {
    if (refocus) bar.current?.querySelector<HTMLElement>("[data-bar-stop][tabindex='0']")?.focus();
  }, [refocus]);

  // A worksheet or map draws its own set (./InActionBar) unless it is a desktop window of its own, where its toolbar is.
  const paneOwned = (target.kind === "worksheet" || target.kind === "map") && !outIds.includes(target.ref ?? "");
  const takeover = moving !== null || notice !== null;
  return (
    <div className="qzk-actionbar-in" ref={bar} data-bar-kind={target.kind}>
      {moving ? <MoveBanner mode={moving} /> : notice !== null && (
        <Notice view={notice} onDismiss={() => { useActionBar.setState({ notice: null }); setRefocus((n) => n + 1); }} />
      )}
      <div className="qzk-actionbar-sets" style={takeover ? { display: "none" } : undefined}>
        <div className="qzk-actionbar-slot" ref={(slot) => { if (slot !== useActionBar.getState().slot) useActionBar.setState({ slot }); }} />
        {!(paneOwned && claimed === target.ref) && <GraphBar kind={target.kind} title={title} idle={idle} />}
      </div>
    </div>
  );
}
