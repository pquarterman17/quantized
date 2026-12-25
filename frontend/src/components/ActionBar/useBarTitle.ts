// The name the bar shows for the window it acts on: the title that window's own title bar has.

import { useApp } from "../../store/useApp";

export function useBarTitle(ref: string | null): string {
  const name = useApp((s) => {
    if (ref === null) return null;
    if (ref === "data") return "Data";
    const win = s.plotWindows.find((w) => `plot:${w.id}` === ref);
    return win ? win.title || s.datasets.find((d) => d.id === (win.document?.bindings.datasetId ?? win.datasetId))?.name || "Untitled graph" : null;
  });
  return name ?? "No window";
}
