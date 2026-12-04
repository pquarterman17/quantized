// One lazy mount for the small dialogs and windows: the project's note windows, File > Project properties and the workbook Properties
// dialog (which joined this host to keep AppOverlayPanels under its ceiling). Each renders nothing until its own state opens it.
import WorkbookPropertiesDialog from "../../Library/WorkbookPropertiesDialog";
import NoteWindows from "./NoteWindows";
import ProjectPropertiesDialog from "./ProjectPropertiesDialog";

export default function NotesHost() {
  return (
    <>
      <NoteWindows />
      <ProjectPropertiesDialog />
      <WorkbookPropertiesDialog />
    </>
  );
}
