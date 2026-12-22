// Reflectometry workspace: which measured curves belong to one DATA SET (one field, temperature or instrument), decided when
// files are bound. Pure: no React, no store.
//
//   - the files of one refl1d stem (`film.refl.datA` to `.datD`) are the cross sections of one data set (`groupDataSets`);
//   - one file is one data set, unless its columns say otherwise: spin columns that differ in a leading name
//     (`R1++ R1-- R2++ R2--`) are one data set per name, which is how one file holds the same film at several fields;
//   - anything else is a data set of its own.
//
// The user can move any cross section to another data set by hand afterwards (reflWsDataOps).

import type { Dataset } from "../../../lib/types";
import { groupDataSets, refl1dStem } from "../../../lib/reflDataSets";
import { defaultChannels, type ChannelBinding } from "../reflectivity/reflFitData";

/** One data set as it will be bound: its name and its cross sections. */
export interface DataSetSpec {
  name: string;
  channels: ChannelBinding[];
}

const SPIN_TAIL = /\s*(?:\+\+|--|\+-|-\+|pp|mm|pm|mp|up|down)$/i;

/** The name a column carries before its spin ("R1++" gives "R1", "R++" gives "R"). */
export function columnStem(label: string): string {
  return label.trim().replace(SPIN_TAIL, "").trim();
}

/** One file's curves as data sets: one per column stem when the file holds several, else one. */
export function splitFile(ds: Dataset, channels: readonly ChannelBinding[]): DataSetSpec[] {
  const labels = ds.data.labels ?? [];
  const stems = channels.map((c) => columnStem(labels[c.rCol] ?? ""));
  const distinct = [...new Set(stems)];
  // Only a clean split counts: every stem has a name, and every data set has the same cross sections count (a file whose
  // columns merely differ in how they are spelled is still one data set).
  const sizes = distinct.map((s) => stems.filter((x) => x === s).length);
  const clean = distinct.length > 1 && distinct.every((s) => s !== "") && sizes.every((n) => n === sizes[0]);
  if (!clean) return [{ name: ds.name, channels: [...channels] }];
  return distinct.map((stem) => ({ name: stem, channels: channels.filter((_, i) => stems[i] === stem) }));
}

/** The data sets of `files` (the files being bound together), in order. */
export function specsOf(files: readonly Dataset[]): DataSetSpec[] {
  const per = files.map((ds) => ({ ds, channels: defaultChannels(ds) }));
  const groups = groupDataSets(per.map((p) => ({ id: p.ds.id, fileId: p.ds.id, fileName: p.ds.name })));
  const out: DataSetSpec[] = [];
  for (const g of groups) {
    const members = per.filter((p) => g.members.includes(p.ds.id));
    // The files of one stem are one data set: one cross section from each.
    if (members.length > 1) {
      out.push({ name: g.name, channels: members.flatMap((m) => m.channels.slice(0, 1)) });
    } else {
      const m = members[0];
      out.push(...splitFile(m.ds, m.channels.length ? m.channels : []));
    }
  }
  return out;
}

/** The library files that can still be bound, as groups the user picks from: a refl1d stem is one entry. */
export interface LibraryGroup {
  key: string;
  name: string;
  files: Dataset[];
  /** The data sets it would add. */
  sets: number;
}

export function libraryGroups(datasets: readonly Dataset[], bound: ReadonlySet<string>): LibraryGroup[] {
  const free = datasets.filter((d) => !bound.has(d.id) && !d.pending && defaultChannels(d).length > 0);
  return groupDataSets(free.map((d) => ({ id: d.id, fileId: d.id, fileName: d.name }))).map((g) => {
    const files = free.filter((d) => g.members.includes(d.id));
    const specs = specsOf(files);
    // The entry is called what the data set will be called.
    return { key: g.key, name: specs.length === 1 ? specs[0].name : g.name, files, sets: specs.length };
  });
}

/** The files that go with `ds` when it is bound first: the others of its refl1d stem, which are its other cross sections. */
export function companions(ds: Dataset, datasets: readonly Dataset[]): Dataset[] {
  const stem = refl1dStem(ds.name);
  if (!stem) return [ds];
  const same = datasets.filter((d) => d.id !== ds.id && !d.pending && refl1dStem(d.name) === stem);
  return [ds, ...same].sort((a, b) => a.name.localeCompare(b.name));
}
