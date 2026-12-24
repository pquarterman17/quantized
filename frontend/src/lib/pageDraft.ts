// The `.dwk` top-level `pageDraft` key: the Figure Page window's open session (grid, output, layout and the slots), so
// a page that was never saved, or edited since its last save, comes back when the project is reopened instead of being
// discarded with the window. Before this the window only warned "closing without saving discards this page", and a
// crash, a Save of the project, or a quit lost the work.
//
// What is written is the session as the window holds it (`PageSession` in store/pageDocuments.ts, minus its undo key):
// a `PageDocument` draft whose `panels` are placeholders, plus the live `PageSlot`s, whose sources may still be open
// plot windows. Those cannot be saved as a page (the window's Save refuses them), which is exactly why a draft needs its
// own key rather than a `pages` entry.
//
// Forward compatibility (lib/workspaceForwardCompat.ts, `Workspace.pageDraft`): SAFE-DROP. A release without the key
// reads top-level keys one by one and drops it on open + save, so an older release loses the unsaved draft (as every
// release did before this key) and draws nothing different: the saved `pages`, figures and windows are untouched. A
// project with no open page window writes no key, so its file is byte for byte what it was.
//
// Pure: no store import.

import type { PageSlot, PanelSource } from "./figurepageActions";
import { PAGE_MAX_GRID } from "./figurepage";
import { isLinkGroup, isPageRect, sanitizePageDocument, type PageDocument } from "./pageDocument";

/** The open Figure Page session as saved: the same shape as the store's `PageSession` without its per-open undo key. */
export interface PageDraft {
  draft: PageDocument;
  slots: PageSlot[];
}

const SOURCE_KINDS: readonly string[] = ["window", "figdoc", "figure", "block"];
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const emptySlot = (): PageSlot => ({ source: null, label: null, title: null });

function parseSource(v: unknown): PanelSource | null {
  if (!isObject(v) || typeof v.kind !== "string" || !SOURCE_KINDS.includes(v.kind)) return null;
  if (typeof v.id !== "string" || typeof v.name !== "string") return null;
  return { kind: v.kind as PanelSource["kind"], id: v.id, name: v.name };
}

function parseSlot(v: unknown): PageSlot {
  if (!isObject(v)) return emptySlot();
  const sp = isObject(v.span) ? v.span : {};
  const ok = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= PAGE_MAX_GRID;
  return {
    source: parseSource(v.source),
    label: typeof v.label === "string" ? v.label : null,
    title: typeof v.title === "string" ? v.title : null,
    ...(ok(sp.rows) && ok(sp.cols) ? { span: { rows: sp.rows, cols: sp.cols } } : {}),
    ...(isObject(v.block) ? { block: v.block } : {}),
    ...(isPageRect(v.rect) ? { rect: [...v.rect] as PageSlot["rect"] } : {}),
    ...(v.pinned === true ? { pinned: true as const } : {}),
    ...(isLinkGroup(v.linkX) ? { linkX: v.linkX } : {}),
    ...(isLinkGroup(v.linkY) ? { linkY: v.linkY } : {}),
  };
}

export const slotIsEmpty = (s: PageSlot): boolean => s.source === null && s.label === null && s.title === null && !s.block;

/** The workspace fields the draft rides on: `pageSession` is the live window's session (read at save), `pageDraft` what a
 *  parsed file restored (adopted by the store's load, never serialized from here). */
export interface PageDraftFields {
  pageSession?: { draft: PageDocument; slots: PageSlot[] } | null;
  pageDraft?: PageDraft;
}

/** The draft a save writes, or undefined when there is nothing worth keeping: no open session, or a page that was never
 *  saved and has nothing in it (an untouched new window). An open session of a SAVED page is written even when it is
 *  clean: the window was open, and a clean copy costs nothing to restore. */
export function pageDraftForSave(
  session: { draft: PageDocument; slots: PageSlot[] } | null | undefined,
  pages: readonly PageDocument[],
): PageDraft | undefined {
  if (!session) return undefined;
  const saved = pages.some((p) => p.id === session.draft.id);
  if (!saved && session.slots.every(slotIsEmpty)) return undefined;
  return { draft: session.draft, slots: session.slots };
}

/** What a file's `pageDraft` holds that still means something. A bad envelope drops the whole draft (undefined, never a
 *  throw); the slots are made to match the draft's grid. A panel whose source is a plot window or Publication figure the
 *  file no longer has loses the source (its label and title stay) and the first migration warning names it, so the page
 *  never opens pointing at nothing. */
export function parsePageDraft(
  raw: unknown,
  windowIds: ReadonlySet<string>,
  figureDocIds: ReadonlySet<string>,
  warnings: string[],
): PageDraft | undefined {
  if (!isObject(raw)) return undefined;
  const draft = sanitizePageDocument(raw.draft);
  if (!draft) return undefined;
  const rawSlots = Array.isArray(raw.slots) ? raw.slots : [];
  const slots = Array.from({ length: draft.rows * draft.cols }, (_, i) => parseSlot(rawSlots[i]));
  const before = warnings.length;
  for (const s of slots) {
    const src = s.source;
    if (!src || (src.kind !== "window" && src.kind !== "figdoc")) continue;
    if ((src.kind === "window" ? windowIds : figureDocIds).has(src.id)) continue;
    warnings.push(`the unsaved figure page "${draft.name}" opened without "${src.name}": that ${src.kind === "window" ? "graph window" : "figure"} is no longer in the project`);
    s.source = null;
  }
  // the window opens on its own, so the load says why (a dropped source's warning already says the page was restored)
  if (warnings.length === before) warnings.push(`restored your unsaved figure page "${draft.name}" (open in the Multi-panel export window)`);
  return { draft, slots };
}
