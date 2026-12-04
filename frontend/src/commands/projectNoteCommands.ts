// The bodies of File > New note and File > Project properties (lib/projectNotes.ts), loaded on the click (commands/fileCommands.ts).

import { useProjectProperties } from "../store/projectPropertiesDialog";
import { newNote } from "../store/projectNotesRun";

export function newNoteCommand(): void {
  newNote();
}

export function projectPropertiesCommand(): void {
  useProjectProperties.getState().show();
}
