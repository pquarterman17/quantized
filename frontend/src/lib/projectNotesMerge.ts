// Append Project and the project's notes (lib/projectNotes.ts). The appended file's notes JOIN this project's, each with a new id and a
// name made unique; the folders of the appended file are not appended (Append lands its workbooks at the Library root), so its notes
// land at the top of the Notes group. This project's comment is never overwritten: an empty comment takes the appended one, a
// non-empty one stays and the appended comment becomes a note of its own, so no text is lost. The appended results log is NOT copied:
// it records what was run in that project, not in this one.

import { MAX_NOTE_CHARS, MAX_NOTES, type ProjectNote } from "./projectNotes";

const taken = (notes: readonly ProjectNote[], name: string): boolean => notes.some((n) => n.name.toLowerCase() === name.toLowerCase());
function freeName(notes: readonly ProjectNote[], base: string): string {
  if (!taken(notes, base)) return base;
  for (let i = 2; ; i++) if (!taken(notes, `${base} (${i})`)) return `${base} (${i})`;
}

export interface NotesMerge {
  notes: ProjectNote[];
  comment: string;
  /** How many of the appended notes (counting a kept comment) found no room. */
  dropped: number;
  /** A sentence for the status line, "" when there is nothing to say. */
  note: string;
}

export function mergeProjectNotes(
  current: readonly ProjectNote[], currentComment: string,
  incoming: readonly ProjectNote[], incomingComment: string, newId: () => string,
): NotesMerge {
  let notes = [...current];
  let dropped = 0;
  const add = (src: Pick<ProjectNote, "name" | "text"> & Partial<ProjectNote>): void => {
    if (notes.length >= MAX_NOTES) { dropped++; return; }
    const { folderId: _folder, ...rest } = src as ProjectNote;
    notes = [...notes, { ...rest, id: newId(), name: freeName(notes, src.name), text: src.text.slice(0, MAX_NOTE_CHARS) }];
  };
  for (const n of incoming) add(n);
  let comment = currentComment;
  let commentNote = "";
  if (incomingComment && !currentComment) comment = incomingComment;
  else if (incomingComment && incomingComment !== currentComment) {
    const now = Date.now();
    add({ name: "Comment of the appended project", text: incomingComment, created: now, updated: now });
    commentNote = "the appended project's comment became a note (this project keeps its own)";
  }
  const added = notes.length - current.length;
  const parts = [
    incoming.length ? `${added} of ${incoming.length + (commentNote ? 1 : 0)} note${incoming.length + (commentNote ? 1 : 0) === 1 ? "" : "s"} appended` : "",
    dropped ? `${dropped} not appended: a project holds at most ${MAX_NOTES}` : "",
    commentNote,
  ].filter(Boolean);
  return { notes, comment, dropped, note: parts.join("; ") };
}
