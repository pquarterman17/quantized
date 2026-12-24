// Figure Page save/dirty lifecycle — extracted out of useFigurePage.ts
// (FIGURE_AUTHORING_WORKFLOW_PLAN F3.4 size discipline: the hook had grown to
// 736 lines, flagged but not acted on by F3.3's log). Owns the persistable
// PageDocument projection, the F3.3 unresolved-slot Save gate, dirty-state
// predicates, Save/Save As/close-confirm, and the reopen (`pageDocSeed`)
// effect — everything that reads/writes the store's `pages` collection.
// useFigurePage.ts keeps ownership of `slots`/`draft` themselves (SlotGrid and
// the new F3.4 panel-editing actions mutate them directly); this hook is
// handed those setters and drives the save/reopen side of the session instead
// of owning the grid state itself.
import { useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from "react";

import { sanitizeLayout, sanitizeOutput, type PageDocument, type PagePanel } from "../../../lib/pageDocument";
import { pageDocumentDirty, pageDocumentHasUnsavedEdits } from "../../../lib/pageDocumentActions";
import { slotLabels, type PageSlot } from "../../../lib/figurepageActions";
import { useApp } from "../../../store/useApp";
import { askConfirm } from "../../overlays/ConfirmDialog";
import { slotIsEmpty } from "../../../lib/pageDraft";
import { toast } from "../../../store/toasts";
import { blockSource } from "../../../lib/pageBlockSlots";
import { resolveSlotFigureId } from "./panelResolve";

export interface PageLifecycle {
  /** Per-slot previewed labels (auto sequence in row-major order, overrides
   *  win) — computed here (needs `draft.output.labelFormat` + `slots`) and
   *  forwarded, so useFigurePage doesn't recompute the same thing twice. */
  labels: string[];
  /** The full persistable draft (F3.1): `draft`'s geometry/output plus each
   *  slot's session source resolved to a canonical FigureDocument id where
   *  possible. This is what Save writes into `pages`. */
  pageDocument: PageDocument;
  /** F3.3: FILLED slots that would be silently dropped (`figureId: null`) if
   *  saved right now, each with a specific, actionable reason. */
  unresolvedSlots: string[];
  /** Has this session ever been saved (its id names a real `pages` entry)? */
  everSaved: boolean;
  /** Broad dirty (never saved, OR a saved page has drifted) — drives the
   *  Save affordance's "•" cue. */
  dirty: boolean;
  /** Narrow (false for a page never saved at all) — gates close-confirm. */
  hasUnsavedEdits: boolean;
  /** Save (update-in-place once saved, insert on the first save). Refused
   *  with the unresolved-slot reasons rather than silently dropping a panel. */
  save: () => void;
  /** Save As: always a NEW named entry; rebinds this session's draft to it. */
  saveAs: () => Promise<void>;
  /** Gate the ToolWindow's close button. Returns whether to actually close. */
  requestClose: () => Promise<boolean>;
}

export function usePageLifecycle(
  draft: PageDocument,
  setDraft: Dispatch<SetStateAction<PageDocument>>,
  slots: PageSlot[],
  setSelected: Dispatch<SetStateAction<number | null>>,
  /** Replace the whole session with a page opened from the Library (a new undo scope: usePageSession.ts). */
  restart: (draft: PageDocument, slots: PageSlot[]) => void,
): PageLifecycle {
  const plotWindows = useApp((s) => s.plotWindows);
  const editableFigures = useApp((s) => s.editableFigures);
  const pages = useApp((s) => s.pages);
  const pageDocSeed = useApp((s) => s.pageDocSeed);
  const clearPageDocSeed = useApp((s) => s.clearPageDocSeed);
  const setStatus = useApp((s) => s.setStatus);

  const labels = useMemo(
    () => slotLabels(slots, draft.output.labelFormat),
    [slots, draft.output.labelFormat],
  );

  const pageDocument = useMemo<PageDocument>(
    () => ({
      ...draft,
      panels: slots.map((slot): PagePanel => ({
        figureId: resolveSlotFigureId(slot.source, plotWindows, editableFigures),
        label: slot.label,
        title: slot.title,
        ...(slot.span ? { span: slot.span } : {}),
        ...(slot.source?.kind === "block" && slot.block ? { block: slot.block } : {}),
        ...(slot.rect ? { rect: slot.rect } : {}),
        ...(slot.rect && slot.rectAuto ? { rectAuto: true as const } : {}),
        ...(slot.pinned ? { pinned: true as const } : {}),
        ...(slot.linkX ? { linkX: slot.linkX } : {}),
        ...(slot.linkY ? { linkY: slot.linkY } : {}),
      })),
    }),
    [draft, slots, plotWindows, editableFigures],
  );

  // F3.3: reopen a saved page. `store.openPageDocument` seeds `pageDocSeed`;
  // this effect consumes it ONCE — mirrors useFigureBuilder.ts's own
  // `figureDocSeed` effect exactly, including its "unconditionally overwrite
  // the current session" behavior (opening a different page while this one
  // is unsaved is treated the same as switching documents in the figure
  // builder, not a new confirm surface — the close-confirm gate below covers
  // discarding via the WINDOW's close button). A saved PageDocument panel
  // only ever holds a canonical figureId (F3.1/F3.2), so every occupied panel
  // hydrates to a "figure" source; a dangling figureId (its figure was since
  // deleted) still gets a slot — it keeps its place on the grid and surfaces
  // through sourceStatuses/SlotGrid as "missing", never silently dropped.
  useEffect(() => {
    if (!pageDocSeed) return;
    const figures = useApp.getState().editableFigures;
    // A seed can come from a builder that never wrote every field (a page made without gaps): read it through the same
    // sanitizers a saved page goes through, so the window never shows a field as `undefined`.
    const seed: PageDocument = { ...pageDocSeed, layout: sanitizeLayout(pageDocSeed.layout), output: sanitizeOutput(pageDocSeed.output) };
    restart(
      seed,
      pageDocSeed.panels.map((panel): PageSlot => ({
        source: panel.figureId
          ? {
              kind: "figure",
              id: panel.figureId,
              name: figures.find((f) => f.id === panel.figureId)?.name ?? "deleted figure",
            }
          : blockSource(panel.block),
        label: panel.label,
        title: panel.title,
        ...(panel.span ? { span: panel.span } : {}),
        ...(panel.block ? { block: panel.block } : {}),
        ...(panel.rect ? { rect: panel.rect } : {}),
        ...(panel.rect && panel.rectAuto ? { rectAuto: true as const } : {}),
        ...(panel.pinned ? { pinned: true as const } : {}),
        ...(panel.linkX ? { linkX: panel.linkX } : {}),
        ...(panel.linkY ? { linkY: panel.linkY } : {}),
      })),
    );
    setSelected(null);
    clearPageDocSeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart/setSelected omitted: a seed is consumed once, with this render's
  }, [pageDocSeed, clearPageDocSeed]);

  // A Library rename (or its undo) of THIS page must reach the open session:
  // `draft.name` is a local snapshot, so without this the next Save wrote the
  // old name back over the rename. Follow only a CHANGE of the stored name for
  // the same id — a switch of id (reopen, Save As) or a missing entry just
  // re-baselines. `modifiedAt` follows too, so a clean session stays clean.
  // A name typed in the session and not yet saved is the user's pending edit:
  // it is kept (only a session still showing the old stored name follows).
  const storedName = pages.find((p) => p.id === draft.id)?.name;
  const seenName = useRef<{ id: string; name: string | undefined }>({ id: draft.id, name: storedName });
  useEffect(() => {
    const prev = seenName.current;
    seenName.current = { id: draft.id, name: storedName };
    if (prev.id !== draft.id || prev.name === undefined || storedName === undefined) return;
    if (prev.name === storedName) return;
    const stored = useApp.getState().pages.find((p) => p.id === draft.id);
    if (!stored) return;
    setDraft((d) =>
      d.id !== stored.id || d.name !== prev.name
        ? d
        : { ...d, name: stored.name, modifiedAt: stored.modifiedAt },
    );
  }, [draft.id, storedName, setDraft]);

  /** F3.3: FILLED slots that would be silently dropped (`figureId: null`) if
   *  saved right now — an open plot window never saved as an editable
   *  figure, or a legacy Publication figure (F1 never gave that kind a
   *  FigureDocument counterpart, so it can never resolve). A "figure" source
   *  is NEVER listed here even if its target was since deleted: it already
   *  carries a real id, so Save persists that reference as-is (F3.2 fail-
   *  closed) rather than needing to block. Each entry names its slot's
   *  PREVIEWED label (matching what the user sees on the grid) and a
   *  specific, actionable next step — reusing the existing save/promote
   *  mechanisms (F1.4's per-window Save, and "Editable" copy-conversion)
   *  rather than inventing a new one. */
  const unresolvedSlots = useMemo(() => {
    const out: string[] = [];
    slots.forEach((slot, i) => {
      if (!slot.source || slot.source.kind === "block") return;
      if (resolveSlotFigureId(slot.source, plotWindows, editableFigures) !== null) return;
      const label = labels[i] || `#${i + 1}`;
      out.push(
        slot.source.kind === "window"
          ? `slot ${label}: "${slot.source.name}" is an open graph window not yet saved as an editable figure — save it (its title-bar Save button, or Ctrl+K > Save editable figure), then Save this page again`
          : `slot ${label}: "${slot.source.name}" is a Publication figure — create an editable copy first (its "Editable" button in the Library), then assign the copy to this slot`,
      );
    });
    return out;
  }, [slots, labels, plotWindows, editableFigures]);

  const everSaved = pages.some((p) => p.id === pageDocument.id);
  const dirty = pageDocumentDirty(pageDocument, pages);
  const hasUnsavedEdits = pageDocumentHasUnsavedEdits(pageDocument, pages);

  function save(): void {
    if (unresolvedSlots.length > 0) {
      const msg = `cannot save page: ${unresolvedSlots.join("; ")}`;
      setStatus(msg);
      toast(msg, "danger");
      return;
    }
    const id = useApp.getState().savePage(pageDocument);
    const saved = useApp.getState().pages.find((p) => p.id === id);
    if (saved) setDraft((prev) => ({ ...prev, id: saved.id, createdAt: saved.createdAt, modifiedAt: saved.modifiedAt }));
  }

  async function saveAs(): Promise<void> {
    if (unresolvedSlots.length > 0) {
      const msg = `cannot save page: ${unresolvedSlots.join("; ")}`;
      setStatus(msg);
      toast(msg, "danger");
      return;
    }
    const { askParams } = await import("../../overlays/ParamDialog");
    const params = await askParams("Save page as", [
      { key: "name", label: "Name", type: "text", default: draft.name || "Untitled page" },
    ], { confirmLabel: "Save" });
    if (!params) return;
    const id = useApp.getState().savePageAs(pageDocument, String(params.name));
    if (!id) return;
    const saved = useApp.getState().pages.find((p) => p.id === id);
    if (saved) {
      setDraft((prev) => ({
        ...prev,
        id: saved.id,
        name: saved.name,
        createdAt: saved.createdAt,
        modifiedAt: saved.modifiedAt,
      }));
    }
  }

  /** Gate the ToolWindow's close button (and Escape, which closes it through the same path): a SAVED page's drift confirms
   *  (see `hasUnsavedEdits`'s doc), and so does a page never saved that already has something in it, because closing the
   *  window now also discards the draft the project file keeps (`lib/pageDraft.ts`). A fresh, empty page closes plainly.
   *  Returns whether the caller should actually close. */
  async function requestClose(): Promise<boolean> {
    const name = draft.name || "Untitled page";
    if (hasUnsavedEdits) {
      return askConfirm(
        `Close "${name}" without saving?`,
        "Changes to this saved page will be lost. Use Save first to keep them.",
        "Close without saving",
        true,
      );
    }
    if (!everSaved && slots.some((s) => !slotIsEmpty(s))) {
      return askConfirm(
        `Close "${name}" without saving?`,
        "This page has not been saved, and closing the window discards its draft from the project too. Use Save first to keep it.",
        "Close without saving",
        true,
      );
    }
    return true;
  }

  return { labels, pageDocument, unresolvedSlots, everSaved, dirty, hasUnsavedEdits, save, saveAs, requestClose };
}
