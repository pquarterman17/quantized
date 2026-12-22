// Ratchet: DOM code asks its ELEMENT for the document and window to use.
//
// The app is going to be able to show a window in a desktop window of its own
// (plans/MULTI_WINDOW_PLAN.md): a second document in the same realm and the
// same store. A listener on the global `document`, a `ResizeObserver` made by
// the main page, an `instanceof HTMLElement` or a `window.devicePixelRatio`
// read is right for the main window and silently wrong, or a crash, for
// elements that live in the other one. `lib/ownDocument.ts` has the
// replacements. This test counts the direct uses per file and holds them:
//
//   - a file may not have MORE than its pin (a new file's pin is 0);
//   - a file with FEWER must lower its pin, and a file at 0 leaves the map,
//     so a migration can never be undone by accident (pins only move down);
//   - a use that is main-window-only on purpose says so on its own line:
//     `// own-document: main-only (reason)` (the reason is required).
//
// `lib/ownDocument.ts` is the only allowlisted file. To regenerate the numbers
// after a migration: QZ_PRINT_OWN_DOC_PINS=<file> npx vitest run src/ownDocument.ratchet.test.ts
// writes the new map to <file> (lower pins only; never raise one, use the helper instead).

import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const modules = import.meta.glob("./**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const MARKER = /own-document:\s*main-only\s*\(\S[^)]*\)/;

/** What counts, and the helper that replaces it. */
const RULES: { name: string; re: RegExp; use: string }[] = [
  {
    name: "listener on the global document/window",
    re: /\b(?:document|window)\.(?:add|remove)EventListener\b/g,
    use: "listen(ownerDoc(el) | ownerWin(el), type, fn) from lib/ownDocument.ts (returns the disposer)",
  },
  {
    name: "global document lookup",
    re: /\bdocument\.(?:activeElement|querySelector(?:All)?|getElementById|elementFromPoint|body)\b/g,
    use: "ownerDoc(el).<same member> (a portal target is ownerDoc(anchor).body)",
  },
  {
    name: "global window size",
    re: /\bwindow\.(?:innerWidth|innerHeight)\b/g,
    use: "ownerWin(el).innerWidth / innerHeight",
  },
  {
    name: "pixel ratio of the main window",
    re: /(?:\bwindow\.|(?<![.\w]))devicePixelRatio\b/g,
    use: "pxRatioOf(el) from lib/ownDocument.ts",
  },
  {
    name: "ResizeObserver of the main window",
    re: /\bnew ResizeObserver\b/g,
    use: "observeResize(el, cb) from lib/ownDocument.ts (returns the disconnect call)",
  },
  {
    name: "instanceof a DOM class of the main window",
    re: /\binstanceof\s+(?:HTML\w*Element|SVG\w*Element|Element|Node|Document|Window|\w*Event)\b/g,
    use: "isElement(x) from lib/ownDocument.ts, or x.nodeType / ownerWin(el).<Class>",
  },
  {
    name: "uPlot built against the main window",
    re: /\bnew uPlot\(/g,
    use: "the callback form, new uPlot(opts, data, (u, init) => { host.appendChild(u.root); init(); }), in the element's own window (a mountUPlot helper arrives with plans/MULTI_WINDOW_PLAN.md step 2)",
  },
];

/** Direct uses per source file, with their 1-based line numbers and rule. */
function uses(): Map<string, { line: number; rule: (typeof RULES)[number] }[]> {
  const out = new Map<string, { line: number; rule: (typeof RULES)[number] }[]>();
  for (const [path, raw] of Object.entries(modules)) {
    if (/\.test\.tsx?$|\.testkit\.tsx?$|\/test\//.test(path) || path.endsWith("/lib/ownDocument.ts")) continue;
    // Marked lines are not counted; comments are blanked but newlines kept so
    // line numbers stay true.
    const code = raw
      .split("\n")
      .map((l) => (MARKER.test(l) ? "" : l))
      .join("\n")
      .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
      .replace(/(?<!:)\/\/.*$/gm, "");
    const hits: { line: number; rule: (typeof RULES)[number] }[] = [];
    for (const rule of RULES) {
      for (const m of code.matchAll(rule.re)) {
        hits.push({ line: code.slice(0, m.index).split("\n").length, rule });
      }
    }
    if (hits.length > 0) out.set(path, hits.sort((a, b) => a.line - b.line));
  }
  return out;
}

/** Pinned legacy counts: callers not migrated yet (step 2 of the plan).
 *  ONLY EVER LOWER A NUMBER; a file at zero is deleted from the map. */
const LEGACY: Record<string, number> = {
  "./App.tsx": 2,
  "./AppOverlays.tsx": 4,
  "./CalcOnlyApp.tsx": 2,
  "./components/Inspector/PlotObjectsCard.tsx": 1,
  "./components/Inspector/useWaterfallReveal.ts": 2,
  "./components/Library/DatasetRow.tsx": 2,
  "./components/Library/Library.tsx": 1,
  "./components/Library/LibraryDetails.tsx": 2,
  "./components/Library/LibraryTree.tsx": 4,
  "./components/Library/LibraryWorkspace.tsx": 4,
  "./components/Library/OriginRecoveryWindow.tsx": 2,
  "./components/Library/OriginSavedPreviewWindow.tsx": 2,
  "./components/Library/useDetailsDragDrop.ts": 6,
  "./components/Library/useLibraryViewTransition.ts": 2,
  "./components/Library/useListVirtualization.ts": 3,
  "./components/Library/useTileVirtualization.ts": 4,
  "./components/overlays/CommandPalette.tsx": 2,
  "./components/overlays/ConfirmDialogBody.tsx": 2,
  "./components/overlays/ContextMenu.tsx": 12,
  "./components/overlays/ContextMenuBoxes.tsx": 10,
  "./components/overlays/contextMenuHelp.ts": 1,
  "./components/overlays/DefaultGraphTemplatePref.tsx": 4,
  "./components/overlays/figuredialogs/ColorGradientDialog.tsx": 1,
  "./components/overlays/figuredialogs/DiscardGuard.tsx": 1,
  "./components/overlays/figuredialogs/PopupTabs.tsx": 1,
  "./components/overlays/figuredialogs/useDialogFit.ts": 5,
  "./components/overlays/floatingX.ts": 4,
  "./components/overlays/InPlaceTextEditor.tsx": 6,
  "./components/overlays/InteractionHints.tsx": 2,
  "./components/overlays/openerCapture.ts": 4,
  "./components/overlays/ParamDialogBody.tsx": 1,
  "./components/overlays/Toaster.tsx": 6,
  "./components/overlays/TooltipBubble.tsx": 2,
  "./components/overlays/TooltipLayer.tsx": 12,
  "./components/overlays/ToolWindowFrame.tsx": 9,
  "./components/overlays/ToolWindowResizeGrip.tsx": 2,
  "./components/overlays/useDialogFocus.ts": 16,
  "./components/overlays/usePendingDialogGuard.ts": 4,
  "./components/overlays/useToolWindowDock.ts": 4,
  "./components/overlays/WhatIsThis.tsx": 3,
  "./components/primitives/IconSelect.tsx": 12,
  "./components/primitives/NumberField.tsx": 1,
  "./components/primitives/panelResize.ts": 8,
  "./components/primitives/SizeCombo.tsx": 10,
  "./components/primitives/SymbolPalette.tsx": 13,
  "./components/Shell/AppearanceMenu.tsx": 2,
  "./components/Shell/MenuBar.tsx": 2,
  "./components/Shell/PanelOverlayDismiss.tsx": 3,
  "./components/Shell/PanelStrips.tsx": 1,
  "./components/Shell/usePanelLayout.ts": 3,
  "./components/Shell/WindowFileDrop.tsx": 2,
  "./components/Stage/AxisDropZones.tsx": 1,
  "./components/Stage/breakPanelRender.ts": 1,
  "./components/Stage/facetGridRender.ts": 1,
  "./components/Stage/fitTableDrag.ts": 4,
  "./components/Stage/GraphLayerBox.tsx": 1,
  "./components/Stage/HistColumnsPicker.tsx": 1,
  "./components/Stage/InsetLayerPlot.tsx": 2,
  "./components/Stage/InsetPlot.tsx": 4,
  "./components/Stage/Map3D/Map3dCanvas.tsx": 2,
  "./components/Stage/Map3D/Map3dStageView.tsx": 2,
  "./components/Stage/Map3D/useOrbit.ts": 2,
  "./components/Stage/mapRender.ts": 1,
  "./components/Stage/MapToolbar.tsx": 4,
  "./components/Stage/MoreLegends.tsx": 5,
  "./components/Stage/objectMenusLoader.ts": 4,
  "./components/Stage/pageTitleBoxes.ts": 1,
  "./components/Stage/panelBoxSelect.ts": 4,
  "./components/Stage/PictureStage.tsx": 2,
  "./components/Stage/PlotSelectionLayer.tsx": 7,
  "./components/Stage/plotToolbarOverflow.ts": 1,
  "./components/Stage/PlotViewport.tsx": 2,
  "./components/Stage/polarLegendRoom.ts": 1,
  "./components/Stage/PolarStageCore.tsx": 1,
  "./components/Stage/radarDraw.ts": 1,
  "./components/Stage/smithDraw.ts": 1,
  "./components/Stage/spatialPanelFetch.ts": 1,
  "./components/Stage/SpatialPanelLegend.tsx": 1,
  "./components/Stage/stackPanelRender.ts": 1,
  "./components/Stage/statAxisDraw.ts": 1,
  "./components/Stage/statBarPaint.ts": 2,
  "./components/Stage/StatInsetBox.tsx": 1,
  "./components/Stage/StatNoteLayer.tsx": 1,
  "./components/Stage/StatNotices.tsx": 1,
  "./components/Stage/StatOptionField.tsx": 3,
  "./components/Stage/statRender.ts": 1,
  "./components/Stage/statTitleHit.ts": 1,
  "./components/Stage/StatTrayToggle.tsx": 1,
  "./components/Stage/statYTitleSlot.ts": 2,
  "./components/Stage/useChipsRaise.ts": 1,
  "./components/Stage/useCompactStage.ts": 1,
  "./components/Stage/useDockClearance.ts": 2,
  "./components/Stage/useDragEndReset.ts": 2,
  "./components/Stage/useHandBracketTool.tsx": 6,
  "./components/Stage/useLegendBox.ts": 4,
  "./components/Stage/useMultiPanelStage.ts": 5,
  "./components/Stage/usePlotStageActions.ts": 4,
  "./components/Stage/useToolsClearance.ts": 1,
  "./components/Stage/useTrayRowCap.ts": 1,
  "./components/Stage/worksheet/columnDrag.ts": 5,
  "./components/Stage/worksheet/HeaderEditor.tsx": 4,
  "./components/Stage/worksheet/SparkLine.tsx": 1,
  "./components/Stage/worksheet/useColResize.ts": 8,
  "./components/Stage/worksheet/useGridCursor.ts": 3,
  "./components/Stage/worksheet/useGridScroll.ts": 2,
  "./components/Stage/worksheet/useRowBand.tsx": 1,
  "./components/Stage/worksheet/worksheetToolbarOverflow.ts": 1,
  "./components/windows/FirstPlotSummary.tsx": 9,
  "./components/windows/legendPressFocus.ts": 2,
  "./components/windows/PanelCell.tsx": 1,
  "./components/windows/PanelPlotWindow.tsx": 1,
  "./components/windows/panelWindowExport.ts": 2,
  "./components/windows/usePlotWindowGesture.ts": 6,
  "./components/windows/WindowCanvas.tsx": 2,
  "./components/workshops/analysisselection/AnalysisRangeSection.tsx": 5,
  "./components/workshops/curvefit/FitParamTable.tsx": 1,
  "./components/workshops/distribution/HistogramStrip.tsx": 2,
  "./components/workshops/figurebuilder/FigureBuilderView.tsx": 3,
  "./components/workshops/figurebuilder/previewSizing.ts": 2,
  "./components/workshops/figurebuilder/usePreviewRender.ts": 1,
  "./components/workshops/graphbuilder/previewCanvas.ts": 1,
  "./components/workshops/implicitfit/EllipsePlot.tsx": 1,
  "./components/workshops/multivar/pcaScoresRender.ts": 1,
  "./components/workshops/multivar/splomRender.ts": 1,
  "./components/workshops/namedranges/openManager.tsx": 1,
  "./components/workshops/originmigration/OriginBulkRecoveryWindow.tsx": 2,
  "./components/workshops/quickconvert/useFileDrop.ts": 4,
  "./components/workshops/recipelibrary/RecipeRowActions.tsx": 2,
  "./components/workshops/recipemanager/useSavedTransforms.ts": 4,
  "./components/workshops/reflview/ReflPanel.tsx": 2,
  "./components/workshops/reflworkspace/LayerTable.tsx": 1,
  "./components/workshops/reflworkspace/usePaneBox.ts": 1,
  "./components/workshops/resultbook/useRevealAfterRun.ts": 1,
  "./components/workshops/sheetstructure/openSheetStructure.tsx": 1,
  "./components/workshops/SmallUPlot.tsx": 2,
  "./components/workshops/surfacefit/SurfaceResidualMap.tsx": 1,
  "./components/workshops/waterfall/WaterfallView.tsx": 2,
  "./components/workshops/windowlayout/FloatLayer.tsx": 3,
  "./components/workshops/windowlayout/LayoutAnnouncer.tsx": 5,
  "./components/workshops/windowlayout/layoutDrag.ts": 8,
  "./components/workshops/windowlayout/LayoutHost.tsx": 3,
  "./components/workshops/windowlayout/LayoutToolWindow.tsx": 8,
  "./components/workshops/windowlayout/useClearOfTools.ts": 1,
  "./components/workshops/windowlayout/useLayoutCommands.ts": 2,
  "./components/workshops/windowlayout/useLayoutKeyboard.ts": 6,
  "./components/workshops/windowlayout/useMoveMode.ts": 5,
  "./components/workshops/windowlayout/useNarrowTile.ts": 3,
  "./lib/annotationNoteDraw.ts": 2,
  "./lib/appShortcuts.ts": 2,
  "./lib/autoTickValues.ts": 2,
  "./lib/axisBreakNote.ts": 1,
  "./lib/axisExtras.ts": 1,
  "./lib/axisLabelsDraw.ts": 2,
  "./lib/axisLinesDraw.ts": 2,
  "./lib/axisScaleExtras.ts": 2,
  "./lib/axisStyleExtras.ts": 2,
  "./lib/axisTitleFit.ts": 1,
  "./lib/barLook.ts": 1,
  "./lib/browserLockProvider.ts": 2,
  "./lib/bubblePad.ts": 1,
  "./lib/bubbleScalePad.ts": 1,
  "./lib/categoricalTicks.ts": 2,
  "./lib/currentViewport.ts": 2,
  "./lib/deleteSelection.ts": 5,
  "./lib/diagnostics.ts": 1,
  "./lib/download.ts": 1,
  "./lib/editTargets.ts": 4,
  "./lib/escapeStack.ts": 3,
  "./lib/exportPageCommand.ts": 1,
  "./lib/fitmodels.ts": 2,
  "./lib/frameCoalesce.ts": 1,
  "./lib/lastPointerPress.ts": 1,
  "./lib/legendDrag.ts": 1,
  "./lib/legendRowGrip.ts": 4,
  "./lib/markers.ts": 1,
  "./lib/marksImpl.ts": 2,
  "./lib/modalInert.ts": 6,
  "./lib/noteFace.ts": 1,
  "./lib/noteLeader.ts": 1,
  "./lib/originKeys.ts": 1,
  "./lib/pageLabelNumbers.ts": 2,
  "./lib/pageOpenSign.ts": 1,
  "./lib/peakMarkerHit.ts": 2,
  "./lib/plotDecimate.ts": 1,
  "./lib/plotLassoMask.ts": 1,
  "./lib/plotOverlaysDraw.ts": 3,
  "./lib/plotWindows.ts": 2,
  "./lib/plotWindowsSanitize.ts": 2,
  "./lib/pointLabelsDraw.ts": 3,
  "./lib/prefsServerSync.ts": 2,
  "./lib/revealInspectorCard.ts": 1,
  "./lib/reviewColumnRoles.ts": 6,
  "./lib/scrollOutFocus.ts": 2,
  "./lib/sessionMarker.ts": 4,
  "./lib/shapeDrawGesture.ts": 4,
  "./lib/sourceWatch.ts": 1,
  "./lib/symbolDetails.ts": 1,
  "./lib/symbolPainter.ts": 1,
  "./lib/toolLoadFailure.tsx": 2,
  "./lib/toolwindow.ts": 3,
  "./lib/toolWindowPlacement.ts": 6,
  "./lib/unsavedGuard.ts": 3,
  "./lib/uplotAnchors.ts": 6,
  "./lib/uplotAnnotations.ts": 14,
  "./lib/uplotBarValues.ts": 1,
  "./lib/uplotDenseFit.ts": 3,
  "./lib/uplotDropLines.ts": 1,
  "./lib/uplotFrameVars.ts": 1,
  "./lib/uplotGadgetMarkers.ts": 1,
  "./lib/uplotGadgets.ts": 30,
  "./lib/uplotLasso.ts": 5,
  "./lib/uplotLineStyle.ts": 3,
  "./lib/uplotOpts.ts": 1,
  "./lib/uplotPixelThin.ts": 1,
  "./lib/uplotPointClip.ts": 1,
  "./lib/uplotPointerTools.ts": 16,
  "./lib/uplotPolyShapes.ts": 10,
  "./lib/uplotRangeHandles.ts": 4,
  "./lib/uplotRegionShades.ts": 5,
  "./lib/uplotRegionTools.ts": 12,
  "./lib/uplotRichLabels.ts": 5,
  "./lib/uplotScatterDraw.ts": 1,
  "./lib/uplotSeries.ts": 1,
  "./lib/uplotShapes.ts": 10,
  "./lib/uplotStackTotals.ts": 1,
  "./lib/uplotTextSymbols.ts": 1,
  "./lib/uplotTickHalo.ts": 4,
  "./lib/uplotTitleLook.ts": 4,
  "./lib/uplotTools.ts": 2,
  "./lib/uplotVectors.ts": 1,
  "./lib/windowLayout/template.ts": 1,
  "./main.tsx": 1,
  "./store/diagnostics.ts": 4,
  "./store/layoutToolActions.ts": 1,
  "./store/legendDragTargets.ts": 3,
  "./store/legendMoveDrop.ts": 4,
  "./store/prefs.ts": 1,
  "./store/sqliteQueryDialog.ts": 2,
  "./store/toolDock.ts": 3,
  "./store/windowLayout.ts": 1,
  "./store/windowLayoutActions.ts": 3,
  "./store/windowLayoutFit.ts": 1,
  "./store/windowLayoutMap.ts": 1,
  "./store/windowLayoutMoves.ts": 4,
  "./store/windowLayoutReset.ts": 1,
  "./store/windowLayoutRun.ts": 3,
  "./store/windowLayoutWorksheet.ts": 1,
  "./useGlobalShortcuts.ts": 3,
  "./useWorkspaceAutosave.ts": 6,
};

describe("own-document ratchet (plans/MULTI_WINDOW_PLAN.md)", () => {
  const found = uses();

  if (process.env.QZ_PRINT_OWN_DOC_PINS) {
    it("writes the current counts", () => {
      const lines = [...found].sort(([a], [b]) => a.localeCompare(b)).map(([p, h]) => `  ${JSON.stringify(p)}: ${h.length},`);
      writeFileSync(process.env.QZ_PRINT_OWN_DOC_PINS as string, lines.join("\n") + "\n");
    });
  }

  it("no file uses the global document or window more than its pin", () => {
    const over = [...found]
      .filter(([p, h]) => h.length > (LEGACY[p] ?? 0))
      .map(([p, h]) => {
        const lines = h.map((x) => `    line ${x.line}: ${x.rule.name}. Use ${x.rule.use}`).join("\n");
        return `${p}: ${h.length} direct uses, pinned ${LEGACY[p] ?? 0}\n${lines}`;
      });
    expect(
      over,
      "A window can be shown in a second desktop window, so DOM code must use the document/window/observer of ITS OWN element. Use the helper named on each line (lib/ownDocument.ts). If the use really is for the main window only, put `// own-document: main-only (reason)` on that line.",
    ).toEqual([]);
  });

  it("every pin matches the file: lowered when a file got better, deleted at zero", () => {
    const stale = Object.entries(LEGACY)
      .filter(([p, pin]) => (found.get(p)?.length ?? 0) < pin)
      .map(([p, pin]) => `${p}: pinned ${pin}, now ${found.get(p)?.length ?? 0}`);
    expect(stale, "Lower these pins to the new count (delete the entry at 0) so the gain cannot be undone.").toEqual([]);
  });

  it("is not vacuous: the scan sees the known legacy files and the helper has no pin", () => {
    expect(found.size).toBeGreaterThan(100);
    expect(Object.keys(LEGACY).some((p) => p.endsWith("/lib/ownDocument.ts"))).toBe(false);
    for (const p of Object.keys(LEGACY)) expect(Object.keys(modules), p).toContain(p);
  });
});
