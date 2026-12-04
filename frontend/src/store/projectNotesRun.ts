// The actions of the project's notes, comment and results log (lib/projectNotes.ts). LAZY: the eager slice holds the fields only
// (store/sampleProfiles.ts); every menu, row and window reaches these through `import("../store/projectNotesRun")`.
// Each edit is ONE undo step (`recordHistory`), except typing into a note, which folds into one step per pause (the run is closed
// by a 1.2 s pause or by leaving the box). A note is text: no action here touches a dataset.

import { MAX_COMMENT_CHARS, MAX_LOG_ENTRIES, MAX_NOTE_CHARS, MAX_NOTES, type ProjectNote, type ResultLogEntry } from "../lib/projectNotes";
import type { AnalysisResult } from "../lib/analysisResult";
import { describeResult, FRESH_RESULT_MS } from "../lib/resultsLogText";
import { nextPlotObjectId } from "./idSeq";
import { useApp } from "./useApp";

const get = () => useApp.getState();

/** `base`, or `base (2)`, `base (3)` ... when the name is taken (case-insensitive). */
export function uniqueNoteName(base: string, notes: readonly ProjectNote[], ignoreId?: string): string {
  const taken = new Set(notes.filter((n) => n.id !== ignoreId).map((n) => n.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} (${i})`.toLowerCase())) return `${base} (${i})`;
}

const withNote = (id: string, patch: (n: ProjectNote) => ProjectNote): ProjectNote[] => get().projectNotes.map((n) => (n.id === id ? patch(n) : n));

/** Make an empty note (named "Note", "Note (2)" ...), put it in `folderId` when given, and open it. Returns its id, or null at the limit. */
export function newNote(folderId?: string, init: Partial<Pick<ProjectNote, "name" | "text" | "source">> = {}): string | null {
  const s = get();
  if (s.projectNotes.length >= MAX_NOTES) { s.setStatus(`a project holds at most ${MAX_NOTES} notes`, "warn"); return null; }
  s.recordHistory("new note");
  const now = Date.now();
  const note: ProjectNote = {
    id: nextPlotObjectId("note"), name: uniqueNoteName(init.name?.trim() || "Note", s.projectNotes),
    text: (init.text ?? "").slice(0, MAX_NOTE_CHARS), created: now, updated: now,
    ...(folderId && s.folders.some((f) => f.id === folderId) ? { folderId } : {}),
    ...(init.source ? { source: init.source } : {}),
  };
  useApp.setState({ projectNotes: [...s.projectNotes, note], openNoteIds: [...s.openNoteIds, note.id] });
  return note.id;
}

export function openNote(id: string): void {
  const s = get();
  if (s.projectNotes.some((n) => n.id === id) && !s.openNoteIds.includes(id)) useApp.setState({ openNoteIds: [...s.openNoteIds, id] });
}
export function closeNote(id: string): void {
  useApp.setState({ openNoteIds: get().openNoteIds.filter((x) => x !== id) });
}

export function renameNote(id: string, name: string): void {
  const s = get();
  const note = s.projectNotes.find((n) => n.id === id);
  const next = name.trim();
  if (!note || !next || next === note.name) return;
  s.recordHistory("rename note");
  useApp.setState({ projectNotes: withNote(id, (n) => ({ ...n, name: uniqueNoteName(next.slice(0, 200), s.projectNotes, id), updated: Date.now() })) });
}

export function duplicateNote(id: string): string | null {
  const s = get();
  const note = s.projectNotes.find((n) => n.id === id);
  if (!note) return null;
  if (s.projectNotes.length >= MAX_NOTES) { s.setStatus(`a project holds at most ${MAX_NOTES} notes`, "warn"); return null; }
  s.recordHistory("duplicate note");
  const now = Date.now();
  const copy: ProjectNote = { ...note, id: nextPlotObjectId("note"), name: uniqueNoteName(`${note.name} copy`, s.projectNotes), created: now, updated: now };
  useApp.setState({ projectNotes: [...s.projectNotes, copy] });
  return copy.id;
}

export function deleteNote(id: string): void {
  const s = get();
  if (!s.projectNotes.some((n) => n.id === id)) return;
  s.recordHistory("delete note");
  useApp.setState({ projectNotes: s.projectNotes.filter((n) => n.id !== id), openNoteIds: s.openNoteIds.filter((x) => x !== id) });
}

/** Move into a folder (`null` = the top of the Notes group). */
export function moveNote(id: string, folderId: string | null): void {
  const s = get();
  const note = s.projectNotes.find((n) => n.id === id);
  if (!note || (note.folderId ?? null) === folderId || (folderId !== null && !s.folders.some((f) => f.id === folderId))) return;
  s.recordHistory("move note");
  useApp.setState({ projectNotes: withNote(id, ({ folderId: _drop, ...rest }) => ({ ...rest, ...(folderId ? { folderId } : {}), updated: Date.now() })) });
}

export function setNoteMono(id: string, mono: boolean): void {
  const s = get();
  if (!s.projectNotes.some((n) => n.id === id && !!n.mono !== mono)) return;
  s.recordHistory(mono ? "note: monospace" : "note: proportional");
  useApp.setState({ projectNotes: withNote(id, ({ mono: _m, ...rest }) => ({ ...rest, ...(mono ? { mono: true } : {}) })) });
}

let pause: ReturnType<typeof setTimeout> | undefined;
/** Typing: folds into ONE undo step until a 1.2 s pause (or `endNoteEdit`). */
export function editNoteText(id: string, text: string): void {
  const s = get();
  const note = s.projectNotes.find((n) => n.id === id);
  const next = text.slice(0, MAX_NOTE_CHARS);
  if (!note || next === note.text) return;
  s.recordHistoryCoalesced("edit note", `note:${id}`);
  useApp.setState({ projectNotes: withNote(id, (n) => ({ ...n, text: next, updated: Date.now() })) });
  clearTimeout(pause);
  pause = setTimeout(() => get().endHistoryRun(), 1200);
}
export function endNoteEdit(): void {
  clearTimeout(pause);
  get().endHistoryRun();
}

/** The project comment (File > Project properties): one text, one undo step per pause like a note. */
export function editProjectComment(text: string): void {
  const s = get();
  const next = text.slice(0, MAX_COMMENT_CHARS);
  if (next === s.projectComment) return;
  s.recordHistoryCoalesced("edit project comment", "project-comment");
  useApp.setState({ projectComment: next });
  clearTimeout(pause);
  pause = setTimeout(() => get().endHistoryRun(), 1200);
}

/** The imported Origin notes of `metadata.origin_notes` ({window: text}) as editable copies marked with their source. A window already
 *  copied (same source and text) is not copied twice; the metadata itself is never changed and keeps every full text. It records NO
 *  history entry: it follows an import at once, and the import's own step already holds the old notes, so one Undo takes books and notes
 *  back together. A note that finds no room (at most MAX_NOTES), or a text cut at MAX_NOTE_CHARS, is said in the status line. Returns how many were added. */
export function adoptOriginNotes(imported: Readonly<Record<string, string>>): number {
  const s = get();
  const fresh = Object.entries(imported).filter(([w, t]) => t.trim() && !s.projectNotes.some((n) => n.source === w && n.text === t));
  if (!fresh.length) return 0;
  const now = Date.now();
  let notes = s.projectNotes;
  let cut = 0;
  for (const [w, t] of fresh.slice(0, Math.max(0, MAX_NOTES - notes.length))) {
    if (t.length > MAX_NOTE_CHARS) cut++;
    notes = [...notes, { id: nextPlotObjectId("note"), name: uniqueNoteName(w, notes), text: t.slice(0, MAX_NOTE_CHARS), created: now, updated: now, source: w }];
  }
  const added = notes.length - s.projectNotes.length;
  if (added) useApp.setState({ projectNotes: notes });
  const said = [
    added < fresh.length ? `${added} of ${fresh.length} Origin notes copied: a project holds at most ${MAX_NOTES}` : "",
    cut ? `${cut} cut at ${MAX_NOTE_CHARS.toLocaleString("en-US")} characters` : "",
  ].filter(Boolean);
  if (said.length) s.setStatus(`${said.join("; ")}; the imported dataset's metadata keeps the full text`, "warn");
  return added;
}

/** Append one line to the results log. Called once per committed result; the entry is text and is never rewritten. */
export function logResult(e: Omit<ResultLogEntry, "id" | "at"> & { at?: number }): void {
  const s = get();
  const entry: ResultLogEntry = { ...e, id: nextPlotObjectId("log"), at: e.at ?? Date.now() };
  useApp.setState({ resultsLog: [...s.resultsLog, entry].slice(-MAX_LOG_ENTRIES) });
}
export function clearResultsLog(): void {
  useApp.setState({ resultsLog: [] });
}

/** Log the results of `next` that are not in `prev`, once each: only a result committed just now (older ones came with an opened or
 *  appended project), and never one already logged (undo then redo re-adds the same id). Reached from store/resultsLogWatch.ts. */
export function logNewResults(next: readonly AnalysisResult[], prev: readonly AnalysisResult[]): void {
  const s = get();
  const before = new Set(prev.map((r) => r.id));
  const logged = new Set(s.resultsLog.map((e) => e.resultId));
  const now = Date.now();
  for (const r of next) {
    if (before.has(r.id) || logged.has(r.id)) continue;
    const made = Date.parse(r.createdAt);
    if (!Number.isFinite(made) || now - made > FRESH_RESULT_MS) continue;
    logResult({ ...describeResult(r, s.datasets), resultId: r.id });
  }
}
