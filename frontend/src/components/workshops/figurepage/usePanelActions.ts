// The per-panel actions of the Figure Page window that act on the panel's SOURCE (open it, save it, promote it, duplicate
// it) rather than on the page: split out of useFigurePage.ts, which they were growing past its size habit. Each one that
// changes the page does so through `assign`, which is one undoable step of the session (usePageSession.ts).

import { figureDocPublicationCompatibility, figureTransitionWarning } from "../../../lib/figureCompatibility";
import type { FigureDoc } from "../../../lib/figuredoc";
import type { PageSlot, PanelSource } from "../../../lib/figurepageActions";
import { duplicatePanelFigure, openPanelSource, promotePanelDoc, saveWindowAsFigure } from "../../../store/pageSessionOps";
import { askConfirm } from "../../overlays/ConfirmDialog";

export function usePanelActions(
  slots: PageSlot[],
  figureDocs: FigureDoc[],
  datasetIds: ReadonlySet<string>,
  assign: (i: number, source: PanelSource) => void,
  setStatus: (message: string, tone?: "danger") => void,
) {
  /** F3.4 "unify panel editing": open the referenced figure for editing
   *  (figure kind), or focus/restore its window (window kind). Not called
   *  for a figdoc slot (see `promoteSlot`) or a missing source — SlotGrid
   *  gates the call via `panelMenu.ts`'s `primaryPanelAction`. */
  function editSlot(i: number): void {
    const slot = slots[i];
    if (!slot.source) return;
    openPanelSource(slot.source);
  }

  /** F3.4: a window-kind panel's "Save as editable figure" — the SAME action
   *  its title-bar Save button runs (`saveFigure`), reachable directly from
   *  the panel so resolving F3.3's unresolved-slot Save block doesn't
   *  require leaving the workshop to find the window. Once saved, the slot
   *  automatically resolves to the new `editableFigures` entry on its next
   *  read (`resolveSlotFigureId` already checks `editableFigures` — no local
   *  reassignment needed, unlike `promoteSlot`/`duplicateForPage` below). */
  function saveSlotAsFigure(i: number): void {
    const slot = slots[i];
    if (!slot.source || slot.source.kind !== "window") return;
    saveWindowAsFigure(slot.source.id);
  }

  /** F3.4: a figdoc-kind panel's "Create editable copy" — the existing
   *  promotion (`promoteLegacyFigureDoc`, F2.1c) plus repointing THIS slot at
   *  the new copy in one step, so the panel converts straight from
   *  non-durable ("figdoc") to durable ("figure") without a second manual
   *  reassignment. The Library's own "Editable" button performs the same
   *  promotion with no slot to repoint.
   *
   *  Gated by the same `figureDocPublicationCompatibility` report the
   *  Library button uses (F0.3's third compat surface): a blocked doc
   *  refuses with a status message (there is no button here to disable —
   *  this fires from a context-menu item / double-click gesture), and a
   *  lossy one confirms first. A context menu can't be reopened mid-command
   *  the way a disabled button reads its tooltip, so the refusal has to be
   *  a status line instead. */
  function promoteSlot(i: number): void {
    const slot = slots[i];
    if (!slot.source || slot.source.kind !== "figdoc") return;
    const sourceId = slot.source.id;
    const sourceName = slot.source.name;
    const commit = (): void => {
      const copy = promotePanelDoc(sourceId, sourceName);
      if (copy) assign(i, copy);
    };
    const doc = figureDocs.find((candidate) => candidate.id === sourceId);
    if (!doc) {
      commit(); // stale reference: let the store's own not-found guard (toast + status) handle it
      return;
    }
    const compatibility = figureDocPublicationCompatibility(doc, datasetIds);
    if (compatibility.blocker) {
      setStatus(`cannot create an editable copy of "${doc.name}": ${compatibility.blocker}`, "danger");
      return;
    }
    if (compatibility.losses.length === 0) {
      commit();
      return;
    }
    void askConfirm(
      `Create an editable copy of "${doc.name}"?`,
      figureTransitionWarning(compatibility.losses),
      "Create Copy",
    ).then((proceed) => {
      if (proceed) commit();
    });
  }

  /** F3.4 "duplicate for this page" / unlink: only meaningful for a
   *  `figure`-kind panel — the only kind with a real duplicable identity (a
   *  window has no saved copy to duplicate; a figdoc's "copy" IS what
   *  `promoteSlot` above performs). Duplicates the referenced figure (one
   *  undoable store mutation, `duplicateEditableFigure`) and repoints THIS
   *  panel at the copy — editing the copy afterward no longer touches the
   *  original or any OTHER page still referencing it. */
  function duplicateForPage(i: number): void {
    const slot = slots[i];
    if (!slot.source || slot.source.kind !== "figure") return;
    const copy = duplicatePanelFigure(slot.source);
    if (!copy) return;
    assign(i, copy);
    setStatus(`duplicated "${slot.source.name}" for this page; editing the copy no longer affects the original`);
  }

  return { editSlot, saveSlotAsFigure, promoteSlot, duplicateForPage };
}
