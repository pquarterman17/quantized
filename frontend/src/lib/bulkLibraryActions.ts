// The bulk Tag / Move / Export prompts, shared by the selection bar and the multi-selection row menu.
// The caller passes the dialog in: lib/ does not import components/ at run time.

type Field = { key: string; label: string; type: "text"; default: string } | { key: string; label: string; type: "select"; default: string; options: string[] };
type Ask = (title: string, fields: Field[], opts: { confirmLabel: string }) => Promise<Record<string, unknown> | null>;

import { childFolders } from "./foldertree";
import { onLoadFailure, runLazy } from "./runLazy";
import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";

const ROOT = "(top level)";

export async function moveSelectionDialog(ask: Ask, ids: readonly string[]): Promise<void> {
  const n = ids.length;
  const folders = useApp.getState().folders;
  const picked = await ask(`Move ${n} selected to…`, [
    { key: "folder", label: "Folder", type: "select", default: ROOT, options: [ROOT, ...childFolders(folders, null).map((f) => f.name)] },
  ], { confirmLabel: "Move" });
  if (!picked) return;
  const dest = String(picked.folder);
  const target = dest === ROOT ? null : (folders.find((f) => f.name === dest)?.id ?? null);
  useApp.getState().moveDatasetsToFolder([...ids], target);
  toast(`moved ${n} dataset(s) to ${dest === ROOT ? "top level" : `"${dest}"`}`);
}

export async function tagSelectionDialog(ask: Ask, ids: readonly string[]): Promise<void> {
  const picked = await ask(`Tag ${ids.length} selected`, [{ key: "tag", label: "Tag", type: "text", default: "" }], { confirmLabel: "Tag" });
  const tag = picked ? String(picked.tag).trim() : "";
  if (!tag) return;
  // PR L (L0.56): ONE undo entry for the batch. A dataset can vanish while the dialog is open, so the toast
  // reports the store's applied count and stays silent at 0.
  const updated = useApp.getState().batchEditDatasetMetadata([...ids], { addTags: [tag] });
  if (updated > 0) toast(`tagged ${updated} dataset(s) "${tag}"`);
}

/** folderOps loads on the click; runLazy toasts a failed chunk load. One dataset's file is named after it. */
export function exportSelection(ids: readonly string[]): void {
  const name = ids.length === 1 ? useApp.getState().datasets.find((d) => d.id === ids[0])?.name : undefined;
  const file = name?.replace(/\.[A-Za-z][A-Za-z0-9]{0,4}$/, "").replace(/[^A-Za-z0-9._-]/g, "_") || `selection-${ids.length}`;
  void runLazy("Loading dataset export…", () => import("../components/Library/folderOps")).then(
    (m) => m.exportDatasets([...ids], `${file}.csv`, ""),
    onLoadFailure,
  );
}
