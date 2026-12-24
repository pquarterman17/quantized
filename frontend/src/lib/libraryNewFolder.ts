// "New folder" from every Library surface: create it (at the root, or in the folder named), show it, and open its rename box
// with the name selected. Escape in that box removes it again (FolderRow).

import { askRename } from "./renameActive";
import { useApp } from "../store/useApp";

export function newLibraryFolder(parent: string | null = null): void {
  const s = useApp.getState();
  const id = s.createFolder(parent, "New Folder");
  if (parent && !s.expandedFolders.includes(parent)) s.toggleFolderExpanded(parent);
  s.requestReveal(`folder:${id}`);
  // The row mounts a few frames later (reveal expands, selects and scrolls to it).
  let tries = 0;
  const ask = (): void => {
    if (!askRename({ id: null, key: `folder:${id}`, fresh: true }) && ++tries < 30) requestAnimationFrame(ask);
  };
  requestAnimationFrame(ask);
}
