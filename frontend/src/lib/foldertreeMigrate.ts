// Moved verbatim from lib/foldertree.ts (bundle diet slice 42): only the on-demand workspace loader calls it.

import { childFolders, createFolder, moveDatasetToFolder } from "./foldertree";
import type { Dataset, FolderNode } from "./types";

/**
 * Migrate legacy `Dataset.group` strings into folders (project-organization
 * plan item 6 — "one organizational model, not two"). For every dataset that
 * carries a non-blank `group` but no `folderId`, resolve (create-or-reuse by
 * name) a ROOT-level folder named after the group, move the dataset into it,
 * and clear `group` — its job was migration, and clearing it keeps the
 * retired group-chip UI's `hasAnyGroup`-style checks honest (nothing left to
 * render twice).
 *
 * Idempotent: a dataset that already has a `folderId` (already migrated, or
 * organized some other way) is left alone, so re-running this on an
 * already-migrated set — e.g. every autosave reload — is a true no-op and
 * returns the SAME array references. Multiple datasets sharing a group name
 * land in one folder; a root folder already named like the group (hand-made,
 * or created by an earlier migration run) is reused rather than duplicated.
 */
export function migrateGroupsToFolders(
  folders: FolderNode[],
  datasets: Dataset[],
  genId: () => string,
): { folders: FolderNode[]; datasets: Dataset[]; createdFolderIds: string[] } {
  const pending = datasets.filter((d) => d.folderId == null && d.group?.trim());
  if (pending.length === 0) return { folders, datasets, createdFolderIds: [] };

  let nextFolders = folders;
  const createdFolderIds: string[] = [];
  const idByName = new Map(childFolders(folders, null).map((f) => [f.name, f.id]));
  for (const d of pending) {
    const name = d.group!.trim();
    if (!idByName.has(name)) {
      const id = genId();
      nextFolders = createFolder(nextFolders, null, name, id);
      idByName.set(name, id);
      createdFolderIds.push(id);
    }
  }

  let nextDatasets = datasets;
  for (const d of pending) {
    nextDatasets = moveDatasetToFolder(nextDatasets, d.id, idByName.get(d.group!.trim())!);
  }
  const pendingIds = new Set(pending.map((d) => d.id));
  nextDatasets = nextDatasets.map((d) => (pendingIds.has(d.id) ? { ...d, group: undefined } : d));

  return { folders: nextFolders, datasets: nextDatasets, createdFolderIds };
}
