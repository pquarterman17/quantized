// Say so when a saved list comes back shorter than the file holds it: the next
// Save would write the file without the missing entries. Only lists whose
// reader keeps one entry per valid record count. (Saved regions name their own.)

/** A figure from a newer release already has its own warning: not counted again. */
const NEWER_FIGURE = "skipped saved FigureDocument";

const LISTS = [
  ["editableFigures", "figure"],
  ["figureDocs", "figure document"],
  ["pages", "figure page"],
  ["originFigures", "imported Origin figure"],
  ["smartFolders", "smart folder"],
  ["collections", "collection"],
  ["savedPlotSpecs", "saved graph"],
  ["plotRecipes", "plot recipe"],
  ["savedSampleProfiles", "sample profile"],
  ["savedRecodeMappings", "recode mapping"],
  ["projectNotes", "project note"],
] as const;

export function droppedEntryWarnings(file: Record<string, unknown>, read: { migrationWarnings: readonly string[] }): string[] {
  return LISTS.flatMap(([key, noun]) => {
    const saved = file[key];
    const kept = (read as unknown as Record<string, unknown>)[key];
    const named = key === "editableFigures" ? read.migrationWarnings.filter((w) => w.startsWith(NEWER_FIGURE)).length : 0;
    const lost = Array.isArray(saved) && Array.isArray(kept) ? saved.length - kept.length - named : 0;
    return lost > 0 ? [`${lost} ${noun} entr${lost === 1 ? "y" : "ies"} could not be read; saving over this file would remove ${lost === 1 ? "it" : "them"}`] : [];
  });
}
