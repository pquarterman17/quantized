// Reflectometry workspace: pure edits of a WsModel's layer rows. The store
// (store/reflWorkspace.ts) calls these; they never mutate and return the SAME
// model when nothing changes.
//
// Identity lives in `WsLayer.id`, position in the array. Everything a layer
// carries (its own values, its per-sample overrides, its knot settings) is
// inside the row, so reordering moves it all together. The one place a layer's
// position is written down outside its row is a constraint's text
// ("L2.thickness"): every op that moves, inserts or removes a row rewrites
// those positional references so a constraint keeps pointing at the same layer.
// A constraint that names a removed layer is dropped with it (see
// `constraintsLostByRemoving` to warn first).

import type { LayerField, SampleId, WsConstraint, WsLayer, WsModel, WsParam, WsRepeat } from "./reflWsModel";
import { exprNames } from "./reflWsConstraints";
import { healSharing, withSeparateMsld } from "./reflWsSharing";
import { repeatsAfterDelete, repeatsAfterInsert, repeatsAfterMove } from "./reflWsRepeat";

/** A layer name as it can be written in a constraint: letters, digits and
 *  underscores only (other runs become one underscore). */
export function layerAlias(name: string): string {
  const a = name.trim().replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  return /^\d/.test(a) ? `_${a}` : a;
}

const POSITIONAL = /^(S[1-8]\.)?L(\d+)\.(.+)$/;

/** Rewrite the positional layer references (`L2.`, `S3.L2.`) in `text`
 *  through `map` (old index -> new index, or null when the layer is gone).
 *  Returns null when a reference is to a removed layer; the same string when
 *  nothing changed or the text does not parse. */
export function remapLayerRefs(text: string, map: (index: number) => number | null): string | null {
  const found = exprNames(text);
  if (!Array.isArray(found)) return text;
  let out = text;
  for (const span of [...found].reverse()) {
    const m = POSITIONAL.exec(span.name);
    if (!m) continue;
    const next = map(Number(m[2]));
    if (next === null) return null;
    const replaced = `${m[1] ?? ""}L${next}.${m[3]}`;
    out = out.slice(0, span.start) + replaced + out.slice(span.end);
  }
  return out;
}

/** The constraints with their positional references rewritten; those that
 *  name a removed layer are dropped. The SAME array when nothing changed. */
export function remapConstraints(constraints: WsConstraint[], map: (index: number) => number | null): WsConstraint[] {
  let changed = false;
  const out: WsConstraint[] = [];
  for (const c of constraints) {
    const target = remapLayerRefs(c.target, map);
    const expr = remapLayerRefs(c.expr, map);
    if (target === null || expr === null) {
      changed = true;
      continue;
    }
    if (target !== c.target || expr !== c.expr) {
      changed = true;
      out.push({ ...c, target, expr });
    } else out.push(c);
  }
  return changed ? out : constraints;
}

/** Rewrite the `B.L{i}` references of the constraints through `map` (old index to new, null = layer gone; those constraints go). */
export function remapSecondRefs(constraints: WsConstraint[], map: (i: number) => number | null): WsConstraint[] {
  const out: WsConstraint[] = [];
  for (const c of constraints) {
    let gone = false;
    const re = (text: string): string =>
      text.replace(/\bB\.L(\d+)\./g, (_all, d: string) => {
        const next = map(Number(d));
        if (next === null) gone = true;
        return `B.L${next ?? d}.`;
      });
    const target = re(c.target);
    const expr = re(c.expr);
    if (!gone) out.push(target === c.target && expr === c.expr ? c : { ...c, target, expr });
  }
  return out;
}

/** The constraints removing the film row `id` would drop. */
export function constraintsLostByRemoving(model: WsModel, id: string): WsConstraint[] {
  const at = model.layers.findIndex((l) => l.id === id);
  if (at < 0) return [];
  const kept = remapConstraints(model.constraints, (i) => (i === at ? null : i));
  return model.constraints.filter((c) => !kept.some((k) => k.id === c.id));
}

function nextLayerId(layers: WsLayer[]): string {
  let n = layers.length;
  const used = new Set(layers.map((l) => l.id));
  while (used.has(`layer-${n}`)) n++;
  return `layer-${n}`;
}

const withLayers = (m: WsModel, layers: WsLayer[], constraints = m.constraints, repeats: WsRepeat[] | null | "keep" = "keep"): WsModel => {
  const next: WsModel = { ...m, layers, constraints };
  if (repeats !== "keep") {
    if (repeats) next.repeats = repeats;
    else delete next.repeats;
  }
  return next;
};

/** Insert a new film row after `afterId` (never after the substrate), copying
 *  the neighbouring film row's values. */
export function insertLayer(m: WsModel, afterId: string): { model: WsModel; id: string } | null {
  const at = m.layers.findIndex((l) => l.id === afterId);
  if (at < 0) return null;
  const index = Math.min(at + 1, m.layers.length - 1);
  const template = m.layers[Math.max(1, Math.min(at, m.layers.length - 2))];
  const fresh: WsLayer = {
    ...template,
    id: nextLayerId(m.layers),
    name: "New layer",
    perSample: {},
    kept: undefined,
    graded: undefined,
    knotSettings: undefined,
    sldPending: undefined,
    sldProbe: undefined,
  };
  const layers = [...m.layers.slice(0, index), fresh, ...m.layers.slice(index)];
  const constraints = remapConstraints(m.constraints, (i) => (i >= index ? i + 1 : i));
  const repeats = repeatsAfterInsert(m.repeats, layers, afterId, fresh.id) ?? null;
  return { model: withLayers(m, layers, constraints, repeats), id: fresh.id };
}

/** Remove a film row (not the ambient, not the substrate). */
export function deleteLayer(m: WsModel, id: string): WsModel {
  const at = m.layers.findIndex((l) => l.id === id);
  if (at <= 0 || at >= m.layers.length - 1) return m;
  const constraints = remapConstraints(m.constraints, (i) => (i === at ? null : i > at ? i - 1 : i));
  return withLayers(
    m,
    m.layers.filter((_, i) => i !== at),
    constraints,
    repeatsAfterDelete(m.repeats, id) ?? null,
  );
}

/** Move a film row to `toIndex` (clamped between the ambient and substrate). */
export function reorderLayer(m: WsModel, id: string, toIndex: number): WsModel {
  const from = m.layers.findIndex((l) => l.id === id);
  if (from <= 0 || from >= m.layers.length - 1) return m;
  const to = Math.max(1, Math.min(m.layers.length - 2, Math.trunc(toIndex)));
  if (to === from) return m;
  const layers = [...m.layers];
  const [row] = layers.splice(from, 1);
  layers.splice(to, 0, row);
  const map = (i: number): number => {
    if (i === from) return to;
    if (from < to && i > from && i <= to) return i - 1;
    if (from > to && i >= to && i < from) return i + 1;
    return i;
  };
  return withLayers(m, layers, remapConstraints(m.constraints, map), repeatsAfterMove(m.repeats, m.layers, layers, id, to) ?? null);
}

const same = (a: WsParam, b: WsParam): boolean =>
  a.value === b.value && a.vary === b.vary && a.min === b.min && a.max === b.max;

/** Patch one parameter. `sample` absent or "S1" edits the row itself; another
 *  sample edits (creating it from the primary value if needed) its override. */
export function patchLayerParam(
  m: WsModel,
  layerId: string,
  field: LayerField,
  patch: Partial<WsParam>,
  sample: SampleId = "S1",
): WsModel {
  const at = m.layers.findIndex((l) => l.id === layerId);
  if (at < 0) return m;
  const layer = m.layers[at];
  const own = sample === "S1" ? layer[field] : layer.perSample[sample]?.[field];
  const current = own ?? layer[field] ?? { value: 0, vary: false, min: null, max: null };
  const merged: WsParam = { ...current, ...patch };
  if (same(current, merged) && own) return m;
  const updated: WsLayer =
    sample === "S1"
      ? { ...layer, [field]: merged }
      : { ...layer, perSample: { ...layer.perSample, [sample]: { ...layer.perSample[sample], [field]: merged } } };
  return withLayers(
    m,
    m.layers.map((l, i) => (i === at ? updated : l)),
  );
}

/** Make a sample's cell follow the primary again (drop its override). */
export function clearSampleOverride(m: WsModel, layerId: string, field: LayerField, sample: SampleId): WsModel {
  const at = m.layers.findIndex((l) => l.id === layerId);
  const cells = at < 0 ? undefined : m.layers[at].perSample[sample];
  if (!cells || !(field in cells)) return m;
  const { [field]: _gone, ...rest } = cells;
  const perSample = { ...m.layers[at].perSample };
  if (Object.keys(rest).length) perSample[sample] = rest;
  else delete perSample[sample];
  return withLayers(
    m,
    m.layers.map((l, i) => (i === at ? { ...l, perSample } : l)),
  );
}

/** Rename a layer. Constraints that named it by its old alias follow it. */
export function renameLayer(m: WsModel, layerId: string, name: string): WsModel {
  const at = m.layers.findIndex((l) => l.id === layerId);
  if (at < 0 || m.layers[at].name === name) return m;
  const oldAlias = layerAlias(m.layers[at].name);
  const newAlias = layerAlias(name);
  const unique = oldAlias !== "" && m.layers.filter((l) => layerAlias(l.name) === oldAlias).length === 1;
  const swap = (text: string): string => {
    const found = exprNames(text);
    if (!unique || newAlias === "" || !Array.isArray(found)) return text;
    let out = text;
    for (const span of [...found].reverse()) {
      const m2 = /^([A-Za-z_][A-Za-z0-9_]*)(\..+)$/.exec(span.name);
      if (m2 && m2[1] === oldAlias && !POSITIONAL.test(span.name)) {
        out = out.slice(0, span.start) + newAlias + m2[2] + out.slice(span.end);
      }
    }
    return out;
  };
  let constraints = m.constraints;
  if (unique && newAlias !== "" && newAlias !== oldAlias) {
    constraints = m.constraints.map((c) => {
      const target = swap(c.target);
      const expr = swap(c.expr);
      return target === c.target && expr === c.expr ? c : { ...c, target, expr };
    });
    if (constraints.every((c, i) => c === m.constraints[i])) constraints = m.constraints;
  }
  return withLayers(
    m,
    m.layers.map((l, i) => (i === at ? { ...l, name } : l)),
    constraints,
  );
}

/** The sample a constraint target belongs to (`S2.L1.sld`, `Ni.sld[@S2]`), null for the primary. */
export function targetSample(target: string): SampleId | null {
  const suffix = /\[@(S[1-8])\]$/.exec(target);
  const prefix = /^(S[1-8])\./.exec(target);
  const id = (suffix?.[1] ?? prefix?.[1]) as SampleId | undefined;
  return id && id !== "S1" ? id : null;
}

/** Add a sample (S2.. in order of first free id), or null when all eight are used. */
export function appendSample(m: WsModel): { model: WsModel; id: SampleId } | null {
  for (let k = 2; k <= 8; k++) {
    const id = `S${k}` as SampleId;
    if (!m.samples.some((s) => s.id === id)) {
      // A new data set starts with its own scale (the beam on each measurement differs) and its own magnetic SLD; its background
      // is the shared one. Both are the value the others have now, not fitted until the menu says so.
      const own = { scale: { ...m.globals.scale } };
      return { model: withSeparateMsld({ ...m, samples: [...m.samples, { id, label: `Sample ${k}`, ...own }] }, id), id };
    }
  }
  return null;
}

/** Remove a sample: its overrides go, its data reverts to S1, constraints that target it go. */
export function dropSample(m: WsModel, id: SampleId): WsModel {
  if (id === "S1" || !m.samples.some((s) => s.id === id)) return m;
  const strip = (l: WsLayer): WsLayer => {
    if (!(id in l.perSample)) return l;
    const { [id]: _gone, ...rest } = l.perSample;
    const { [id]: _kept, ...keptRest } = l.kept ?? {};
    return { ...l, perSample: rest, kept: l.kept ? keptRest : undefined };
  };
  return healSharing({
    ...m,
    samples: m.samples.filter((s) => s.id !== id),
    layers: m.layers.map(strip),
    data: m.data.map((d) => (d.sample === id ? { ...d, sample: "S1" as SampleId } : d)),
    constraints: m.constraints.filter((c) => targetSample(c.target) !== id),
  });
}

/** The constraints that make a mixture's incident medium and substrate follow the first stack's (the defaults of calc/refl_mixture). */
export function mixtureDefaultTies(firstCount: number, secondCount: number, idPrefix = "mix-tie"): WsConstraint[] {
  const out: WsConstraint[] = [];
  const add = (target: string, expr: string): void => {
    out.push({ id: `${idPrefix}-${target}`, target, expr });
  };
  add("B.L0.sld", "L0.sld");
  add(`B.L${secondCount - 1}.sld`, `L${firstCount - 1}.sld`);
  add(`B.L${secondCount - 1}.roughness`, `L${firstCount - 1}.roughness`);
  return out;
}
