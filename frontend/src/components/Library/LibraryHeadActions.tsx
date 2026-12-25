// The Library header's labelled Import (split) and New (menu) buttons
// (GUI_REDESIGN_PLAN section 3, row 4). Lazy (Library.tsx). The alternatives
// run the same commands the menu bar and palette do.

import { buildFileCommands } from "../../commands/fileCommands";
import { runAction } from "../../store/commandsRun";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { stateNow } from "../../store/importNow";
import { MenuButton } from "../primitives/MenuButton";
import { SplitButton } from "../primitives/SplitButton";

const command = (id: string): void => {
  const found = buildFileCommands(stateNow).find((a) => a.id === id);
  if (found) runAction(found);
};

export default function LibraryHeadActions({ onImport, onNewFolder }: { onImport: () => void; onNewFolder: () => void }) {
  return (
    <>
      <SplitButton
        size="sm"
        onClick={onImport}
        aria-label="Import data"
        data-tip="Import data…"
        menuLabel="More ways to import"
        items={[
          { label: "Import as sheets of one workbook…", run: () => command("import-sheets") },
          { label: "Import & append as one dataset…", run: () => command("import-append") },
          { label: "Import wizard…", run: () => command("import-wizard") },
        ]}
      >
        Import
      </SplitButton>
      <MenuButton
        size="sm"
        items={[
          { label: "New folder", run: onNewFolder },
          { label: "New workbook", run: () => command("new-workbook") },
          { label: "New note", run: () => void runLazy("Opening a new note…", () => import("../../store/projectNotesRun")).then((m) => m.newNote(), onLoadFailure) },
        ]}
      >
        New
      </MenuButton>
    </>
  );
}
