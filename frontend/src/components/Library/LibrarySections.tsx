// The Library panel's flat section cluster, lifted out of Library.tsx (which
// sits against the 400-line component ceiling) and, since every one of these
// sections is chunk-deferred, the single LOADER module for that seam family.
//
// Sections whose items are now tree children (workbook worksheets, figures,
// pages, reports) hide while the tree renders — and hide during search too
// (PR D2: the results surface covers every kind WITH the query applied; the
// sections were unfiltered). The true-empty state is the only remaining
// flat-section surface.
//
// Bundle diet slice 4 (plans/BUNDLE_HEADROOM.md): every section below already
// rendered `null` until its own store collection was non-empty, and a FRESH
// project's collections are all empty — so on the default first paint their
// bodies were dead weight in the entry chunk. Each is now `lazy()` behind the
// SAME emptiness test the section applies internally, so its chunk is
// requested strictly after the user authors that content or opens a project
// that already had it (a persisted-state restore), never on first paint.
// `BookFamiliesSection` was the one exception, static because its own gate is
// a DERIVED value (`originBookFamilies(datasets)`) that is not worth
// recomputing here. It is now lazy behind a cheap NECESSARY condition instead
// (some dataset is an Origin book, `isOriginBookDataset` -- every family
// member is one), so a project with no Origin books never fetches it and the
// section still applies its exact family test itself (Origin-replacement
// sprint: room in the eager bundle for the worksheet's Set As designations).

import { isOriginBookDataset } from "../../lib/grouping";
import type { LibraryHierarchy, LibraryNode } from "../../lib/libraryHierarchy";
import { useFigurePdfTicks } from "../../store/figurePdfTicks";
import { useApp } from "../../store/useApp";
import { lazyRegion } from "../../lib/lazyRegion";

const BookFamiliesSection = lazyRegion(() => import("./BookFamiliesSection"), "Library");
const CollectionsSection = lazyRegion(() => import("./CollectionsSection"), "Library");
const FigurePdfBar = lazyRegion(() => import("./FigurePdfBar"), "Library");
const EditableFiguresSection = lazyRegion(() => import("./EditableFiguresSection"), "Library");
const FiguresSection = lazyRegion(() => import("./FiguresSection"), "Library");
const NotesSection = lazyRegion(() => import("./NotesSection"), "Library");
const OriginFidelitySection = lazyRegion(() => import("./OriginFidelitySection"), "Library");
const PagesSection = lazyRegion(() => import("./PagesSection"), "Library");
const ReportsSection = lazyRegion(() => import("./ReportsSection"), "Library");
const ResultsLogSection = lazyRegion(() => import("./ResultsLogSection"), "Library");
const SavedFiguresSection = lazyRegion(() => import("./SavedFiguresSection"), "Library");
const SmartFoldersSection = lazyRegion(() => import("./SmartFoldersSection"), "Library");

export interface LibrarySectionsProps {
  /** True while the hierarchy tree is rendering — the sections whose items
   *  are tree children hide, so nothing is a Library item twice. */
  inHierarchy: boolean;
  searchActive: boolean;
  hierarchy: LibraryHierarchy;
  onFilterTag: (query: string) => void;
  onShowInLibrary: (node: LibraryNode) => void;
  onStageOpen?: () => void;
  /** The Library search box's text: the Notes group filters by it. */
  query?: string;
  /** Focus mode deliberately suppresses project-wide navigation sections so
   *  the selected Origin branch is the only hierarchy competing for space. */
  focusActive?: boolean;
}

/** Re-audit #9: in the tree (Library.tsx renders these AFTER `body`) the
 *  project-wide sections -- Origin fidelity, book families, smart folders,
 *  collections -- come after the rows. An Origin import used to insert them
 *  ABOVE the tree (two jumps of ~22 and ~96 px within half a second), so a
 *  double-click aimed at a row landed on whatever slid under the pointer.
 *  The flat list keeps them above its rows, as before. */
export default function LibrarySections(p: LibrarySectionsProps) {
  // Subscribe to the COUNT, not the array, so a section's chunk is requested
  // exactly when that section would stop rendering null and never re-fetched
  // on an unrelated item edit.
  const originFigureCount = useApp((s) => s.originFigures.length);
  const originFidelityCount = useApp((s) => s.originFidelity.length);
  const figureDocCount = useApp((s) => s.figureDocs.length);
  const reportCount = useApp((s) => s.reports.length);
  const logCount = useApp((s) => s.resultsLog.length);
  const noteCount = useApp((s) => s.projectNotes.length);
  const smartFolderCount = useApp((s) => s.smartFolders.length);
  const collectionCount = useApp((s) => s.collections.length);
  const pdfTicked = useFigurePdfTicks((s) => s.ids.length);
  const hasOriginBooks = useApp((s) => s.datasets.some(isOriginBookDataset));
  const flat = !p.inHierarchy && !p.searchActive;
  if (p.focusActive) return null;
  return (
    <>
      {pdfTicked > 0 && <FigurePdfBar />}
      {flat && originFigureCount > 0 && <FiguresSection />}
      {!p.searchActive && originFidelityCount > 0 && <OriginFidelitySection onStageOpen={p.onStageOpen} />}
      {flat && <EditableFiguresSection />}
      {flat && figureDocCount > 0 && <SavedFiguresSection />}
      {flat && <PagesSection />}
      {flat && reportCount > 0 && <ReportsSection />}
      {noteCount > 0 && <NotesSection query={p.query} />}
      {!p.searchActive && (logCount > 0 || hasOriginBooks) && <ResultsLogSection />}
      {!p.searchActive && hasOriginBooks && <BookFamiliesSection />}
      {smartFolderCount > 0 && <SmartFoldersSection onFilterTag={p.onFilterTag} />}
      {collectionCount > 0 && (
        <CollectionsSection hierarchy={p.hierarchy} onShowInLibrary={p.onShowInLibrary} />
      )}
    </>
  );
}
