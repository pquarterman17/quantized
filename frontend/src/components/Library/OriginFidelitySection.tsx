import {
  originFidelityLabel,
  originFidelityStatusLabel,
} from "../../lib/originFidelity";
import { useApp } from "../../store/useApp";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";
import { openOriginMigrationReview } from "../../lib/workflowWorkspace";
import { worksheetSummaryLine } from "../../lib/originWorksheetFidelity";
import UnrecoveredGraphs from "./UnrecoveredGraphs";
import { Button } from "../primitives/ButtonSelect";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT, WARNING } from "../../lib/glyphPaths";

export default function OriginFidelitySection({ onStageOpen }: { onStageOpen?: () => void }) {
  const entries = useApp((s) => s.originFidelity);
  const setStageTab = useApp((s) => s.setStageTab);
  // UX-R3: this group is exactly the "low-value technical artifact" case the
  // spec calls out — decoder diagnostics (internal-filtered graph records,
  // preview-asset inventory) a reader almost never needs on the common path.
  // It defaults TUCKED (collapsed) rather than dropped: every manifest is
  // still here, one click away, never discarded to simplify the view.
  //
  // FU-2: this used to be a per-mount `useState`, which Library.tsx silently
  // reset every time it unmounted this section during search
  // (`{!searchActive && <OriginFidelitySection />}`) — a user's deliberate
  // expand was lost on the very next search. Lives in the store instead
  // (store/libraryPanel.ts's `originFidelitySectionExpanded`, same
  // session-only convention as `expandedWorkbookIds`) so it survives that
  // unmount/remount; still starts collapsed in a fresh session.
  const expanded = useLibraryStore((s) => s.originFidelitySectionExpanded);
  const toggleExpanded = useLibraryStore((s) => s.toggleOriginFidelitySectionExpanded);
  const collapsed = !expanded;
  if (entries.length === 0) return null;

  return (
    <div className="qzk-lib-group" aria-label="Origin import fidelity">
      <button className="qzk-group-head" onClick={toggleExpanded}>
        <span className="qzk-group-caret">{collapsed ? <Icon d={CHEVRON_RIGHT} /> : <Icon d={CHEVRON_DOWN} />}</span>
        <span className="qzk-group-name">Origin fidelity</span>
        <span className="qzk-group-count">{entries.length}</span>
      </button>
      {!collapsed &&
        entries.map((entry) => {
          const m = entry.manifest;
          const worksheetLost = (m.worksheet?.losses.length ?? 0) > 0;
          const graphsMissed = m.unrecovered_graph_count ?? 0;
          const unattributed = m.omissions.includes("graph_content_unattributed");
          const flagged = worksheetLost || graphsMissed > 0 || unattributed;
          return (
            <details className="qzk-fig-item" key={entry.id} style={{ display: "block" }}>
              <summary
                className="qzk-fig-name"
                title={flagged ? "Some of this project was not imported" : undefined}
              >
                {flagged && <span style={{ color: "var(--accent)" }}><Icon d={WARNING} /> </span>}
                {entry.stem} · {originFidelityStatusLabel(m.status)}
                {worksheetLost ? " · worksheet data missing" : ""}
                {graphsMissed > 0 || unattributed ? " · graphs not recovered" : ""}
              </summary>
              {m.worksheet && (
                // qzk-msg: the losses are the point of this line — wrap, never clip.
                <div className="qzk-ds-meta qzk-msg" role="note">
                  {worksheetSummaryLine(m.worksheet)}
                </div>
              )}
              <UnrecoveredGraphs total={graphsMissed} graphs={m.unrecovered_graphs ?? []} />
              <div className="qzk-ds-meta">
                {m.graph_records_actionable}/{m.graph_records_total} graph records editable
                {m.graph_records_filtered > 0 ? ` · ${m.graph_records_filtered} internal filtered` : ""}
              </div>
              <div className="qzk-ds-meta">
                Missing: {m.omissions.map(originFidelityLabel).join(", ")}
              </div>
              <Button size="sm"
                onClick={() => {
                  openOriginMigrationReview(entry.id);
                  setStageTab("technique");
                  onStageOpen?.();
                }}
              >
                Review import…
              </Button>
              {m.filtered_figures.length > 0 && (
                <div className="qzk-ds-meta">
                  Filtered: {m.filtered_figures.map((f) => f.name).join(", ")}
                </div>
              )}
              {(m.preview_diagnostics?.length ?? 0) > 0 && (
                <div className="qzk-ds-meta">
                  Preview inventory: {m.preview_diagnostics!.filter((item) => item.status === "workbook_thumbnail").length} workbook thumbnails excluded
                  {m.preview_diagnostics!.some((item) => item.status === "ambiguous") ? " · ambiguous graph assets retained" : ""}
                </div>
              )}
            </details>
          );
        })}
    </div>
  );
}
