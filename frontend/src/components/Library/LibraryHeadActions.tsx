// The Library header's labelled Import (split) and New (menu) buttons
// (GUI_REDESIGN_PLAN section 3, row 4). Lazy (Library.tsx). The alternatives
// ARE the menu bar's and palette's commands: name, rule and action.

import { buildFileCommands } from "../../commands/fileCommands";
import { runAction } from "../../store/commandsRun";
import { stateNow } from "../../store/importNow";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { MenuButton } from "../primitives/MenuButton";
import { SplitButton } from "../primitives/SplitButton";

/** Registry commands as menu rows. */
const rows = (...ids: string[]): ContextMenuItem[] => {
  const all = buildFileCommands(stateNow);
  return ids.flatMap((id) => {
    const found = all.find((a) => a.id === id);
    return found ? [{ label: found.label, run: () => runAction(found) }] : [];
  });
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
        items={rows("import-sheets", "import-append", "import-wizard")}
      >
        Import
      </SplitButton>
      <MenuButton
        size="sm"
        items={[{ label: "New folder", run: onNewFolder }, ...rows("new-workbook", "new-note")]}
      >
        New
      </MenuButton>
    </>
  );
}
