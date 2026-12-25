// Gestures on the plot's axes (GUI_REDESIGN step 5.1), mounted on a stage as a
// lazy child: it binds `axisGestureDom` to the stage around it and says which
// plots and axes take gestures. Renders only the screen reader's live region.

import { useEffect, useRef, useState, type RefObject } from "react";
import type uPlot from "uplot";

import { commitSpatialAxis, commitViewAxis, openViewAxis, viewAxisTitle, viewDomain } from "../../store/axisGestureCommit";
import { viewBounds } from "../../lib/uplotTools";
import { useApp } from "../../store/useApp";
import AddTitle from "./AddTitle";
import { attachAxisGestures, type AxisAdapter } from "./axisGestureDom";

export interface AxisGesturesProps {
  plots: RefObject<uPlot | null> | RefObject<uPlot[]>;
  /** The multi-panel arrangement shown, or absent for the single plot. It decides which ranges the view can save:
   *  stacked and faceted panels share X only, broken-axis panels share Y only, an imported page's panels own both. */
  mode?: "stack" | "facet" | "break" | "spatial";
  /** Spatial: each drawn panel's key, in the order of its `.qzk-spatial-panel` cells. */
  panelKeys?: readonly string[];
}

export default function AxisGestures(props: AxisGesturesProps) {
  const [live, setLive] = useState("");
  const host = useRef<HTMLSpanElement>(null);
  const args = useRef(props);
  args.current = props;

  useEffect(() => {
    const stage = host.current?.parentElement;
    if (!stage) return;
    const plots = (): readonly uPlot[] => {
      const cur = args.current.plots.current;
      return Array.isArray(cur) ? cur : cur ? [cur] : [];
    };
    const panelKey = (u: uPlot): string | undefined => {
      const cell = u.root.closest(".qzk-spatial-panel");
      return cell ? args.current.panelKeys?.[[...stage.querySelectorAll(".qzk-spatial-panel")].indexOf(cell)] : undefined;
    };
    const adapter: AxisAdapter = {
      plots,
      enabled: (u, key) => {
        const { mode } = args.current;
        if (mode === "stack" || mode === "facet") return key === "x";
        if (mode === "break") return key === "y";
        if (mode === "spatial") return (key === "x" || key === "y") && panelKey(u) !== undefined;
        return true;
      },
      domain: (u, key) => (Number(u.scales[key]?.distr) === 3 ? "positive" : args.current.mode === "spatial" ? "any" : viewDomain(key)),
      name: (u, key) => {
        const drawn = u.axes.find((a) => a.scale === key)?.label; // the axis title as the plot was built with it
        const curve = u.series.find((c, i) => i > 0 && c.scale === key && c.show !== false)?.label;
        const title = (args.current.mode !== "spatial" && viewAxisTitle(key)) || drawn || (key === "x" ? undefined : curve);
        const name = `${key === "x" ? "X" : key.toUpperCase()} axis`;
        return typeof title === "string" && title.trim() ? `${name}, ${title.trim()}` : name;
      },
      wheelEnabled: () => useApp.getState().wheelZoom,
      imported: (u) => args.current.mode === "spatial" && panelKey(u) !== undefined,
      commit: (u, key, range, verb) => {
        const { mode } = args.current;
        const panel = mode === "spatial" ? panelKey(u) : undefined;
        if (panel !== undefined) return commitSpatialAxis(panel, key as "x" | "y", range);
        commitViewAxis(key, range, verb, mode ? null : viewBounds(u));
      },
      open: (u, key) => {
        const panel = args.current.mode === "spatial" ? panelKey(u) : undefined;
        openViewAxis(key, panel);
      },
      announce: setLive,
    };
    return attachAxisGestures(stage, adapter);
  }, []);

  return (
    <>
      <span ref={host} className="qz-sr-only" aria-live="polite" data-axis-live="">
        {live}
      </span>
      {!props.mode && <AddTitle />}
    </>
  );
}
