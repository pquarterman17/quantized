// The model pane's handle on how values are shared, as the layer table's rows take it (pure types; ModelPane builds one).
import type { MagUnit } from "../../../lib/reflMagUnit";
import type { FitCell, SetInfo } from "./reflWsCells";
import type { Choice, Sharing } from "./reflWsSharing";
import type { LayerField, SampleId, WsParam } from "./reflWsTypes";

export interface RowSharing {
  /** The data set whose values the table shows. */
  shown: SampleId;
  sets: SetInfo[];
  /** The data sets that are switched on: how a value is shared is offered only with two or more. */
  onSets: SetInfo[];
  unit: MagUnit;
  fits: ReadonlyMap<string, FitCell>;
  read: (layerId: string, field: LayerField) => Sharing | null;
  /** The value of the shown data set. */
  param: (layerId: string, field: LayerField) => WsParam | null;
  /** The wire name of the cell the shown data set's value is fitted in. */
  cell: (layerId: string, field: LayerField) => string | null;
  value: (layerId: string, field: LayerField, stored: number) => void;
  /** Why this value cannot be moved by a slider or a drag (a constraint, a graded SLD, a drifting period), or null. */
  lock?: (layerId: string, field: LayerField) => string | null;
  /** The box beside the number: fitted or fixed, and nothing else. */
  setFree: (layerId: string, field: LayerField, on: boolean) => void;
  /** How the value is shared between data sets (fitted or fixed as it is). Returns why it was refused, or null. */
  share: (layerId: string, field: LayerField, choice: Exclude<Choice, { state: "fixed" }>) => string | null;
  /** A dead layer given up (the layer declares none again). */
  unset?: (layerId: string, field: LayerField) => void;
  limits: (layerId: string, field: LayerField, p: { min?: number | null; max?: number | null }) => void;
}
