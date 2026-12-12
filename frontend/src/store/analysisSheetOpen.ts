// Open a curve fit or fit report sheet found by the Analysis Center search: the Library's own open of its
// worksheet row. Its own module because analysisCenterRun.ts is in the eager bundle, which has no headroom.

import { useApp } from "./useApp";

export function openAnalysisSheet(datasetId: string): void {
  useApp.getState().openFromLibrary(datasetId);
}
