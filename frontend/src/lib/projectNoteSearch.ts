// Searching the project's notes (lib/projectNotes.ts): a note matches when EVERY word of the query is in its name or its text
// (case-insensitive). Used by the Library's search box (components/Library/NotesSection.tsx) and the project search.

import type { ProjectNote } from "./projectNotes";

const words = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

export function noteMatches(note: Pick<ProjectNote, "name" | "text">, query: string): boolean {
  const hay = `${note.name}\n${note.text}`.toLowerCase();
  const w = words(query);
  return w.length > 0 && w.every((x) => hay.includes(x));
}

/** The line of the text around the first word found in it, trimmed to about 80 characters ("" when only the name matched). */
export function noteSnippet(note: Pick<ProjectNote, "text">, query: string): string {
  const text = note.text;
  const lower = text.toLowerCase();
  for (const w of words(query)) {
    const at = lower.indexOf(w);
    if (at < 0) continue;
    const start = Math.max(0, text.lastIndexOf("\n", at) + 1);
    const nl = text.indexOf("\n", at);
    const line = text.slice(start, nl < 0 ? undefined : nl).trim();
    if (line.length <= 80) return line;
    const from = Math.max(0, at - start - 30);
    return `${from > 0 ? "…" : ""}${text.slice(start + from, start + from + 80).trim()}…`;
  }
  return "";
}
