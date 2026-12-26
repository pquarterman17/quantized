// One recovered Origin graph as a clickable Library row: click restores the
// figure's axis ranges + log flags to its bound dataset. An entry whose loose
// source reference didn't resolve to any imported book renders disabled, with
// the reason in its tooltip (never guesses at the wrong book). Shared by the
// flat FiguresSection (no-folders mode) and the folder tree, where the figure
// nests under its project folder at `depth` (plan item 5). The "⊞" button
// (item 9, MULTI_PLOT_PLAN) opens the SAME apply into a brand-new window
// instead of overwriting the focused one — the payoff for an `.opj` import
// with many graph windows.

import { useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";
import { plural } from "../../lib/plural";

import { openOriginFigure, recordWorkbookOpen } from "./libraryOpen";
import { LIBRARY_NODE_GLYPH, LIBRARY_NODE_LABEL } from "./nodeIcons";
import { originFidelityLabel, originFidelityStatusLabel } from "../../lib/originFidelity";
import { figureLabel, type OriginFigureEntry } from "../../lib/originFigures";
import { originPreviewDataUrl } from "../../lib/originPreview";
import { resolveOriginFigureSources } from "../../lib/originSources";
import { useApp } from "../../store/useApp";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";
import { innerTabIndex, spaceActivates, type TreeItemProps } from "../../lib/libraryTreeNav";
import * as GLYPHS from "../../lib/glyphs";
import { lazyRegion } from "../../lib/lazyRegion";
import { IconButton } from "../primitives/IconButton";
import { Button } from "../primitives/ButtonSelect";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../lib/glyphPaths";
import { BOX_PICK } from "../../lib/glyphPathsPanels";

/** The saved-preview ToolWindow renders only after the "▣" button is clicked,
 *  and nothing else in the entry graph imported it — so a static import here
 *  put the window, `components/overlays/ToolWindow.tsx` and `lib/workshopHelp.ts`
 *  in the eager bundle for a control most sessions never press. `lazyRegion`
 *  (UX-003's error boundary + retry) is the same shape `Library.tsx` already
 *  uses for `EditableFiguresSection` and `AppOverlayPanels.tsx`'s `lazyPanel()`
 *  uses for every on-demand panel: the row itself, its glyph button and the
 *  toggle are untouched and still eager, so the ONLY difference is that the
 *  window paints one chunk-fetch later the first time it is opened in a
 *  session. Measured: 917,136 -> 912,461 B eager. */
const OriginSavedPreviewWindow = lazyRegion(() => import("./OriginSavedPreviewWindow"), "Preview");
const OriginRecoveryWindow = lazyRegion(() => import("./OriginRecoveryWindow"), "Origin recovery");

/** A multi-layer Origin page's ONE Tree row (lib/libraryPages.ts): layer 1's entry, the page's name, a caret
 *  and the layer count. Everything else (open, select, actions) is layer 1's, as before. */
export interface PageRowInfo { key: string; name: string; layers: number; expanded: boolean; onToggle: () => void }

export default function FigureRow({ entry, depth = 0, treeMode = false, treeItem, page }: {
  entry: OriginFigureEntry;
  page?: PageRowInfo;
  depth?: number;
  /** L0.25 (PR #139 review) — set by LibraryTree only: single click SELECTS
   *  (librarySelection, visible highlight), double-click/Enter opens;
   *  right-click selects. Unset (flat FiguresSection): the established
   *  click-applies behavior is unchanged. The ⊞/⊟/G/▣ buttons keep their
   *  one-click actions in both modes — they're commands, not the row. */
  treeMode?: boolean;
  /** LibraryTree's treeitem semantics + roving tab stop (U5); the action
   *  buttons leave the Tab sequence unless this is the roving row. The
   *  treeitem is the WHOLE row (name + action strip), so the strip's buttons
   *  are owned by their treeitem rather than sitting loose between items. */
  treeItem?: TreeItemProps;
}) {
  const openOriginFigureSource = useApp((s) => s.openOriginFigureSource);
  const remakeOriginFigure = useApp((s) => s.remakeOriginFigure);
  const figures = useApp((s) => s.originFigures);
  const datasets = useApp((s) => s.datasets);
  const selection = useLibraryStore((s) => s.librarySelection);
  // An expanded page row yields the highlight to its own layer-1 row below it.
  const selected = treeMode && selection?.kind === "origin-figure" && selection.id === entry.id && !page?.expanded;
  const label = page?.name ?? figureLabel(entry);
  const select = () => useApp.getState().setLibrarySelection({ kind: "origin-figure", id: entry.id });
  // Every store change re-renders each row: resolving a page's sources scans the figures and datasets, so it is redone
  // only when one of them changed (opening a large page re-rendered the tree for seconds).
  const sourceResolution = useMemo(() => resolveOriginFigureSources(entry, figures, datasets), [entry, figures, datasets]);
  const rowResolution = useMemo(() => resolveOriginFigureSources(entry, [entry], datasets), [entry, datasets]);
  // PR C: the workbook owning this figure's bound dataset, for L0.6's
  // remembered-child recording — undefined when unresolved or unowned
  // (a cross-workbook/root placement never "remembers" a single workbook).
  const ownerWorkbookId = datasets.find((ds) => ds.id === entry.datasetId)?.workbookId;
  const openAndRemember = (opts?: { newWindow?: boolean }) => {
    openOriginFigure(entry.id, opts); // figures audit B1: a new window when the focused one has edits; a page already open is focused
    recordWorkbookOpen(ownerWorkbookId, `origin-figure:${entry.id}`);
  };
  const [showSavedPreview, setShowSavedPreview] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const savedPreviewSrc = originPreviewDataUrl(entry.figure.saved_preview);
  const previewActionLabel = showSavedPreview
    ? "Close saved Origin preview"
    : "Open saved Origin preview for comparison";
  const hasCurveBindings = (entry.figure.curves?.length ?? 0) > 0;
  const resolved = entry.datasetId != null && (!hasCurveBindings || rowResolution.sources.length > 0);
  const inner = innerTabIndex(treeItem);
  // V1: in the tree the name part is a <div> (ARIA-in-HTML bars treeitem on a
  // <button>), and the treeitem is the row wrapper that also holds the action
  // strip, so its buttons sit inside their item. Space on the row selects as
  // the button's did; Enter is the tree's. A click on an action is that
  // command only, never also the row's select/open.
  const Anchor = treeItem ? "div" : "button";
  const onAction = (e: MouseEvent): boolean => (e.target as Element).closest(".qzk-origin-figure-actions") != null;
  const treeRowProps = treeItem && {
    ...treeItem,
    "data-lib-row": page?.key ?? `origin-figure:${entry.id}`,
    // A page row stands for layer 1. `data-lib-lead` always names it (the Tree/Details switch hands that key over);
    // `data-lib-wb`, the attribute a collapsed workbook's sheet row uses, lets the lookups for layer 1's key (Show in
    // Library, closing Tiles) find this row while the page is collapsed. Expanded, layer 1 has its own row, so no alias.
    ...(page && { "data-lib-lead": `origin-figure:${entry.id}`, "data-lib-wb": page.expanded ? undefined : `origin-figure:${entry.id}` }),
    // An unresolved graph stays FOCUSABLE (U5): a disabled button can't take
    // focus, so arrows would skip it. Open is a no-op. Its state is DESCRIBED,
    // not aria-disabled: aria-disabled on the treeitem disables every
    // descendant too, so its own Recover… button read as unavailable to
    // screen readers (and to Playwright) — the one action the row offers.
    "aria-description": !resolved ? "unresolved — no matching imported book; use Recover… to choose a source" : undefined,
    onClick: (e: MouseEvent) => { if (!onAction(e)) select(); },
    onDoubleClick: (e: MouseEvent) => { if (!onAction(e)) openAndRemember(); },
    onContextMenu: select,
    onKeyDown: (e: KeyboardEvent) => { if (e.target === e.currentTarget) spaceActivates(e, select); },
  };
  // The DECODED curve count; `n_curves` is the legend-entry count, which is 0
  // for a graph with curves but no legend (audit 2026-11: "(0 curves)"). `||`,
  // not `??`: an EMPTY decoded list (`curves: []`) must fall back too.
  const n = entry.figure.curves?.length || entry.figure.n_curves;
  const fidelity = entry.figure.fidelity;
  const fidelityText = fidelity
    ? `${originFidelityStatusLabel(fidelity.status)}; missing ${fidelity.omissions.map(originFidelityLabel).join(", ")}`
    : "Fidelity not assessed";
  // Curves whose column the file records on another sheet: the binding is
  // kept, so the row is not "unresolved", but Recover is how to pick that sheet.
  const sheetNotes = entry.figure.curve_sheet_notes?.length ?? 0;
  // `.opju` curves left out (sheet not proven / not imported): Recover names each.
  const leftOut = entry.figure.stat_layer ? 0 : (entry.figure.curve_sheet_omitted?.length ?? 0); // a violin panel draws its layer
  const needsReview = sourceResolution.unresolved.length + sheetNotes + leftOut;
  const title = (page ? `${page.name}: a page of ${page.layers} layers; opening it opens them all. ` : "") + (resolved
    ? `${entry.stem} — restore axis ranges (${n} curve${plural(n)}); ${fidelityText}`
      // The worded, grouped lines live in the lazy Recover window
      // (lib/originCurveSheets.ts, lib/originCurveOmissions.ts); the row only counts them.
      + (sheetNotes ? `. ${sheetNotes} curve${plural(sheetNotes)} recorded on another sheet: see Recover` : "")
      + (leftOut ? `. ${leftOut} curve${plural(leftOut)} left out: see Recover` : "")
    : `unresolved source "${entry.figure.source_hint || "unknown"}" — no matching imported book`);
  return (
    <div className="qzk-origin-figure-row">
      <div
        className={`qzk-fig-row${treeMode ? " qzk-fig-row-tree" : ""}${selected ? " selected" : ""}${!resolved ? " unresolved" : sheetNotes ? " needs-review" : ""}`}
        style={treeMode && depth ? { paddingLeft: (page ? depth - 1 : depth) * 14 } : undefined}
        {...treeRowProps}
      >
        {page && (
          <span
            className="qzk-group-caret qzk-page-caret"
            aria-hidden="true"
            onClick={(e) => { e.stopPropagation(); page.onToggle(); }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {page.expanded ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />}
          </span>
        )}
        <Anchor
          className={`qzk-fig-item${selected ? " selected" : ""}`}
          title={title}
          style={!treeMode && depth ? { marginLeft: depth * 14 } : undefined}
          {...(treeItem ? {} : {
            "data-lib-row": `origin-figure:${entry.id}`,
            disabled: !resolved && !treeMode,
            "aria-disabled": !resolved && treeMode ? true : undefined,
            onClick: () => (treeMode ? select() : openAndRemember()),
            onDoubleClick: treeMode ? () => openAndRemember() : undefined,
            onContextMenu: treeMode ? select : undefined,
          })}
        >
          {/* Node-type glyph (UX-001), from the one shared vocabulary
           *  (UX-004) every Library view now reads. */}
          <span className="qzk-ds-icon" aria-hidden="true" title={LIBRARY_NODE_LABEL["origin-figure"]}>
            {LIBRARY_NODE_GLYPH["origin-figure"]}
          </span>
          <span className="qzk-origin-kind" title="Recovered Origin graph">Graph</span>
          <span className="qzk-fig-name">{label}</span>
          <span className="qzk-fig-meta">
            {page ? `${page.layers} layers` : entry.stem}{fidelity ? ` · ${fidelity.status === "exact" ? "=" : "≈"}` : ""}
          </span>
        </Anchor>
        <div
          className="qzk-origin-figure-actions"
          // A named group outside a tree; inside one, role=group would claim
          // to own child treeitems, which these buttons are not.
          role={treeItem ? undefined : "group"}
          aria-label={treeItem ? undefined : "Recovered graph actions"}
        >
          {resolved && <IconButton
              tabIndex={inner}
              label="Open in a new graph window"
              onClick={() => openAndRemember({ newWindow: true })}
            >
              {GLYPHS.newWindow}
            </IconButton>}
          {resolved && sourceResolution.sources.map((source) => (
            <IconButton
              key={source.datasetId}
              tabIndex={inner}
              description={`Open source workbook ${source.book}; select X/Y/error columns`}
              label={`Open source workbook ${source.book}`}
              onClick={() => void openOriginFigureSource(entry.id, source.datasetId)}
            >
              {/* This command NAMES a node kind ("open the source workbook"), so
               *  it deliberately wears that kind's mark rather than inventing one.
               *  It used to wear ▦ — which meant Folder in the very same tree
               *  (UX-004). */}
              {LIBRARY_NODE_GLYPH.workbook}
            </IconButton>
          ))}
          {/* Unresolved with nothing to recover (no decoded bindings): G stays,
              so its toast still surfaces the raw Origin source hint. */}
          {(resolved || sourceResolution.unresolved.length === 0) && <IconButton
            tabIndex={inner}
            description={sourceResolution.sources.length
              ? `Remake in Graph Builder${sourceResolution.unresolved.length ? ` (${sourceResolution.unresolved.length} unresolved binding${plural(sourceResolution.unresolved.length)})` : ""}`
              : `No decoded bindings; Origin hint: ${entry.figure.source_hint || "unknown"}`}
            label="Remake in Graph Builder"
            disabled={sourceResolution.sources.length === 0}
            onClick={() => void remakeOriginFigure(entry.id)}
          >
            G
          </IconButton>}
          {savedPreviewSrc && (
            <IconButton
              tabIndex={inner}
              label={previewActionLabel}
              aria-pressed={showSavedPreview}
              onClick={() => setShowSavedPreview((shown) => !shown)}
            >
              <Icon d={BOX_PICK} />
            </IconButton>
          )}
          {needsReview > 0 && (
            <Button size="sm" className="qzk-origin-recover-btn"
              tabIndex={inner}
              aria-label={sourceResolution.unresolved.length
                ? `Recover unresolved Origin bindings for ${label}`
                : sheetNotes
                  ? `Check curves recorded on another sheet for ${label}`
                  : `See the curves left out of ${label}`}
              title={sourceResolution.unresolved.length
                ? `Review ${sourceResolution.unresolved.length} unresolved Origin binding${plural(sourceResolution.unresolved.length)}`
                : sheetNotes
                  ? `Review ${sheetNotes} curve${plural(sheetNotes)} the file records on another sheet`
                  : `Review ${leftOut} curve${plural(leftOut)} left out of this graph`}
              onClick={() => setShowRecovery(true)}
            >
              Recover…
            </Button>
          )}
        </div>
      </div>
      {showSavedPreview && savedPreviewSrc && (
        <OriginSavedPreviewWindow
          entry={entry}
          src={savedPreviewSrc}
          onClose={() => setShowSavedPreview(false)}
        />
      )}
      {showRecovery && (
        <OriginRecoveryWindow entry={entry} onClose={() => setShowRecovery(false)} />
      )}
    </div>
  );
}
