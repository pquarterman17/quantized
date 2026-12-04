// The entry points of the matrix actions (worksheet cell menu, the Map tab's matrix menu). Each loads its code on first use, so a
// worksheet or a map that never asks pays nothing (the same shape as worksheet/extractRowsAskLaunch.ts).

import { onLoadFailure, runLazy } from "../../lib/runLazy";

const dialogs = () => runLazy("Loading matrix tools…", () => import("../../store/matrixDialogs"));
const actions = () => runLazy("Loading matrix tools…", () => import("../../store/matrixActions"));

export const mapFromRangeLaunch = (datasetId: string, rows: readonly number[], cols: readonly number[]): void =>
  void dialogs().then((m) => m.mapFromRangeAsking(datasetId, rows, cols), onLoadFailure);
export const xyzToMatrixLaunch = (datasetId: string): void => void dialogs().then((m) => m.xyzToMatrixAsking(datasetId), onLoadFailure);
export const setLimitsLaunch = (datasetId: string): void => void dialogs().then((m) => m.setLimitsAsking(datasetId), onLoadFailure);
export const setSizeLaunch = (datasetId: string): void => void dialogs().then((m) => m.setSizeAsking(datasetId), onLoadFailure);
export const updateFromWorksheetLaunch = (id: string): void => void actions().then((m) => void m.updateFromWorksheet(id), onLoadFailure);
export const convertToXyzLaunch = (id: string): void => void actions().then((m) => void m.convertToXyz(id), onLoadFailure);
export const convertToBlockLaunch = (id: string): void => void actions().then((m) => void m.convertToBlock(id), onLoadFailure);
