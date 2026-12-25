// "New folder" from every Library surface: create it (at the root, or in the folder named), scroll to it, and open its
// rename box with the name selected. Escape in that box removes it again (FolderRow). The folder is not selected and
// the filter and focus mode are left alone, so rows picked beforehand can still be moved into it.

import { scrollLibraryTo } from "./libraryScrollTo";
import { askRename } from "./renameActive";
import { useApp } from "../store/useApp";

export function newLibraryFolder(parent: string | null = null): void {
  const s = useApp.getState();
  const id = s.createFolder(parent, "New Folder");
  if (parent && !s.expandedFolders.includes(parent)) s.toggleFolderExpanded(parent);
  const key = `folder:${id}`;
  // The row mounts a frame or a few later.
  let tries = 0;
  const ask = (): void => {
    if (askRename({ id: null, key, fresh: true })) return;
    if (++tries < 30) {
      scrollLibraryTo(key);
      requestAnimationFrame(ask);
    } else s.setStatus('created "New Folder"; this Library view does not show it');
  };
  requestAnimationFrame(ask);
}
