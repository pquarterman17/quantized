// Figure Page composer: the ONE spec-derivation path (`buildSpec`) plus its
// three consumers — the debounced low-DPI preview, file export, and (F3.6)
// clipboard copy. Extracted out of useFigurePage.ts (FIGURE_AUTHORING_
// WORKFLOW_PLAN F3.6 size discipline: the hook was already at 483/500,
// flagged by F3.5's log as the closest it had been to the habit ceiling —
// mirrors the F3.4 precedent of extracting a cohesive slice rather than
// letting the file re-grow past it).
//
// `buildSpec` is deliberately the ONLY place that turns `slots` into a
// `FigurePageSpec` (sans fmt/dpi — each consumer below picks its own): the
// preview effect, `exportNow`, and the new `copyNow` all call it, so there is
// exactly one panel-resolution path for "preview vs file export vs clipboard
// copy" to ever drift apart on — see panelResolve.ts's module header for the
// window-panel fidelity fix (F3.6) that this unification actually surfaced.
import { exportPrefsSlot } from "../../../lib/exportPrefs";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import { exportFigurePage, renderFigurePageBlob, type FigurePageSpec, type PagePanelSpec } from "../../../lib/api";
import { clipboardImageSupported } from "../../../lib/clipboard";
import { COPY_SVG_MAX_POINTS, copySvgWanted, pagePointCount } from "../../../lib/copySvgBudget";
import { copyFigureNative, describeCopiedFormats, nativeClipboardReady } from "../../../lib/desktopClipboard";
import { chooseExcludedRows, pageExcludedChoiceMatters } from "../../../lib/excludedRowsChoice";
import { ghosterFor } from "../../../lib/excludedRowsExport";
import type { ExcludedRowsGhoster } from "../../../lib/figureSpec";
import type { PageLabelFormat, PageLabelPosition } from "../../../lib/figurepage";
import { filledCount, type PageSlot } from "../../../lib/figurepageActions";
import type { PageLayoutSettings } from "../../../lib/pageDocument";
import { copyOfficeGraphicFormats } from "../../../lib/officeClipboard";
import { freePlacementIssue, hasPinned, pageSizeIn, panelPlaceFields } from "../../../lib/pageFreePlace";
import { withPageGreyscale } from "../../../lib/pageGreyscale";
import { withLinksByQuantity } from "../../../lib/pageLinkByQuantity";
import { runCancellable } from "../../../store/pendingOpActions";
import { toast } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { blockSlotPanel } from "../../../lib/pageBlockSlots";
import { panelFigure, panelRenderInputs } from "./panelResolve";
import { statDocumentOf, statPagePanel } from "../../../lib/figurePageStatSlots";

const PREVIEW_DPI = 90; // screen-resolution page preview; export/copy use the chosen DPI
/** A7 "Office clipboard" convention: 300 DPI is the same publication floor
 *  the single-figure "Copy figure" command uses (copyFigureCommand.ts's
 *  COPY_FIGURE_DPI) — a copied page matches a copied single figure. */
export const COPY_PAGE_DPI = 300;

/** Blob -> data: URL (FileReader, jsdom-safe — no URL.createObjectURL). */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("preview read failed"));
    r.readAsDataURL(blob);
  });
}

/** The page-level fields `buildSpec` needs beyond `slots` — exactly the
 *  session draft's geometry/output/layout, threaded in rather than read from
 *  a shared draft object so this hook stays decoupled from useFigurePage's
 *  own state shape. */
export interface PagePreviewExportOutput {
  rows: number;
  cols: number;
  style: string;
  labelFormat: PageLabelFormat;
  labelPos: PageLabelPosition;
  layout: PageLayoutSettings;
  fmt: string;
  dpi: number;
  /** P3.3 page-wide print-safe output. Applied inside `buildSpec` below, so
   *  it reaches the PREVIEW and the clipboard copy as well as the file
   *  export — the composer's preview is the same server route, and a
   *  what-you-see-is-what-you-export preview is the whole point of showing
   *  one. Off/absent leaves the request byte-identical (see
   *  lib/pageGreyscale.ts). */
  greyscale: boolean;
}

export function usePagePreviewExport(slots: PageSlot[], output: PagePreviewExportOutput) {
  const setStatus = useApp((s) => s.setStatus);
  // F4.2c (a): the preview draws excluded rows the way the app does, and an
  // export/copy asks (pre-selected to this) whenever the page has any.
  const excludedDisplay = useApp((s) => s.excludedDisplay);
  const { rows, cols, style, labelFormat, labelPos, layout, fmt, dpi, greyscale } = output;

  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const [renderNotes, setRenderNotes] = useState<string[]>([]); // what the preview render could not honour (text off or on text)
  const [busy, setBusy] = useState(false);

  // #8g: the store state the assigned panels render from (see
  // panelRenderInputs) — useShallow keeps the reference stable until one of
  // those inputs actually changes, so it can key the preview effect below.
  exportPrefsSlot.use(); // "Peak markers" is not store state: re-read the inputs when it changes
  const renderInputs = useApp(useShallow((s) => panelRenderInputs(slots, s)));
  // A statistics panel of the focused window also draws its live picks and marks, which no document holds yet.
  const onFocused = (s: { focusedWindowId: string | null }) => slots.some((x) => x.source?.kind === "window" && x.source.id === s.focusedWindowId);
  const statPicks = useApp((s) => (onFocused(s) ? s.statPicks : null));
  const statMarks = useApp((s) => (onFocused(s) ? s.statMarks : null));

  /** The page spec (sans format/dpi — each consumer below chooses its own).
   *  null when nothing is assigned or nothing can render anymore. The ONE
   *  spec-derivation path (F3.6) — see the module header. */
  async function buildSpec(greyExcluded?: ExcludedRowsGhoster, live: () => boolean = () => true): Promise<FigurePageSpec | null> {
    const refuse = (message: string): void => { if (live()) setError(message); }; // a replaced preview build says nothing
    if (filledCount(slots) === 0) return null;
    const panels: PagePanelSpec[] = [];
    // Free placement: each panel at its own rect, the page at the size the window draws (lib/pageFreePlace.ts)
    const free = layout.placement === "free";
    const pinning = hasPinned(slots, free); // some panels (or all) at a rect of their own: the page has a size the window draws
    const size = pinning ? pageSizeIn(style, rows) : null;
    if (pinning) {
      const issue = size ? freePlacementIssue(slots, rows, cols, free) : `the "${style}" style has no page size to place panels on`;
      if (issue) {
        refuse(issue);
        return null;
      }
    }
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot.source) continue;
      const place = panelPlaceFields(slot, i, rows, cols, free);
      if (slot.source.kind === "block") {
        // A snapshot block (picture / values table): its content rides the page, never looked up
        const block = blockSlotPanel(slot);
        if (!block) {
          refuse(`slot ${i + 1}: block "${slot.source.name}" cannot be read - clear it`);
          return null;
        }
        panels.push({ ...block, ...place, ...(slot.label !== null ? { label: slot.label } : {}), ...(slot.title !== null ? { title: slot.title } : {}) });
        continue;
      }
      // A statistics figure is drawn by the Stat stage's own pipeline (statSlots.ts), never as an XY plot of its sheet
      const statDoc = statDocumentOf(slot.source);
      const stat = statDoc ? await statPagePanel(i, statDoc) : null;
      if (stat && "refusal" in stat) {
        refuse(`slot ${i + 1}: "${slot.source.name}" ${stat.refusal}`);
        return null;
      }
      const figure = stat ? stat.panel.figure : await panelFigure(slot.source, greyExcluded);
      if (!figure) {
        // A dead source (window closed, dataset gone) must FAIL the build,
        // not silently drop the panel and re-letter the rest (review
        // 2026-07-11: export no longer matched the last-rendered preview).
        refuse(`slot ${i + 1}: source "${slot.source.name}" no longer exists - clear or reassign it`);
        return null;
      }
      panels.push({
        figure,
        ...(stat ? { stat: stat.panel.stat } : {}),
        ...place,
        ...(slot.label !== null ? { label: slot.label } : {}),
        ...(slot.title !== null ? { title: slot.title } : {}),
      });
    }
    if (panels.length === 0) return null;
    // P3.3: greyscale is applied HERE, on the one shared derivation, so the
    // preview, the file export and the clipboard copy can never disagree
    // about whether this page is print-safe.
    const built = withPageGreyscale(
      {
        rows,
        cols,
        panels,
        style,
        label_format: labelFormat,
        label_pos: labelPos,
        row_gap: layout.rowGap,
        col_gap: layout.colGap,
        link_x: layout.linkX,
        link_y: layout.linkY,
        align_labels: layout.alignLabels,
        ...(layout.sharedAxes ? { shared_axes: true } : {}),
        ...(layout.pageLegend ? { page_legend: true } : {}),
        resize_mode: layout.resizeMode,
        ...(size ? { width_in: size[0], height_in: size[1] } : {}),
      },
      greyscale,
    );
    // Page-wide Link X / Link Y join only panels showing the same quantity (lib/pageLinkByQuantity.ts); the rest are named
    const linked = withLinksByQuantity(built);
    if (live()) setLinkNote(linked.notes.length ? linked.notes.join(" ") : null);
    return linked.spec;
  }

  // Debounced low-DPI PNG preview — re-renders on any page-shape change AND
  // when the store state an assigned panel renders from changes underneath
  // it (#8g — renderInputs), so the preview never goes silently stale.
  useEffect(() => {
    let cancelled = false;
    if (filledCount(slots) === 0) {
      setPreview(null);
      setError(null);
      setBusy(false);
      return;
    }
    setBusy(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const spec = await buildSpec(ghosterFor(excludedDisplay), () => !cancelled);
          if (cancelled) return;
          if (!spec) {
            // F3.2: past the filledCount===0 guard above, buildSpec() can
            // only return null because it hit a dead source and already
            // called setError() with the specific "slot N: ... no longer
            // exists" message — do NOT clear it here. This branch used to
            // unconditionally setError(null) right after buildSpec set it,
            // so a missing panel silently fell back to the plain "assign
            // plots to grid slots" empty-state text with no explanation
            // (exactly the "render a hole without explanation" failure mode
            // F3.2 rules out). Only clear preview; leave the message intact.
            setPreview(null);
            return;
          }
          let notes: string[] = [];
          const blob = await renderFigurePageBlob({ ...spec, fmt: "png", dpi: PREVIEW_DPI }, undefined, (n) => { notes = n; });
          const url = await blobToDataUrl(blob);
          if (!cancelled) {
            setPreview(url);
            setRenderNotes(notes);
            setError(null);
          }
        } catch (e) {
          if (!cancelled) setError(e instanceof Error ? e.message : "preview failed");
        } finally {
          if (!cancelled) setBusy(false);
        }
      })();
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // buildSpec reads slots/rows/cols/style/labels/layout from local state
    // plus the panels' windows/datasets/docs THROUGH the store — renderInputs
    // is the fingerprint of exactly those store reads (#8g); the 400 ms
    // debounce absorbs any churn while they settle. F3.5: `layout` joins the
    // dep list so a gap/link/align/resize-mode change refreshes the preview
    // the same way a style/label change already does. P3.3: `greyscale` joins
    // it for the same reason — the preview must show the print-safe page the
    // export will produce, not the coloured one it came from.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildSpec is new each render; what it reads is listed or in renderInputs
  }, [slots, rows, cols, style, labelFormat, labelPos, layout, greyscale, excludedDisplay, renderInputs, statPicks, statMarks]);

  /** Export/copy's spec: the F4.2c (a) question first when a panel has
   *  excluded rows. `undefined` = the user dismissed it (the caller stops). */
  async function pickSpec(): Promise<FigurePageSpec | null | undefined> {
    const picked = await chooseExcludedRows(buildSpec, pageExcludedChoiceMatters, excludedDisplay);
    return picked ? picked.value : undefined;
  }

  async function exportNow(): Promise<void> {
    try {
      // F3.2: distinguish "nothing assigned" from "something is assigned but
      // can't render" BEFORE calling buildSpec — it used to report the same
      // "assign at least one panel" message for both, which is actively
      // misleading when panels ARE assigned and one has simply gone missing
      // (window closed / figure deleted since it was dropped onto the grid).
      if (filledCount(slots) === 0) {
        setStatus("assign at least one panel to export a figure page");
        return;
      }
      // P3.4: a StatusBar op with a Cancel that aborts the render request; a
      // cancelled export saves no file and raises no error.
      const done = await runCancellable("Exporting figure page…", async (signal) => {
        const spec = await pickSpec();
        if (spec === undefined) return "dismissed" as const;
        if (!spec) return false;
        signal.throwIfAborted();
        await exportFigurePage({ ...spec, fmt, dpi }, signal);
        return true;
      });
      if (!done || done.value === "dismissed") {
        setStatus("export cancelled");
        return;
      }
      if (!done.value) {
        // buildSpec() already set the specific `error` state (visible in the
        // preview pane); mirror it on the status bar too so Export's failure
        // reads the same as the preview's, not a generic non-sequitur.
        setStatus("cannot export: a panel's source is missing - see the highlighted slot, then clear or reassign it", "danger");
        return;
      }
      setStatus(`exported figure_page.${fmt}`);
    } catch (e) {
      setStatus(`export failed: ${e instanceof Error ? e.message : "error"}`, "danger");
    }
  }

  /** F3.6 "clipboard copy for pages" (A7 convention): the 300-DPI PNG, an
   *  HTML `<img>` of that same PNG, and (only where the browser advertises
   *  raw SVG and the page is under lib/copySvgBudget.ts's point budget) a
   *  text-as-paths SVG go to the clipboard through the SAME `buildSpec`
   *  preview/export share — never a third ad-hoc render path. Mirrors
   *  copyFigureCommand.ts's gesture-preserving pattern: check capability
   *  BEFORE any async work (a render on a browser that can't accept it would
   *  be pure waste), then hand the PENDING renders to `copyOfficeGraphicAsync`
   *  (lib/officeClipboard.ts) rather than awaiting first, so the write stays
   *  inside the originating click.
   *
   *  gap-4 G14: under the Windows desktop shell with the native clipboard on
   *  (startup-cached, read synchronously here) the same renders go through
   *  lib/desktopClipboard.ts instead, and either way the status names the
   *  format that landed ("vector" only when an SVG did). */
  async function copyNow(): Promise<void> {
    const native = nativeClipboardReady();
    if (!native && !clipboardImageSupported()) {
      const msg = "clipboard image unavailable - use Export";
      setStatus(msg);
      toast(msg, "danger");
      return;
    }
    if (filledCount(slots) === 0) {
      setStatus("assign at least one panel to copy a figure page");
      return;
    }
    const spec = await pickSpec();
    if (spec === undefined) {
      setStatus("copy cancelled");
      return;
    }
    if (!spec) {
      setStatus("cannot copy: a panel's source is missing - see the highlighted slot, then clear or reassign it", "danger");
      return;
    }
    setStatus("rendering figure page for the clipboard…");
    // P3.4: cancellable like Export. copyOfficeGraphicAsync reports aborted renders
    // as `false`, so a refusal only counts when the signal was not aborted.
    // A Cancel that lands after the clipboard write went through cannot undo
    // it, and is reported as the copy it was (lib/exportActive.ts's rule).
    let failure = "clipboard write refused";
    const done = await runCancellable("Copying figure page…", async (signal) => {
      // PNG requested first: it is the mandatory representation, and the
      // backend serializes renders (one render lock), so the optional SVG
      // should not delay it.
      const png = renderFigurePageBlob({ ...spec, fmt: "png", dpi: COPY_PAGE_DPI }, signal);
      const points = pagePointCount(spec);
      const svgWanted = native ? points <= COPY_SVG_MAX_POINTS : copySvgWanted(points);
      const svg = svgWanted ? renderFigurePageBlob({ ...spec, fmt: "svg", svg_text_as_paths: true }, signal) : null;
      if (native) {
        try {
          return describeCopiedFormats(await copyFigureNative(png, svg, signal));
        } catch (e) {
          signal.throwIfAborted();
          failure = `copy failed: ${e instanceof Error ? e.message : "error"}`;
          return null;
        }
      }
      const formats = await copyOfficeGraphicFormats(
        { png, svg, pngDpi: COPY_PAGE_DPI, alt: "Quantized figure page" },
        signal,
      );
      if (!formats) signal.throwIfAborted();
      return formats ? describeCopiedFormats(formats) : null;
    });
    if (!done) {
      setStatus("copy cancelled");
      return;
    }
    setStatus(done.value ? `figure page copied to clipboard ${done.value}` : failure);
    if (!done.value) toast(failure, "danger");
  }

  return { preview, error, linkNote, renderNotes, busy, buildSpec, exportNow, copyNow };
}
