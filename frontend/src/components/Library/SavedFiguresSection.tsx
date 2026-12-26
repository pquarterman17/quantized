// Library sidebar section (#12): user-authored figure documents. Click a row
// to re-open it in the figure builder (live docs activate their dataset and
// render CURRENT data; frozen docs render their stored snapshot). A live doc
// whose dataset was removed renders disabled. Mirrors FiguresSection (the
// Origin-import figures) and ReportsSection. The "⊞" button (item 9,
// MULTI_PLOT_PLAN) opens a live doc's channel/scale/label config into a
// brand-new plot window instead of the figure-builder preview — LIVE docs
// with a resolved dataset only (a frozen doc's snapshot isn't a live
// `Dataset` a window can bind to; that gap is Tier 3 item 11's
// "snapshot-as-window").

import { useState } from "react";

import {
  figureDocPlotCompatibility,
  figureDocPublicationCompatibility,
  figureTransitionWarning,
} from "../../lib/figureCompatibility";
import { docRenderable } from "../../lib/figuredoc";
import { FROZEN_MARK, FROZEN_TITLE, LIBRARY_NODE_GLYPH, LIBRARY_NODE_LABEL } from "./nodeIcons";
import { useApp } from "../../store/useApp";
import { askConfirm } from "../overlays/ConfirmDialog";
import { warmFigureLifecycle } from "../../store/figureLifecycleLazy";
import { Button } from "../primitives/ButtonSelect";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../lib/glyphPaths";
import { COPY, NEW_WINDOW, TRASH } from "../../lib/glyphPathsPanels";

// Promote to an editable copy runs in the figure lifecycle bodies; start their load (bundle diet slice 36).
void warmFigureLifecycle();

export default function SavedFiguresSection() {
  const docs = useApp((s) => s.figureDocs);
  const datasets = useApp((s) => s.datasets);
  const openFigureDoc = useApp((s) => s.openFigureDoc);
  const openFigureDocInWindow = useApp((s) => s.openFigureDocInWindow);
  const promoteLegacyFigureDoc = useApp((s) => s.promoteLegacyFigureDoc);
  const duplicateFigureDoc = useApp((s) => s.duplicateFigureDoc);
  const removeFigureDoc = useApp((s) => s.removeFigureDoc);
  const [collapsed, setCollapsed] = useState(false);
  const datasetIds = new Set(datasets.map((dataset) => dataset.id));

  if (docs.length === 0) return null;

  return (
    <div className="qzk-lib-group">
      <button className="qzk-group-head" onClick={() => setCollapsed((c) => !c)}>
        <span className="qzk-group-caret">{collapsed ? <Icon d={CHEVRON_RIGHT} /> : <Icon d={CHEVRON_DOWN} />}</span>
        <span className="qzk-group-name">Publication figures</span>
        <span className="qzk-group-count">{docs.length}</span>
      </button>
      {!collapsed &&
        docs.map((d) => {
          const ok = docRenderable(d, datasetIds);
          const unavailableReason = d.live
            ? "source dataset is unavailable"
            : "frozen data snapshot is unavailable";
          const plotCompatibility = figureDocPlotCompatibility(d);
          const missingLiveSource = d.live && !datasetIds.has(d.datasetId ?? "");
          const canOpenWindow = !missingLiveSource && plotCompatibility.blocker === null;
          const publicationCompatibility = figureDocPublicationCompatibility(d, datasetIds);
          return (
            <div key={d.id} className="qzk-fig-row">
              <button
                className="qzk-fig-item"
                disabled={!ok}
                title={
                  ok
                    ? `open publication figure "${d.name}"${d.live ? "" : " (frozen data)"} in Publication Preview`
                    : unavailableReason
                }
                onClick={() => openFigureDoc(d.id)}
              >
                <span className="qzk-fig-name">
                  {/* UX-004: the TYPE mark is now stable (it used to be
                   *  swapped out for ❄, so a frozen figure showed no type at
                   *  all); ❄ is a separate status mark. */}
                  <span
                    className="qzk-ds-icon"
                    aria-hidden="true"
                    title={LIBRARY_NODE_LABEL["publication-figure"]}
                  >
                    {LIBRARY_NODE_GLYPH["publication-figure"]}
                  </span>
                  {d.name}
                  {!d.live && (
                    <span className="qzk-frozen-mark" title={FROZEN_TITLE}>{FROZEN_MARK}</span>
                  )}
                </span>
                <span className="qzk-fig-meta">{d.config.style}</span>
              </button>
              <Button variant="ghost" size="sm"
                style={{ minHeight: 24, minWidth: 24 }}
                aria-label="Open in new graph window"
                title={
                  missingLiveSource
                    ? unavailableReason
                    : plotCompatibility.blocker ??
                  (plotCompatibility.losses.length > 0
                    ? `open in a new graph window with confirmation; omitted: ${plotCompatibility.losses.join(", ")}`
                    : "open in a new graph window")
                }
                disabled={!canOpenWindow}
                onClick={() => {
                  if (plotCompatibility.losses.length === 0) {
                    openFigureDocInWindow(d.id);
                    return;
                  }
                  void askConfirm(
                    `Open "${d.name}" with limited settings?`,
                    figureTransitionWarning(plotCompatibility.losses),
                    "Open Plot",
                  ).then((proceed) => {
                    if (proceed) openFigureDocInWindow(d.id);
                  });
                }}
              >
                <Icon d={NEW_WINDOW} />
              </Button>
              <Button variant="ghost" size="sm"
                style={{ minHeight: 24, minWidth: 24 }}
                aria-label={`Make editable copy of ${d.name}`}
                title={
                  publicationCompatibility.blocker ??
                  (publicationCompatibility.losses.length > 0
                    ? `create an editable copy with limited settings; changed: ${publicationCompatibility.losses.join(", ")}`
                    : "Create an editable copy under Editable figures; the publication figure stays unchanged.")
                }
                disabled={publicationCompatibility.blocker !== null}
                onClick={() => {
                  if (publicationCompatibility.losses.length === 0) {
                    promoteLegacyFigureDoc(d.id);
                    return;
                  }
                  void askConfirm(
                    `Create an editable copy of "${d.name}"?`,
                    figureTransitionWarning(publicationCompatibility.losses),
                    "Create Copy",
                  ).then((proceed) => {
                    if (proceed) promoteLegacyFigureDoc(d.id);
                  });
                }}
              >
                {/* "Editable" not "Make editable": the Library sidebar can be
                    resized down to LIBRARY_PANEL_WIDTH_MIN (160px) and the
                    longer label overflows the row at that width. The full
                    phrase lives in the title/aria-label above, next to the
                    "⧉" duplicate button so the two near-synonymous actions
                    read distinctly. */}
                Editable
              </Button>
              <Button variant="ghost" size="sm"
                style={{ minHeight: 24, minWidth: 24 }}
                aria-label="Duplicate figure"
                title="duplicate figure"
                onClick={() => duplicateFigureDoc(d.id)}
              >
                <Icon d={COPY} />
              </Button>
              <Button variant="ghost" size="sm"
                style={{ minHeight: 24, minWidth: 24, marginLeft: 6 }}
                aria-label="Delete figure"
                title="delete figure"
                onClick={() => {
                  // A saved figure doc is authoring work (config + optional
                  // frozen data snapshot) and `removeFigureDoc` records no
                  // undo entry, so one click is unrecoverable.
                  void askConfirm(
                    `Delete "${d.name}"?`,
                    "This saved figure can't be recovered unless it's in a .dwk you saved.",
                    "Delete",
                    true,
                  ).then((ok) => {
                    if (ok) removeFigureDoc(d.id);
                  });
                }}
              >
                <Icon d={TRASH} />
              </Button>
            </div>
          );
        })}
    </div>
  );
}
