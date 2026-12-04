// The project's own notes, its one-line comment and its results log: the data model and the `.dwk` codec.
//
// WHERE IT LIVES. Store: three fields of the sample-profiles slice (`projectNotes`, `projectComment`, `resultsLog`,
// store/sampleProfiles.ts). `.dwk`: three optional top-level keys of the same names, written only when non-empty.
// COMPATIBILITY: v0.46.0's parseWorkspace reads top-level keys one by one and its serializeWorkspace names every key it writes
// (`git show v0.46.0:frontend/src/lib/workspace.ts` and `workspaceSerialize.ts`), so it opens a file holding these keys, keeps
// every dataset, and drops the three lists on its next save. SAFE-DROP (classified in workspaceForwardCompat.ts), not gated:
// a gate would refuse the whole project over notes.
//
// A note is text and nothing else: editing it never touches a dataset. The imported Origin notes stay as they are in
// `metadata.origin_notes`; the list holds an EDITABLE COPY marked with its source.

/** One free-text note of the project. */
export interface ProjectNote {
  id: string;
  name: string;
  text: string;
  /** Shown in a monospace face (a per-note switch; the text itself is the same). */
  mono?: boolean;
  /** Moved into this Library folder; absent = at the top of the Notes group. */
  folderId?: string;
  /** Epoch milliseconds. */
  created: number;
  updated: number;
  /** Where an imported copy came from: the Origin notes window's name. Absent = written here. */
  source?: string;
}

/** One analysis the user ran: recorded once when its result was committed, never recomputed, never rewritten. */
export interface ResultLogEntry {
  id: string;
  /** Epoch milliseconds. */
  at: number;
  /** What was run ("Curve fit: Gaussian"). */
  what: string;
  /** On which data ("run1.dat, rows 3-40"). */
  data: string;
  /** The numbers in one or two lines. */
  summary: string;
  /** The saved result it made (an `AnalysisResult.id`), opened from the log while it still exists. */
  resultId?: string;
}

/** The three `.dwk` keys, shared by the in-memory workspace, the loaded file and the written document. */
export interface ProjectNotesFields {
  projectNotes?: ProjectNote[];
  projectComment?: string;
  resultsLog?: ResultLogEntry[];
}

export const MAX_NOTE_CHARS = 200_000;
export const MAX_NOTES = 500;
export const MAX_COMMENT_CHARS = 4_000;
/** The log keeps the newest entries; older ones fall off the front. */
export const MAX_LOG_ENTRIES = 1_000;

const rec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | null => (typeof v === "string" ? v.slice(0, max) : null);
const time = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

/** Read the saved notes: a malformed entry is skipped (never thrown), ids stay unique, a folder that is gone puts its note back at the top. */
export function sanitizeProjectNotes(raw: unknown, folderIds: ReadonlySet<string> = new Set()): ProjectNote[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ProjectNote[] = [];
  for (const r of raw.slice(0, MAX_NOTES)) {
    if (!rec(r)) continue;
    const id = str(r.id, 80);
    const text = str(r.text, MAX_NOTE_CHARS);
    if (!id || text === null || seen.has(id)) continue;
    seen.add(id);
    const folderId = typeof r.folderId === "string" && folderIds.has(r.folderId) ? r.folderId : undefined;
    const source = str(r.source, 200);
    out.push({
      id, name: str(r.name, 200)?.trim() || "Note", text,
      ...(r.mono === true ? { mono: true } : {}),
      ...(folderId ? { folderId } : {}),
      created: time(r.created), updated: time(r.updated),
      ...(source ? { source } : {}),
    });
  }
  return out;
}

export function sanitizeResultsLog(raw: unknown): ResultLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ResultLogEntry[] = [];
  for (const r of raw.slice(-MAX_LOG_ENTRIES)) {
    if (!rec(r)) continue;
    const id = str(r.id, 80);
    const what = str(r.what, 300);
    if (!id || what === null) continue;
    const resultId = str(r.resultId, 80);
    out.push({ id, at: time(r.at), what, data: str(r.data, 500) ?? "", summary: str(r.summary, 1000) ?? "", ...(resultId ? { resultId } : {}) });
  }
  return out;
}

/** The parse half: the three fields of a file's top-level object (all empty for an older file). */
export function parseProjectNotes(o: { projectNotes?: unknown; projectComment?: unknown; resultsLog?: unknown }, folderIds: ReadonlySet<string>): Required<ProjectNotesFields> {
  return {
    projectNotes: sanitizeProjectNotes(o.projectNotes, folderIds),
    projectComment: str(o.projectComment, MAX_COMMENT_CHARS) ?? "",
    resultsLog: sanitizeResultsLog(o.resultsLog),
  };
}

/** The write half: only the non-empty ones, so a project that never used them is byte-identical to before. */
export function projectNotesForSave(ws: ProjectNotesFields): ProjectNotesFields {
  return {
    ...(ws.projectNotes?.length ? { projectNotes: ws.projectNotes } : {}),
    ...(ws.projectComment ? { projectComment: ws.projectComment } : {}),
    ...(ws.resultsLog?.length ? { resultsLog: ws.resultsLog } : {}),
  };
}
