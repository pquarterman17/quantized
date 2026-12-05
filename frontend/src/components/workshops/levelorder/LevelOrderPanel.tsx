// JMP_GAP J1 (Group O-2b) — the categorical level REORDER UI. Lets a user
// drag (via Move up/down) a categorical column's DISPLAY order away from
// plain ascending-by-code, or sort it by display label, writing
// `DataStruct.level_order` (Group O-2a's model layer — `lib/categorical.ts`,
// read that file's header first). All the actual logic lives in
// `store/levelOrder.ts` (state + commit, including the fail-open
// re-derivation and the reset-deletes-rather-than-stores rule); this is the
// view, following `RecodePanel.tsx`'s chrome. Opened from the worksheet's
// column context menu (`WorksheetPane.tsx`, "Reorder levels…", categorical
// columns only).
//
// BUNDLE SPLIT (bundle-size ratchet — scripts/check-bundle-size.mjs, the
// store/packProjectPanel.ts precedent): WorksheetPane.tsx and AppOverlayPanels.tsx
// only ever touch the TINY store/levelOrderPanel.ts (an open flag + the
// column identity), never store/levelOrder.ts — that heavy store (`lib/
// recode.ts`'s `resolveRecodeChannel`, the commit/permutation logic) is
// imported HERE, and only here, so it loads inside this already-lazy chunk
// instead of the eager entry bundle. The mount effect below is therefore
// the seeding step that used to happen in `openPanel` at the menu — it
// still runs through `openLevelOrder` (and so through `categoryLevels`),
// just one render later.

import { useEffect } from "react";

import { isCategoricalChannel } from "../../../lib/categorical";
import ToolWindow from "../../overlays/ToolWindow";
import { Button } from "../../primitives";
import { resolvedChannelOf, useLevelOrder } from "../../../store/levelOrder";
import { useLevelOrderPanel } from "../../../store/levelOrderPanel";
import { useApp } from "../../../store/useApp";
import LevelOrderTable from "./LevelOrderTable";

export default function LevelOrderPanel() {
  const panelOpen = useLevelOrderPanel((s) => s.open);
  const panelDatasetId = useLevelOrderPanel((s) => s.datasetId);
  const panelChannel = useLevelOrderPanel((s) => s.channel);
  const closePanel = useLevelOrderPanel((s) => s.closePanel);

  const open = useLevelOrder((s) => s.open);
  const datasetId = useLevelOrder((s) => s.datasetId);
  const channel = useLevelOrder((s) => s.channel);
  const openLabel = useLevelOrder((s) => s.openLabel);
  const draft = useLevelOrder((s) => s.draft);
  const sortByLabel = useLevelOrder((s) => s.sortByLabel);
  const resetToCodeOrder = useLevelOrder((s) => s.resetToCodeOrder);
  const commit = useLevelOrder((s) => s.commit);
  const closeLevelOrder = useLevelOrder((s) => s.closeLevelOrder);
  const ds = useApp((s) => (datasetId != null ? s.datasets.find((d) => d.id === datasetId) : undefined));

  // Seed the heavy store from the tiny store's identity every time either
  // changes (i.e. on mount, and again if the menu is used to retarget while
  // this panel is somehow already mounted). `openLevelOrder` re-runs its OWN
  // `isCategoricalChannel` refusal (belt-and-braces for any caller other
  // than WorksheetPane's already-guarded menu entry) — if it refuses, it
  // toasts and leaves the heavy store closed, so close the tiny flag too
  // rather than leave AppOverlays holding this panel mounted with nothing
  // able to close it.
  useEffect(() => {
    if (panelDatasetId == null || panelChannel == null) return;
    useLevelOrder.getState().openLevelOrder(panelDatasetId, panelChannel);
    // Review round LOW 6: check that the heavy store is open ON THIS TARGET,
    // not merely open. `openLevelOrder` refuses by early-returning WITHOUT
    // touching state, so a refusal while it still held a previous target
    // would leave `open === true` — the cleanup would be skipped and the two
    // stores would sit pointed at different columns with the panel rendering
    // the stale one.
    const seeded = useLevelOrder.getState();
    if (!seeded.open || seeded.datasetId !== panelDatasetId || seeded.channel !== panelChannel) closePanel();
  }, [panelDatasetId, panelChannel, closePanel]);

  const closeBoth = () => {
    closeLevelOrder();
    closePanel();
  };

  // Review round LOW 7: if the open dataset is removed (or a `loadWorkspace`
  // swaps the whole library) the render guard below hides this panel but both
  // stores stay open — no chrome is left for the user to close, and reopening
  // a `.dwk` that restores the same ids makes the panel reappear unbidden
  // holding a draft from before the reload. Close it instead of hiding it.
  useEffect(() => {
    if (panelOpen && datasetId != null && !ds) closeBoth();
  });

  // DEFECT B, read side: resolve the live index before LABELLING anything, so
  // a column removed to the left of this one cannot make every row render as
  // a bare code (see `resolvedChannelOf`).
  const live = ds ? resolvedChannelOf(ds.data, channel, openLabel) : null;
  if (!panelOpen || !open || !ds || live == null) return null;

  return (
    <ToolWindow id="level-order-workshop" title={`Reorder levels — ${ds.data.labels[live]}`} width={380} onClose={closeBoth}>
      <div className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
        {draft.length} level{draft.length === 1 ? "" : "s"}. Move up/down to set the display order used everywhere this
        column is grouped, faceted, or axis-labeled — the underlying codes never change.{isCategoricalChannel(ds.data, live) ? " Double-click a name to rename it." : ""}
      </div>

      <div style={{ maxHeight: 320, overflowY: "auto", marginTop: 8 }}>
        <LevelOrderTable datasetId={ds.id} data={ds.data} channel={live} draft={draft} columnProps={ds.columnProps} />
      </div>

      <div style={{ display: "flex", gap: 6, marginTop: 10, justifyContent: "space-between" }}>
        <span style={{ display: "flex", gap: 6 }}>
          <Button size="sm" onClick={() => sortByLabel()}>
            Sort by label
          </Button>
          <Button size="sm" onClick={() => resetToCodeOrder()}>
            Reset to code order
          </Button>
        </span>
        <span style={{ display: "flex", gap: 6 }}>
          <Button size="sm" onClick={closeBoth}>
            Cancel
          </Button>
          <Button size="sm" variant="primary" onClick={() => { if (commit()) closePanel(); }}>
            Commit
          </Button>
        </span>
      </div>
    </ToolWindow>
  );
}
