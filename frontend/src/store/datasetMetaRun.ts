// The bodies of four per-dataset metadata edits that only lazy chunks call (bundle
// diet slice 39, `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry
// chunk: notes, add / remove a tag and the legacy group. store/moreActionsLazy.ts
// is the eager proxy; store/datasetMeta.ts keeps the interface and the doc comments.
import { lit } from "../lib/macro";
import { refuseProtected } from "../lib/sheetProtection";
import type { DatasetMetaSlice } from "./datasetMeta";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type DatasetMetaRun = Pick<
  DatasetMetaSlice,
  "setDatasetNotes" | "addDatasetTag" | "removeDatasetTag" | "setDatasetGroup" | "setChannelRole" | "setChannelType"
>;

export function createDatasetMetaRun(set: SliceSet, get: SliceGet): DatasetMetaRun {
  return {
    setDatasetNotes: (id, notes) => {
      const d = get().datasets.find((x) => x.id === id);
      if (!d) return; // no such dataset -- nothing to record
      const next = notes.trim() ? notes : undefined;
      if (d.notes === next) return; // unchanged value -- no-op
      get().recordHistory("edit notes");
      set((s) => ({
        datasets: s.datasets.map((x) => (x.id === id ? { ...x, notes: next } : x)),
      }));
    },
    addDatasetTag: (id, tag) => {
      const t = tag.trim();
      if (!t) return; // blank tag -- no-op
      const d = get().datasets.find((x) => x.id === id);
      if (!d) return; // no such dataset -- nothing to record
      const tags = d.tags ?? [];
      if (tags.includes(t)) return; // duplicate tag -- no-op
      get().recordHistory("add tag");
      set((s) => ({
        datasets: s.datasets.map((x) => (x.id === id ? { ...x, tags: [...(x.tags ?? []), t] } : x)),
      }));
    },
    removeDatasetTag: (id, tag) => {
      const d = get().datasets.find((x) => x.id === id);
      if (!d || !d.tags || !d.tags.includes(tag)) return; // no such dataset / absent tag -- no-op
      get().recordHistory("remove tag");
      set((s) => ({
        datasets: s.datasets.map((x) => {
          if (x.id !== id || !x.tags) return x;
          const tags = x.tags.filter((v) => v !== tag);
          return { ...x, tags: tags.length ? tags : undefined };
        }),
      }));
    },
    setDatasetGroup: (id, group) => {
      const d = get().datasets.find((x) => x.id === id);
      if (!d) return; // no such dataset -- nothing to record
      const next = group.trim() ? group.trim() : undefined;
      if (d.group === next) return; // unchanged value -- no-op
      get().recordHistory("set group");
      set((s) => ({
        datasets: s.datasets.map((x) => (x.id === id ? { ...x, group: next } : x)),
      }));
    },
    // Set (or clear, role=null) a column role on the ACTIVE dataset. Roles live on
    // the dataset (persist across switches + round-trip .dwk); the map empties to
    // undefined to keep saved files clean.
    setChannelRole: (channel, role) => {
      const id = get().activeId;
      if (id == null) return;
      get().recordHistory("channel role");
      set((s) => ({
        datasets: s.datasets.map((d) => {
          if (d.id !== id) return d;
          const next = { ...(d.channelRoles ?? {}) };
          if (role == null) delete next[channel];
          else next[channel] = role;
          return { ...d, channelRoles: Object.keys(next).length ? next : undefined };
        }),
      }));
      get().recordMacro(`Channel ${channel} role → ${role ?? "data"}`, `qz.setChannelRole(${channel}, ${lit(role)})`);
    },
    // Set (or clear, t=null) a modeling-type OVERRIDE on dataset `id`. Takes an
    // EXPLICIT id (P1.6b: the worksheet's own C/O/N header badge is the first
    // caller that isn't always the active dataset — GUI_INTERACTION #14's
    // floating worksheet window can browse a NON-active one) rather than
    // `get().activeId` — overrides live on the dataset (persist across
    // switches + round-trip .dwk); absent = auto-inference (lib/modeling).
    setChannelType: (id, channel, t) => {
      if (!get().datasets.some((d) => d.id === id)) return;
      // A column's type changes how its data is read, so a protected sheet (lib/sheetProtection.ts) locks it.
      if (refuseProtected(get(), [id])) return;
      get().recordHistory("channel type");
      set((s) => ({
        datasets: s.datasets.map((d) => {
          if (d.id !== id) return d;
          const next = { ...(d.channelTypes ?? {}) };
          if (t == null) delete next[channel];
          else next[channel] = t;
          return { ...d, channelTypes: Object.keys(next).length ? next : undefined };
        }),
      }));
      get().recordMacro(
        `Channel ${channel} type → ${t ?? "auto"}`,
        `qz.setChannelType(${channel}, ${lit(t)})`,
      );
    },
  };
}
