// Reflectometry workspace: how one value of a LAYER is shared between the data sets of a film (the rules are in reflWsFamily.ts;
// reflWsSetSharing.ts does the same for a data set's own scale, background, angle offset and broadening). Pure.
//
// The first data set's value is the layer's own cell (`L1.msld`); another data set's own value is its `perSample` cell
// (`S2.L1.msld`); a group is a tie constraint `grp-tie-N`; a number a data set gave up is kept in `layer.kept`.

import {
  GROUP_TIE,
  LETTERS,
  applyFamily,
  chooseStructure,
  dataSetIds,
  familyCell,
  familyValue,
  isGroupTie,
  readFamily,
  setFamilyFree,
  setFamilyLimits,
  setFamilyValue,
  type Choice,
  type Family,
  type Letter,
  type ShareState,
  type Sharing,
} from "./reflWsFamily";
import type { LayerField, SampleId, WsLayer, WsModel, WsParam } from "./reflWsModel";

export { GROUP_TIE, LETTERS, isGroupTie };
export type { Choice, Letter, ShareState, Sharing };
export const dataSets = dataSetIds;

const CELL = /^(?:(S[1-8])\.)?L(\d+)\.([a-z][a-z_]*)$/;

interface Cell {
  sample: SampleId;
  layer: number;
  field: LayerField;
}

function parseCell(name: string): Cell | null {
  const m = CELL.exec(name.trim());
  return m ? { sample: (m[1] ?? "S1") as SampleId, layer: Number(m[2]), field: m[3] as LayerField } : null;
}

const wire = (layer: number, field: LayerField, sample: SampleId): string => `${sample === "S1" ? "" : `${sample}.`}L${layer}.${field}`;

const withLayer = (m: WsModel, id: string, fn: (l: WsLayer) => WsLayer): WsModel => {
  const at = m.layers.findIndex((l) => l.id === id);
  return at < 0 ? m : { ...m, layers: m.layers.map((l, i) => (i === at ? fn(l) : l)) };
};

function putCell(l: WsLayer, field: LayerField, sample: SampleId, p: WsParam): WsLayer {
  return sample === "S1" ? { ...l, [field]: p } : { ...l, perSample: { ...l.perSample, [sample]: { ...l.perSample[sample], [field]: p } } };
}

function dropCell(l: WsLayer, field: LayerField, sample: SampleId): WsLayer {
  const mine = l.perSample[sample];
  if (!mine || mine[field] === undefined) return l;
  const { [field]: _gone, ...rest } = mine;
  const { [sample]: _own, ...others } = l.perSample;
  return { ...l, perSample: Object.keys(rest).length ? { ...others, [sample]: rest } : others };
}

/** Where the cells of layer `layerId`'s `field` live. */
export function layerFamily(layerId: string, field: LayerField): Family {
  const layerOf = (m: WsModel): WsLayer | undefined => m.layers.find((l) => l.id === layerId);
  const index = (m: WsModel): number => m.layers.findIndex((l) => l.id === layerId);
  return {
    wire: (m, id) => wire(index(m), field, id),
    sampleOf: (m, name) => {
      const c = parseCell(name);
      return c && c.layer === index(m) && c.field === field ? c.sample : null;
    },
    own: (m, id) => {
      const l = layerOf(m);
      return l ? (id === "S1" ? l[field] : l.perSample[id]?.[field]) : undefined;
    },
    put: (m, id, p) => withLayer(m, layerId, (l) => putCell(l, field, id, p)),
    drop: (m, id) => withLayer(m, layerId, (l) => dropCell(l, field, id)),
    kept: (m, id) => layerOf(m)?.kept?.[id]?.[field],
    keep: (m, id, p) => withLayer(m, layerId, (l) => ({ ...l, kept: { ...l.kept, [id]: { ...l.kept?.[id], [field]: p } } })),
    blank: { value: 0, vary: false, min: null, max: null },
  };
}

const has = (m: WsModel, layerId: string): boolean => m.layers.some((l) => l.id === layerId);

/** How the value `field` of the layer is shared now, or null when the layer is not there. */
export function readSharing(model: WsModel, layerId: string, field: LayerField): Sharing | null {
  return has(model, layerId) ? readFamily(model, layerFamily(layerId, field)) : null;
}

/** The value a data set shows and fits: its group's. */
export function valueOf(model: WsModel, layerId: string, field: LayerField, sample: SampleId): WsParam | null {
  return has(model, layerId) ? familyValue(model, layerFamily(layerId, field), sample) : null;
}

/** The cell (wire name) that holds a data set's value: where a fit reports it. */
export function cellOf(model: WsModel, layerId: string, field: LayerField, sample: SampleId): string | null {
  return has(model, layerId) ? familyCell(model, layerFamily(layerId, field), sample) : null;
}

/** The model with the value shared as `choice` says, or `{ refused }` (a sentence) when it cannot be, with nothing changed. */
export function applySharing(model: WsModel, layerId: string, field: LayerField, choice: Choice): WsModel | { refused: string } {
  return has(model, layerId) ? applyFamily(model, layerFamily(layerId, field), choice) : model;
}

/** A data set's value typed: the group's value changes, and so do the mirrors of the group's other members. */
export function setSharedValue(model: WsModel, layerId: string, field: LayerField, sample: SampleId, patch: Partial<WsParam>): WsModel {
  return has(model, layerId) ? setFamilyValue(model, layerFamily(layerId, field), sample, patch) : model;
}

/** How a value is shared, leaving fitted or fixed as it is. */
export function chooseSharing(model: WsModel, layerId: string, field: LayerField, choice: Exclude<Choice, { state: "fixed" }>): WsModel | { refused: string } {
  return has(model, layerId) ? chooseStructure(model, layerFamily(layerId, field), choice) : { refused: "That layer is gone." };
}

/** The limits of the value: the same for every group's value. A null is "no limit" (the default bounds apply). */
export function setSharedLimits(model: WsModel, layerId: string, field: LayerField, limits: { min?: number | null; max?: number | null }): WsModel {
  return has(model, layerId) ? setFamilyLimits(model, layerFamily(layerId, field), limits) : model;
}

/** The value fitted or fixed: every group's value at once. */
export function setSharedFree(model: WsModel, layerId: string, field: LayerField, free: boolean): WsModel {
  return has(model, layerId) ? setFamilyFree(model, layerFamily(layerId, field), free) : model;
}

// ── starting states and repairs ─────────────────────────────────────────────

/** A new data set starts with its own magnetic SLD in every film layer: that value differs from field to field. */
export function withSeparateMsld(model: WsModel, sample: SampleId): WsModel {
  if (sample === "S1") return model;
  const last = model.layers.length - 1;
  return {
    ...model,
    layers: model.layers.map((l, i) => (i === 0 || i === last || l.perSample[sample]?.msld ? l : putCell(l, "msld", sample, { ...l.msld }))),
  };
}

const ANY_CELL = /^(?:(S[1-8])\.)?(?:L(\d+)\.[a-z][a-z_]*|scale|background|theta_offset|sample_broadening)$/;

/** Group ties whose data sets or layers are gone are dropped. */
export function healSharing(model: WsModel): WsModel {
  const ids = new Set(model.samples.map((s) => s.id));
  const ok = (name: string): boolean => {
    const m = ANY_CELL.exec(name.trim());
    return !!m && (m[1] === undefined || ids.has(m[1] as SampleId)) && (m[2] === undefined || Number(m[2]) < model.layers.length);
  };
  const constraints = model.constraints.filter((c) => !isGroupTie(c) || (ok(c.target) && ok(c.expr)));
  return constraints.length === model.constraints.length ? model : { ...model, constraints };
}

/** A dead layer given up: the layer no longer declares it (nothing is sent), for every data set, and its group ties go. */
export function undeclareDead(model: WsModel, layerId: string, field: "dead_above" | "dead_below"): WsModel {
  const f = layerFamily(layerId, field);
  const index = model.layers.findIndex((l) => l.id === layerId);
  if (index < 0) return model;
  const layers = model.layers.map((l) => {
    if (l.id !== layerId) return l;
    const { [field]: _gone, ...rest } = l;
    const without = (cells: WsLayer["perSample"] | undefined): WsLayer["perSample"] =>
      Object.fromEntries(Object.entries(cells ?? {}).map(([s, own]) => [s, Object.fromEntries(Object.entries(own ?? {}).filter(([k]) => k !== field))]).filter(([, own]) => Object.keys(own as object).length > 0));
    return { ...rest, perSample: without(l.perSample), ...(l.kept ? { kept: without(l.kept) } : {}) } as WsLayer;
  });
  const constraints = model.constraints.filter((c) => !(isGroupTie(c) && f.sampleOf(model, c.target) !== null));
  return { ...model, layers, constraints };
}
