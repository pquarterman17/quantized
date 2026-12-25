import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { NO_RESOLVED_CURVES_REASON } from "../../lib/linkedCurvesLite";
import { useApp } from "../../store/useApp";
import { Button } from "../primitives/ButtonSelect";

// The stage's centred reason for a live graph that draws nothing (every curve
// unresolved). Lazy: it renders only in that rare state.

// With no `reason`, the drawn payload has no row: every row misses its X or all of its Y values
// (an all-blank X column draws nothing, and its axis has no range to show).
const NO_POINTS = "Nothing to draw: no row has both an X value and a Y value";

// The saved view's Y keys are all past the last channel (a deleted column, a stale `.dwk`): nothing is invented in their place.
const STALE_Y = "The saved view's Y column no longer exists: pick a Y column to plot";

/** A picture or a matrix has no curves to plot: it is drawn on the Map tab. Say so, and offer to go there (never an empty frame). */
function MapOnly({ datasetId }: { datasetId: string }) {
  const kind = useApp((s) => s.datasets.find((d) => d.id === datasetId)?.data.metadata["map_only"]);
  const windows = useApp((s) => s.layoutMode === "windows");
  const show = (): void => {
    if (windows) void runLazy("Opening the map…", () => import("../../store/windowLayoutMap")).then((m) => m.openMapWindowFor(datasetId), onLoadFailure);
    else useApp.setState({ stageTab: "map", activeId: datasetId });
  };
  return (
    <div className="qzk-ds-meta" role="status" data-map-only="" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", background: "var(--bg, #111)" }}>
      <div>
        <div>{kind === "picture" ? "This is a true-colour picture." : "This is a matrix."} It has no curves to plot: it is drawn on the Map tab.</div>
        <Button type="button" style={{ marginTop: 8 }} onClick={show}>Show the map</Button>
      </div>
    </div>
  );
}

// A pie page reopened from a saved workspace: its Pie window is not restored (a window is not saved), the page is not empty.
const PIE_PAGE_REASON = "This is a pie chart page: open it from the Library (double-click the page) to see its Pie chart window";

export default function EmptyGraphNotice({ reason: given, staleY = false, datasetId }: { reason?: string; staleY?: boolean; datasetId?: string }) {
  const book = useApp((s) => String(s.datasets.find((d) => d.id === datasetId)?.data.metadata?.origin_book ?? ""));
  const pie = useApp((s) => !!book && s.originFigures.some((f) => f.figure.pie?.book === book));
  const reason = given === NO_RESOLVED_CURVES_REASON && pie ? PIE_PAGE_REASON : given;
  const mapOnly = useApp((s) => (datasetId ? s.datasets.find((d) => d.id === datasetId)?.data.metadata["map_only"] !== undefined : false));
  if (datasetId && mapOnly) return <MapOnly datasetId={datasetId} />;
  return (
    <div className="qzk-ds-meta" role="status" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
      {reason ?? (staleY ? STALE_Y : NO_POINTS)}
    </div>
  );
}
