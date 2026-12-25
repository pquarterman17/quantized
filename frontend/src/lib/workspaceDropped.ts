// Say so when a saved list comes back shorter than the file holds it: the next
// Save would write the file without the missing entries. Only lists whose
// reader keeps one entry per valid record, and does not already warn, count.

const LISTS = [
  ["reports", "report"],
  ["figureDocs", "figure document"],
  ["pages", "figure page"],
  ["originFigures", "imported Origin figure"],
  ["smartFolders", "smart folder"],
  ["collections", "collection"],
  ["savedPlotSpecs", "saved graph"],
  ["plotRecipes", "plot recipe"],
] as const;

export function droppedEntryWarnings(file: Record<string, unknown>, read: object): string[] {
  return LISTS.flatMap(([key, noun]) => {
    const saved = file[key];
    const kept = (read as Record<string, unknown>)[key];
    const lost = Array.isArray(saved) && Array.isArray(kept) ? saved.length - kept.length : 0;
    return lost > 0 ? [`${lost} saved ${noun} entr${lost === 1 ? "y" : "ies"} could not be read; saving over this file would remove ${lost === 1 ? "it" : "them"}`] : [];
  });
}
