// The map's toolbar, in its place: in the window layout the fixed Action bar carries it, and the 3-D settings panel it
// opens floats over the map itself; in the classic layout (and a desktop window of its own) it floats over the map.

import { useRef } from "react";

import { useInBar } from "../../lib/barPlacement";
import { lazyRegion } from "../../lib/lazyRegion";
import InActionBar from "../ActionBar/InActionBar";
import MapBar from "../ActionBar/MapBar";
import MapToolbar, { type MapToolbarProps } from "./MapToolbar";
import { dockFits, PANEL_W } from "./map3dDockFit";
import { useStageSize } from "./useCompactStage";
import { useMap3dPanelOpen } from "./useMap3dPanelOpen";

const Map3dPanel = lazyRegion(() => import("./Map3dPanel"), "3-D view");

function BarMapToolbar(props: MapToolbarProps) {
  const mark = useRef<HTMLSpanElement>(null);
  const size = useStageSize(mark);
  const [show3d, setShow3d] = useMap3dPanelOpen();
  return (
    <>
      <span ref={mark} hidden />
      <InActionBar>
        <MapBar {...props} />
      </InActionBar>
      {/* A wide stage docks the panel beside the scene instead (MapStage, map3dDockFit). */}
      {show3d && size !== null && !dockFits(size.w) && (
        <Map3dPanel datasetId={props.datasetId} onClose={() => setShow3d(false)} placement={{ position: "absolute", top: 8, right: 8, zIndex: 5, width: PANEL_W, maxHeight: "calc(100% - 16px)", overflowY: "auto" }} />
      )}
    </>
  );
}

export default function MapToolbarHost(props: MapToolbarProps) {
  return useInBar() ? <BarMapToolbar {...props} /> : <MapToolbar {...props} />;
}
