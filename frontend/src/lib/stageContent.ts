// Is there anything for the stage to draw? False is the empty project: the welcome card shows and nothing
// floats (Stage, LayoutHost), and Float all / Tile all are off (store/windowLayoutActions.ts).

type Listed = readonly unknown[];

export function hasStageContent(s: {
  datasets: Listed;
  plotWindows: readonly { kind: string }[];
  pages: Listed;
  reports: Listed;
  analysisResults: Listed;
  originFigures: Listed;
  editableFigures: Listed;
  figureDocs: Listed;
}): boolean {
  return (
    s.datasets.length > 0 ||
    // A snapshot window always carries its frozen bundle (sanitizePlotWindows drops one without).
    s.plotWindows.some((w) => w.kind === "snapshot") ||
    [s.pages, s.reports, s.analysisResults, s.originFigures, s.editableFigures, s.figureDocs].some((list) => list.length > 0)
  );
}
