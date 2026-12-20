// Figure page composer workshop (GOTO #4) — view. A draggable ToolWindow:
// page options on the left (name / format / style preset / DPI / panel-label
// format + position / grid size), the panel sources next to them (open plot
// windows, saved Publication figures, and — F3.3 — saved Editable figures
// picked directly, drag onto a slot or click to assign), and the slot grid +
// server-rendered low-DPI preview on the right. Thin: all state + the
// preview/export/save wiring live in useFigurePage.
//
// F3.3: Save/Save As write the page into the Library's saved-pages
// collection (see Library/PagesSection.tsx for reopen/rename/duplicate/
// delete); the title shows the saved name + a "•" dirty cue once anything is
// worth saving, and closing a page that was SAVED then edited confirms
// before discarding (a fresh, never-saved page still discards plainly, per
// the note below).
//
// F3.4: panels are now directly editable — SlotGrid owns the double-click/
// context-menu/keyboard wiring (see its own header + panelMenu.ts); this
// view only forwards the per-index callbacks useFigurePage exposes.
//
// F3.5 "complete layout controls": a new Layout block (row/col gap, link X/Y
// axes, align labels, resize mode — see lib/pageDocument.ts's
// PageLayoutSettings doc for what each does) sits beside the grid-size
// field; SlotGrid gets the same manual-rearrangement wiring (drag a filled
// tile, or Shift+Arrow) it uses for its own double-click/context-menu paths.
//
// F3.6 "export from PageDocument": a Copy button sits beside Export — 300-DPI
// PNG straight to the Office clipboard (A7 convention, matching the Stage
// plot toolbar's single-figure "Copy figure"), rendered through the SAME
// buildSpec the preview and file export already share (see
// usePagePreviewExport.ts). File export stays vector-by-default (PDF) per
// the repo's export convention; Copy is always a raster (Office pastes
// vector figures poorly), same tradeoff the single-figure copy makes.

import { useId } from "react";
import ToolWindow from "../../overlays/ToolWindow";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { Button, Select } from "../../primitives";
import RichLabelInput from "../../primitives/RichLabelInput";
import { GREYSCALE_FIELD } from "../../../lib/exportFigureCommand";
import { PAGE_LABEL_FORMATS, PAGE_LABEL_POSITIONS } from "../../../lib/figurepage";
import { PAGE_RESIZE_MODES } from "../../../lib/pageDocument";
import { hasPinned, isPinned, pageSizeIn, slotRect } from "../../../lib/pageFreePlace";
import { useApp } from "../../../store/useApp";
import { FIGURE_FORMATS } from "../figurebuilder/useFigureBuilder";
import { presetPageOptions } from "../../../lib/figurePresets";
import SlotGrid from "./SlotGrid";
import { DatasetSourceList, SourceList } from "./SourceLists";
import { PageBlockSources, SlotSpanFields } from "./PageBlockSources";
import { isOutOfDate } from "../../../lib/pageBlock";
import { slotBlock } from "../../../lib/pageBlockSlots";
import { slotBlockStatus } from "../../../store/pageTableLayers";
import StatSlotProbes from "./StatSlotProbes";
import { useFigurePage } from "./useFigurePage";
import FreeCanvas from "./FreeCanvas";
import PanelPinLinkFields from "./PanelPinLinkFields";
import { PlacementSelect, RectFields } from "./FreePlacementFields";
import { pageUndoKeyHandlers } from "./usePageUndoKeys";

/** null (auto) <-> the NumberField's blank-string convention. */
function gapFieldValue(v: number | null | undefined): string {
  return v === null || v === undefined ? "" : String(v); // never the text "undefined"
}
function parseGapField(v: string): number | null {
  const trimmed = v.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export default function FigurePageView() {
  const setOpen = useApp((s) => s.setFigurePageOpen);
  const p = useFigurePage();
  const uid = useId();
  const fid = (k: string) => `${uid}-${k}`;
  const selIdx = p.selected;
  const sel = selIdx !== null ? p.slots[selIdx] : null;
  const free = p.layout.placement === "free";
  const placed = hasPinned(p.slots, free); // free, or at least one panel pinned: the page is drawn to scale as well
  const pageSize = placed ? pageSizeIn(p.style, p.rows) : null;
  const selPinned = !!sel && isPinned(sel, free);
  useApp((s) => s.datasets); // a map block's status follows its worksheet's content
  useApp((s) => s.layers); // a table block's status follows its source layer
  useApp((s) => s.analysisResults); // a result chart's status follows its saved result

  const requestClose = () => {
    void p.requestClose().then((ok) => {
      if (ok) setOpen(false);
    });
  };

  return (
    <ToolWindow
      id="figurepage"
      title={`Multi-panel export — ${p.name}${p.dirty ? " •" : ""}`}
      width={840}
      onClose={requestClose}
    >
      <div style={{ display: "flex", gap: 12 }} {...pageUndoKeyHandlers()}>
        {/* Page options */}
        <div style={{ width: 170, display: "flex", flexDirection: "column", gap: 6 }}>
          <label className="qzk-field-lbl" htmlFor={fid("name")}>Page name</label>
          <NumberField id={fid("name")} numeric={false} value={p.name} onChange={p.setName} style={{ width: "100%" }} title={p.name} />
          <div style={{ display: "flex", gap: 6 }}>
            <Button onClick={p.save} title="Save (updates this page if already saved)">
              Save
            </Button>
            <Button onClick={() => void p.saveAs()} title="Save as a new named page">
              Save As…
            </Button>
          </div>
          {p.unresolvedSlots.length > 0 ? (
            <div
              role="note"
              className="qzk-helptext qzk-msg"
              style={{ color: "var(--text-dim)" }}
              title={p.unresolvedSlots.join("\n")}
            >
              Export works now. To save this page, first save {p.unresolvedSlots.length === 1 ? "1 plot" : `${p.unresolvedSlots.length} plots`}{" "}
              as editable figures (its title-bar Save button; hover for which).
            </div>
          ) : (
            !p.everSaved && (
              <div role="note" className="qzk-helptext qzk-msg" style={{ color: "var(--text-dim)" }}>
                Not yet saved as a page. The draft is kept in the project file while this window is open; closing the window asks first, then discards it.
              </div>
            )
          )}
          <label className="qzk-field-lbl" htmlFor={fid("rows")}>Grid (rows × cols)</label>
          <div style={{ display: "flex", gap: 6 }}>
            <NumberField id={fid("rows")} value={p.rows} onChange={(v) => p.setGrid(Number(v) || 1, p.cols)} width={60} />
            <NumberField aria-label="Grid columns" value={p.cols} onChange={(v) => p.setGrid(p.rows, Number(v) || 1)} width={60} />
          </div>
          <label className="qzk-field-lbl" htmlFor={fid("rgap")}>Row / col gap</label>
          <div style={{ display: "flex", gap: 6 }}>
            <NumberField
              id={fid("rgap")}
              value={gapFieldValue(p.layout.rowGap)}
              placeholder="auto"
              onChange={(v) => p.setLayout({ rowGap: parseGapField(v) })}
              width={60}
            />
            <NumberField
              aria-label="Column gap"
              value={gapFieldValue(p.layout.colGap)}
              placeholder="auto"
              onChange={(v) => p.setLayout({ colGap: parseGapField(v) })}
              width={60}
            />
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <Checkbox checked={p.layout.linkX} onChange={(v) => p.setLayout({ linkX: v })}>
              Link X
            </Checkbox>
            <Checkbox checked={p.layout.linkY} onChange={(v) => p.setLayout({ linkY: v })}>
              Link Y
            </Checkbox>
          </div>
          {(p.layout.linkX || p.layout.linkY) && p.linkNote && (
            <div className="qzk-helptext" role="note" style={{ color: "var(--text-faint)" }}>
              {p.linkNote}
            </div>
          )}
          <Checkbox checked={p.layout.alignLabels} onChange={(v) => p.setLayout({ alignLabels: v })}>
            Align labels
          </Checkbox>
          <Checkbox
            checked={!!p.layout.sharedAxes}
            disabled={free || !(p.layout.linkX || p.layout.linkY)}
            title="With Link X / Link Y on, only the outer panels keep their tick numbers and axis titles"
            onChange={(v) => p.setLayout({ sharedAxes: v ? true : undefined })}
          >
            Shared axes
          </Checkbox>
          <Checkbox
            checked={!!p.layout.pageLegend}
            disabled={free || p.layout.resizeMode !== "constrained"}
            title="One legend below the page, in place of each panel's own (grid placement, constrained resize)"
            onChange={(v) => p.setLayout({ pageLegend: v ? true : undefined })}
          >
            Page legend
          </Checkbox>
          <label className="qzk-field-lbl" htmlFor={fid("resize")}>Resize mode</label>
          <Select
            id={fid("resize")}
            options={PAGE_RESIZE_MODES.map((v) => ({ value: v, label: v }))}
            value={p.layout.resizeMode}
            onChange={(e) => p.setLayout({ resizeMode: e.target.value as typeof p.layout.resizeMode })}
          />
          <label className="qzk-field-lbl" htmlFor={fid("placement")}>Placement</label>
          <PlacementSelect id={fid("placement")} value={p.layout.placement ?? "grid"} onChange={p.setPlacement} />
          <label className="qzk-field-lbl" htmlFor={fid("lblfmt")}>Panel labels</label>
          <div style={{ display: "flex", gap: 6 }}>
            <Select
              id={fid("lblfmt")}
              options={PAGE_LABEL_FORMATS.map((v) => ({ value: v, label: v }))}
              value={p.labelFormat}
              onChange={(e) => p.setLabelFormat(e.target.value as typeof p.labelFormat)}
            />
            <Select
              aria-label="Panel label position"
              options={PAGE_LABEL_POSITIONS.map((v) => ({ value: v, label: v }))}
              value={p.labelPos}
              onChange={(e) => p.setLabelPos(e.target.value as typeof p.labelPos)}
            />
          </div>
          <label className="qzk-field-lbl" htmlFor={fid("style")}>Style</label>
          <Select
            id={fid("style")}
            options={presetPageOptions(p.style, p.rows)}
            value={p.style}
            onChange={(e) => p.setStyle(e.target.value)}
          />
          <label className="qzk-field-lbl" htmlFor={fid("fmt")}>Format</label>
          <Select
            id={fid("fmt")}
            options={FIGURE_FORMATS.map((v) => ({ value: v, label: v.toUpperCase() }))}
            value={p.fmt}
            onChange={(e) => p.setFmt(e.target.value)}
          />
          <label className="qzk-field-lbl" htmlFor={fid("dpi")}>DPI (raster)</label>
          <NumberField id={fid("dpi")} value={p.dpi} onChange={(v) => p.setDpi(Number(v) || 300)} width={90} />
          {/* P3.3: page-wide print-safe output — one page setting applied to
              every panel, and to the PREVIEW as well as the export/copy, so
              what is on screen is what is exported (usePagePreviewExport).
              Label reused from GREYSCALE_FIELD (lib/exportFigureCommand.ts)
              so it can't drift from the single-figure/spatial-page dialogs;
              the HINT is deliberately its own text, not that field's — the
              single-figure hint says "the on-screen plot stays coloured",
              which is false here: this composer's preview is itself a
              server render, so ticking it turns the preview grey too. */}
          <Checkbox
            checked={p.greyscale}
            onChange={p.setGreyscale}
            title="The preview above, and every export or copy of this page, render in grayscale — not just the saved file"
          >
            {GREYSCALE_FIELD.label}
          </Checkbox>

          {/* Per-panel overrides for the selected slot */}
          {sel?.source && selIdx !== null && (
            <>
              <label className="qzk-field-lbl" style={{ marginTop: 6 }} htmlFor={fid("panel")}>
                Panel {p.labels[selIdx] || "(selected)"}
              </label>
              <NumberField
                id={fid("panel")}
                numeric={false}
                width={120}
                value={sel.label ?? ""}
                placeholder="label (auto)"
                onChange={(v) => p.setSlotLabel(selIdx, v.trim() === "" ? null : v)}
              />
              {/* Rich-text (GOTO #5): $...$ math renders in the export. */}
              <RichLabelInput
                live
                name="Panel title"
                value={sel.title ?? ""}
                placeholder="title (from source)"
                onCommit={(v) => p.setSlotTitle(selIdx, v.trim() === "" ? null : v)}
              />
            </>
          )}

          {sel?.source && selIdx !== null && (
            <PanelPinLinkFields
              index={selIdx} panels={p.slots.filter((sl) => sl.source).length} pinned={selPinned} free={free} linkX={sel.linkX} linkY={sel.linkY}
              pageLinkX={p.layout.linkX} pageLinkY={p.layout.linkY} onPin={(on) => p.setSlotPinned(selIdx, on)} onLink={(axis, g) => p.setSlotLink(selIdx, axis, g)}
            />
          )}
          {selPinned && sel?.source && selIdx !== null && (
            <RectFields index={selIdx} rect={slotRect(sel, selIdx, p.rows, p.cols)} own={!!sel.rect} onRect={(r, key) => p.setSlotRect(selIdx, r, key)} />
          )}
          {!selPinned && sel?.source && selIdx !== null && (
            <SlotSpanFields index={selIdx} span={sel.span} status={slotBlockStatus(sel)} block={slotBlock(sel)} blocks={p.blocks} />
          )}

          <div className="qzk-win-actions" style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <Button variant="primary" onClick={() => void p.exportNow()}>
              Export {p.fmt.toUpperCase()}
            </Button>
            <Button onClick={() => void p.copyNow()} title="Copy a 300 DPI image of this page for Office (plus vector SVG where the browser allows)">
              Copy
            </Button>
          </div>
        </div>

        {/* Panel sources */}
        <div style={{ width: 190, display: "flex", flexDirection: "column", gap: 4 }}>
          <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
            Click sources in order to fill the page. Library &#8250; Panel: side by side only
            arranges windows on screen; this dialog builds the labelled (a)/(b) export page.
          </div>
          <SourceList heading="Plot windows" sources={p.windowSources} onPick={p.assignToNext} />
          <Button onClick={p.addPlotAgain} disabled={!p.canAddPlotAgain} title="A second panel from the same file: copies the selected panel's plot window (its view, not its data) into the next slot">
            Add this plot again
          </Button>
          <div style={{ height: 4 }} />
          <DatasetSourceList sources={p.datasetSources} onPick={p.assignDataset} />
          <div style={{ height: 4 }} />
          <SourceList heading="Editable figures" sources={p.figureSources} onPick={p.assignToNext} />
          <div style={{ height: 4 }} />
          <SourceList heading="Publication figures" sources={p.docSources} onPick={p.assignToNext} />
          <div style={{ height: 4 }} />
          <PageBlockSources onAdd={p.blocks.addBlock} />
        </div>

        {/* Slot grid + preview */}
        {/* Sticky and top-aligned: beside the tall options column this column used to stretch to ITS height, which sent the
            preview below the fold; now the grid and the preview stay together in view while the options scroll. */}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8, alignSelf: "flex-start", position: "sticky", top: 0 }}>
          <SlotGrid
            rows={p.rows}
            cols={p.cols}
            slots={p.slots}
            labels={p.labels}
            statuses={p.sourceStatuses}
            selected={p.selected}
            onSelect={p.setSelected}
            onClear={p.clear}
            onDropSource={p.assign}
            onDropDataset={(i, id) => void p.assignDatasetTo(i, id)}
            pendingSlot={p.pendingSlot}
            onMoveSlot={p.moveSlot}
            onEdit={p.editSlot}
            onSaveAsFigure={p.saveSlotAsFigure}
            onPromote={p.promoteSlot}
            onDuplicateForPage={p.duplicateForPage}
            outOfDate={p.slots.map((sl) => isOutOfDate(slotBlockStatus(sl)))}
          />
          {placed && (
            pageSize ? (
              <FreeCanvas rows={p.rows} cols={p.cols} slots={p.slots} labels={p.labels} selected={p.selected} free={free} aspect={pageSize[0] / pageSize[1]} onSelect={p.setSelected} onRect={p.setSlotRect} />
            ) : (
              <div role="note" className="qzk-helptext" style={{ color: "var(--danger)" }}>The {p.style} style has no page size to place panels on.</div>
            )
          )}
          {p.placementIssue && <div role="alert" className="qzk-helptext" style={{ color: "var(--danger)" }}>{p.placementIssue}</div>}
          {!p.error && p.renderNotes.length > 0 && ( // what the render had to do to fit the text, or could not fix: the same list the export toasts
            <ul role="note" data-testid="figurepage-render-notes" className="qzk-helptext" style={{ color: "var(--warning, var(--text-faint))", margin: 0, paddingLeft: 16 }}>
              {p.renderNotes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          )}
          <div
            data-testid="figurepage-preview"
            style={{
              flex: 1,
              minHeight: 200,
              display: "grid",
              placeItems: "center",
              background: "var(--surface-1)",
              borderRadius: 6,
              padding: 8,
            }}
          >
            {p.error ? (
              <div className="qzk-ds-meta" style={{ color: "var(--danger)" }}>
                {p.error}
              </div>
            ) : p.preview ? (
              <img
                src={p.preview}
                alt="figure page preview"
                style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 3 }}
              />
            ) : (
              <div className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
                {p.busy ? "rendering…" : "assign plots to grid slots to preview the page"}
              </div>
            )}
          </div>
        </div>
      </div>
      <StatSlotProbes found={p.statSlots ?? []} />
    </ToolWindow>
  );
}
