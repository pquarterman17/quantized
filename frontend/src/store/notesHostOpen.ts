// Whether the lazy "notes and project dialogs" host (components/workshops/notes/NotesHost.tsx) has anything to show: an open note
// window, File > Project properties, or the workbook Properties dialog. Also starts the results-log watch (store/resultsLogWatch.ts)
// once, for the life of the overlay host.

import { useEffect } from "react";

import { useApp } from "./useApp";
import { useProjectProperties } from "./projectPropertiesDialog";
import { watchResultsLog } from "./resultsLogWatch";
import { useWorkbookPropertiesDialog } from "./workbookPropertiesDialog";

export function useNotesHostOpen(): boolean {
  useEffect(() => watchResultsLog(), []);
  const note = useApp((s) => s.openNoteIds.length > 0);
  const project = useProjectProperties((s) => s.open);
  const workbook = useWorkbookPropertiesDialog((s) => s.properties !== null);
  return note || project || workbook;
}
