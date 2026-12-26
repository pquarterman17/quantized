// "Try as text" on a failed import's card: read the file with the delimited-text
// engine the wizard and Paste use, with its guessed settings. The user asked for
// it, the result says what was read, and anything that is not a table of numbers
// is refused with nothing added.

import { nextDatasetId } from "../store/idSeq";
import { parserNotes } from "../store/importNotes";
import { dropImportProblem, type ImportProblem, useImportSurfaces } from "../store/importSurfaces";
import { toast, TOAST_ACTION_TTL } from "../store/toasts";
import { useApp } from "../store/useApp";
import { guessImportSettings, parseImportText } from "./api";
import { looksBinary } from "./importRawLines";
import { hasNoNumbers } from "./pasteTable";
import { count } from "./plural";

const note = (key: string, text: string): void =>
  useImportSurfaces.setState((s) => ({ problems: s.problems.map((p) => (p.key === key ? { ...p, note: text } : p)) }));

export async function tryImportAsText(p: ImportProblem): Promise<void> {
  const file = p.file;
  if (!file) return;
  try {
    const text = await file.text();
    if (looksBinary(text)) return note(p.key, "It is not a text file — nothing was added.");
    const data = await parseImportText(text, await guessImportSettings(text));
    if (hasNoNumbers(data)) return note(p.key, "Read as text it holds no numbers — nothing was added.");
    // Skipped (or already answered) while it was being read: add nothing.
    if (!useImportSurfaces.getState().problems.some((x) => x.key === p.key)) return;
    const app = useApp.getState();
    app.addDataset({ id: nextDatasetId(), name: file.name, data, importedAt: new Date().toISOString() });
    useApp.setState({ worksheetId: null });
    app.pushRecent(file.name, file.size);
    dropImportProblem(file);
    const read = `Read ${file.name} as text: ${count(data.time.length, "row")}, ${count(data.labels.length, "data column")}`;
    // The reader's notes (a decimal comma, a column kept as text) are part of
    // what was read: never add numbers reinterpreted without saying so.
    const notes = parserNotes(data);
    const msg = notes.length ? `${read}. ${notes.join(" ")}` : read;
    app.setStatus(msg);
    if (notes.length) toast(msg, "info", { ttlMs: TOAST_ACTION_TTL });
    else toast(msg, "ok");
  } catch (e) {
    note(p.key, `It could not be read as text either (${e instanceof Error ? e.message : "error"}) — nothing was added.`);
  }
}
