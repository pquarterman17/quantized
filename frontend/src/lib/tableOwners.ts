// Which curve a results table belongs to (session-only, like `store/fitTableLinks`; nothing is saved).
//
// "Add results table to graph" records the dataset and Y channel of the fit curve the table was made
// for. A view that shows a plot as several panels (stacked channels, a panel grid) puts the table on
// the panel that holds that curve (lib/layerPanels). A table with no record here (opened from a file,
// or made before this session's fit) has no owner: such a view leaves it out and says so, never
// guessing a panel from the table's place in the layer list. Keyed by layer id, so an undo that brings
// the layer back finds its owner again.

export interface TableOwner {
  datasetId: string;
  yKey: number;
}

const owners = new Map<string, TableOwner>();

export function rememberTableOwner(layerId: string, owner: TableOwner | null): void {
  if (owner) owners.set(layerId, owner);
  else owners.delete(layerId);
}

export const tableOwnerOf = (layerId: string): TableOwner | undefined => owners.get(layerId);

/** Test helper: forget every owner. */
export function resetTableOwners(): void {
  owners.clear();
}
