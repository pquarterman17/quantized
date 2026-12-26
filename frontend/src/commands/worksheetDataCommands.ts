// The bodies of Data > Sort worksheet… and Add column (bundle diet): they only
// run after a pick, so they load then (commands/dataCommands.ts).

import type { StoreGet } from "../lib/exportActive";

const loadFailed = (s: StoreGet) => () => s().setStatus("couldn't load the worksheet tools — try again", "danger");

/** Data > Sort worksheet…: the header menu's dialog, on the active dataset. */
export async function sortWorksheetCommand(s: StoreGet): Promise<void> {
  const ds = s().datasets.find((d) => d.id === s().activeId);
  if (!ds) return;
  try {
    const [dialogs, text] = await Promise.all([
      import("../components/Stage/worksheet/worksheetDialogs"),
      import("../components/Stage/worksheet/textColumns"),
    ]);
    await dialogs.sortWorksheetDialog(ds, String(ds.data.metadata?.["x_column_name"] ?? "X"), text.worksheetTextColumns(ds.data, ds.pending));
  } catch {
    loadFailed(s)();
  }
}

/** Data > Add column: append a blank column after the last data column (the header menu's "Add new column"). */
export async function addColumnCommand(s: StoreGet): Promise<void> {
  const ds = s().datasets.find((d) => d.id === s().activeId);
  if (!ds) return;
  try {
    const m = await import("../store/worksheetColumns");
    m.insertColumn(ds.id, ds.data.labels.length); // clamped to the last base column
  } catch {
    loadFailed(s)();
  }
}
