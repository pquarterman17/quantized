// Reflectometry workspace: the edits of the Data tab on the model. Pure: no React, no store.
//
// A DATA SET is a sample of the model (S1 to S8 on the wire; the screen never says so) with the cross sections fitted
// against it. Its name is the sample's `label`. Switching a cross section off keeps it in `data`: everything that fits,
// previews or exports reads `activeModel` (lib/reflWsActive), so nothing is lost when it is switched on again.

import { appendSample, dropSample } from "../../../lib/reflWsLayerOps";
import { removeDataSet } from "../../../lib/reflWsRemoveSet";
import type { CoreField, LayerField, SampleId, WsData, WsLayer, WsModel, WsParam } from "../../../lib/reflWsModel";
import { MAX_CHANNELS } from "../reflectivity/reflFitData";
import type { DataSetSpec } from "./reflWsGroups";

export interface DataSetView {
  id: SampleId;
  name: string;
  /** Its cross sections: the index in `model.data`, and the row. */
  rows: { index: number; data: WsData }[];
  /** All, some or none of its cross sections are on. */
  on: "all" | "some" | "none";
}

/** The data sets of the model, in sample order; a sample with no cross section is not shown. */
export function dataSetViews(m: WsModel): DataSetView[] {
  return m.samples.flatMap((s) => {
    const rows = m.data.flatMap((data, index) => (data.sample === s.id ? [{ index, data }] : []));
    if (rows.length === 0) return [];
    const n = rows.filter((r) => !r.data.off).length;
    return [{ id: s.id, name: s.label, rows, on: n === rows.length ? ("all" as const) : n === 0 ? ("none" as const) : ("some" as const) }];
  });
}

const patchRow = (m: WsModel, test: (d: WsData, i: number) => boolean, patch: (d: WsData) => WsData): WsModel => {
  let hit = false;
  const data = m.data.map((d, i) => {
    if (!test(d, i)) return d;
    const next = patch(d);
    if (next !== d) hit = true;
    return next;
  });
  return hit ? { ...m, data } : m;
};

const withOff = (d: WsData, off: boolean): WsData => {
  if (off === (d.off === true)) return d;
  if (off) return { ...d, off: true };
  const { off: _gone, ...rest } = d;
  return rest;
};

/** Every cross section of a data set on or off. */
export const setOff = (m: WsModel, id: SampleId, off: boolean): WsModel => patchRow(m, (d) => d.sample === id, (d) => withOff(d, off));

/** One cross section on or off. */
export const rowOff = (m: WsModel, index: number, off: boolean): WsModel => patchRow(m, (_, i) => i === index, (d) => withOff(d, off));

/** One cross section's own Q window (null = the window of the data settings). */
export function rowWindow(m: WsModel, index: number, w: { qMin?: number | null; qMax?: number | null }): WsModel {
  return patchRow(
    m,
    (_, i) => i === index,
    (d) => {
      const c = { ...d.channel };
      for (const k of ["qMin", "qMax"] as const) {
        if (!(k in w)) continue;
        const v = w[k];
        if (v == null) delete c[k];
        else c[k] = v;
      }
      return JSON.stringify(c) === JSON.stringify(d.channel) ? d : { ...d, channel: c };
    },
  );
}

/** A data set's name; a blank name leaves it as it was. */
export function rename(m: WsModel, id: SampleId, name: string): WsModel {
  const label = name.trim();
  if (!label) return m;
  const hit = m.samples.find((s) => s.id === id);
  if (!hit || hit.label === label) return m;
  return { ...m, samples: m.samples.map((s) => (s.id === id ? { ...s, label } : s)) };
}

const polarised = (rows: readonly WsData[]): boolean => rows.some((d) => d.channel.spin !== "none");

/** A polarised data set's magnetic SLD starts separate: its own copy of each film row's value, so the fit moves them apart. */
function seedMagnetic(m: WsModel, id: SampleId): WsModel {
  if (id === "S1" || !polarised(m.data.filter((d) => d.sample === id))) return m;
  const layers = m.layers.map((l, i): WsLayer => {
    if (i === 0 || l.perSample[id]?.msld) return l;
    return { ...l, perSample: { ...l.perSample, [id]: { ...l.perSample[id], msld: { ...l.msld } } } };
  });
  return { ...m, layers };
}

/** Bind data: the data sets replace what was bound, one sample each, S1 first. Samples beyond what is needed go, with their
 *  own values; the ones kept keep theirs. At most 8 data sets and 32 cross sections: the rest is left out, and `skipped` counts it. */
export function bindSpecs(m: WsModel, specs: readonly DataSetSpec[]): { model: WsModel; skipped: number } {
  const kept = specs.slice(0, 8);
  const rows: WsData[] = [];
  let skipped = specs.length - kept.length;
  kept.forEach((s, k) => {
    const id = `S${k + 1}` as SampleId;
    for (const channel of s.channels) {
      if (rows.length >= MAX_CHANNELS) skipped++;
      else rows.push({ channel, sample: id });
    }
  });
  let next: WsModel = { ...m, data: rows };
  for (const s of m.samples) if (s.id !== "S1" && !kept[Number(s.id.slice(1)) - 1]) next = dropSample(next, s.id);
  for (let k = next.samples.length; k < kept.length; k++) {
    const added = appendSample(next);
    if (!added) break;
    next = added.model;
  }
  // The sample ids in use are S1..Sk in order; a gap (S3 kept, S2 dropped) is filled by the next one added.
  const samples = [...next.samples]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((s) => {
      const k = Number(s.id.slice(1)) - 1;
      return kept[k] ? { ...s, label: kept[k].name } : s;
    });
  next = { ...next, samples };
  for (const s of samples) next = seedMagnetic(next, s.id);
  return { model: next, skipped };
}

/** "+ Data set": more data sets after the ones bound. `skipped` counts what did not fit (8 data sets, 32 cross sections). */
export function addSpecs(m: WsModel, specs: readonly DataSetSpec[]): { model: WsModel; skipped: number } {
  let next = m;
  let skipped = 0;
  for (const s of specs) {
    if (next.data.length + s.channels.length > MAX_CHANNELS) {
      skipped++;
      continue;
    }
    const added = appendSample(next);
    if (!added) {
      skipped++;
      continue;
    }
    next = {
      ...added.model,
      samples: added.model.samples.map((x) => (x.id === added.id ? { ...x, label: s.name } : x)),
      data: [...added.model.data, ...s.channels.map((channel): WsData => ({ channel, sample: added.id }))],
    };
    next = seedMagnetic(next, added.id);
  }
  return { model: next, skipped };
}

/** Take a data set away with its cross sections and its own values. The last one cannot go: the model needs data to fit. */
export function removeSet(m: WsModel, id: SampleId): WsModel {
  // The first data set may go too: the next one takes its place as the primary and the shared values stay (lib/reflWsRemoveSet).
  return removeDataSet(m, id);
}

/** Move one cross section to another data set, or to a new one ("new"). The data set it leaves may end up empty and go. */
export function moveRow(m: WsModel, index: number, to: SampleId | "new"): WsModel {
  const row = m.data[index];
  if (!row || row.sample === to) return m;
  let next = m;
  let target = to;
  if (to === "new") {
    const added = appendSample(m);
    if (!added) return m;
    next = { ...added.model, samples: added.model.samples.map((s) => (s.id === added.id ? { ...s, label: `${m.samples.find((x) => x.id === row.sample)?.label ?? "Data set"} 2` } : s)) };
    target = added.id;
  }
  const data = next.data.map((d, i) => (i === index ? { ...d, sample: target as SampleId } : d));
  next = seedMagnetic({ ...next, data }, target as SampleId);
  // A data set left with no cross section goes, with its own values; if it was the first, the next takes its place.
  const left = row.sample;
  if (!next.data.some((d) => d.sample === left)) next = removeDataSet(next, left);
  return next;
}

const STRUCTURE: readonly CoreField[] = ["thickness", "sld", "isld", "roughness"];

/** Does this data set have a structure of its own (any thickness, SLD, absorption or roughness that is its own)? */
export function isDifferentFilm(m: WsModel, id: SampleId): boolean {
  return id !== "S1" && m.layers.some((l) => STRUCTURE.some((f) => l.perSample[id]?.[f] !== undefined));
}

/** "This is a different film": the data set gets its own structure values, starting from the shared ones (or the numbers it had
 *  before); turned off, they are set aside and it follows the shared structure again. The magnetic SLD and the angle are the data set's own either way. */
export function setDifferentFilm(m: WsModel, id: SampleId, on: boolean): WsModel {
  if (id === "S1" || on === isDifferentFilm(m, id)) return m;
  const layers = m.layers.map((l): WsLayer => {
    const cells: Partial<Record<LayerField, WsParam>> = { ...l.perSample[id] };
    const kept: Partial<Record<LayerField, WsParam>> = { ...l.kept?.[id] };
    for (const f of STRUCTURE) {
      if (on) cells[f] = cells[f] ?? kept[f] ?? { ...l[f] };
      else {
        if (cells[f]) kept[f] = cells[f];
        delete cells[f];
      }
    }
    const perSample = { ...l.perSample };
    if (Object.keys(cells).length) perSample[id] = cells;
    else delete perSample[id];
    return { ...l, perSample, ...(Object.keys(kept).length ? { kept: { ...l.kept, [id]: kept } } : {}) };
  });
  return { ...m, layers };
}
