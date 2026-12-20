// The Figure Page window's session state (grid, output, layout, slots), held in the store (`pageSession`) so the
// app's own undo history carries it: EVERY edit in the window is one step in the Edit menu and under Ctrl+Z / Ctrl+Y,
// restored through the same snapshot the rest of the project uses. Keystrokes in one text field fold into one step
// (`recordHistoryCoalesced`, keyed by the field); a gesture that changes several things (the grid size resizes the
// slots too) is one step because it writes once.
//
// Before this the session lived in component state: nothing the window did reached the history except Save, so a
// Ctrl+Z pressed in the window undid whatever else the project had last done, and a grid edit could not be taken back.
//
// A session has a `key` (fresh per open and per reopen from the Library). Undo restores a session only while the live
// one has the same key (store/historySnapshot.ts), and when the window closes its steps are DROPPED from the undo and redo
// stacks: with the page gone they would pop without changing anything visible. (Dropping is safe: a step of this window
// changes only `pageSession`, so every other field of the entries around it is the same state either way.) Save is not
// dropped: it is a step of the project (`pages`), not of the window.

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";

import type { PageSlot } from "../../../lib/figurepageActions";
import type { PageDocument } from "../../../lib/pageDocument";
import type { PageSession } from "../../../store/pageDocuments";
import { closePageSession, PAGE_STEP_PREFIX, readPageSession, recordPageStep, writePageSession } from "../../../store/pageSessionOps";
import { useApp } from "../../../store/useApp";


let keySeq = 0;
const nextSessionKey = (): string => `pagesession-${Date.now().toString(36)}-${++keySeq}`;

const sameJson = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Slots compare by content, not identity: a patch that writes the value it already has is no edit and no step. */
export function sameSlots(a: readonly PageSlot[], b: readonly PageSlot[]): boolean {
  return a === b || (a.length === b.length && a.every((s, i) => {
    const t = b[i];
    return s === t || (s.label === t.label && s.title === t.title && s.block === t.block && sameJson(s.source, t.source) && sameJson(s.span, t.span) && sameJson(s.rect, t.rect) && s.rectAuto === t.rectAuto &&s.pinned === t.pinned && s.linkX === t.linkX && s.linkY === t.linkY);
  }));
}

export { PAGE_STEP_PREFIX };

export interface PageEdit {
  draft?: PageDocument;
  slots?: PageSlot[];
}

export interface PageSessionApi {
  draft: PageDocument;
  slots: PageSlot[];
  /** One undoable edit. `key` (a field's name) folds consecutive edits of that field into one step; null = a step each.
   *  Writes nothing, and records nothing, when the edit changes nothing. */
  edit: (label: string, key: string | null, change: (draft: PageDocument, slots: PageSlot[]) => PageEdit) => void;
  /** The same writes WITHOUT a history step: bookkeeping (a save's new id, a rename that came from the Library). */
  setDraft: Dispatch<SetStateAction<PageDocument>>;
  setSlots: Dispatch<SetStateAction<PageSlot[]>>;
  /** Replace the whole session (a page opened from the Library): a new key, so earlier steps cannot reach it. */
  restart: (draft: PageDocument, slots: PageSlot[]) => void;
}

export function usePageSession(initial: () => { draft: PageDocument; slots: PageSlot[] }): PageSessionApi {
  const first = useRef<PageSession | null>(null);
  if (first.current === null) first.current = { key: nextSessionKey(), ...initial() };
  const stored = useApp((s) => s.pageSession);
  const live = stored ?? first.current;

  useEffect(() => {
    if (!readPageSession()) writePageSession(first.current);
    return closePageSession;
  }, []);

  const read = (): PageSession => readPageSession() ?? (first.current as PageSession);
  const write = writePageSession;

  const edit: PageSessionApi["edit"] = (label, key, change) => {
    const cur = read();
    const out = change(cur.draft, cur.slots);
    const draft = out.draft ?? cur.draft;
    const slots = out.slots ?? cur.slots;
    if (sameJson(draft, cur.draft) && sameSlots(slots, cur.slots)) return;
    recordPageStep(label, key, cur);
    write({ key: cur.key, draft, slots });
  };

  const setDraft: PageSessionApi["setDraft"] = (action) => {
    const cur = read();
    write({ ...cur, draft: typeof action === "function" ? action(cur.draft) : action });
  };
  const setSlots: PageSessionApi["setSlots"] = (action) => {
    const cur = read();
    write({ ...cur, slots: typeof action === "function" ? action(cur.slots) : action });
  };
  const restart: PageSessionApi["restart"] = (draft, slots) => write({ key: nextSessionKey(), draft, slots });

  return { draft: live.draft, slots: live.slots, edit, setDraft, setSlots, restart };
}
