// JMP_GAP J1 (Group O-2b): the categorical level REORDER UI, on top of
// Group O-2a's model layer (`DataStruct.level_order`, `lib/categorical.ts`'s
// `categoryLevels`/`orderLevels`/`levelOrderFor` — read that file's header
// before touching this one). A STANDALONE Zustand store, the `store/
// recode.ts` precedent this file mirrors line for line in shape: open/
// draft/commit state that does NOT round-trip `.dwk` on its own (the
// COMMITTED result, `DataStruct.level_order`, does — this store is only the
// panel's transient editing state), mutating the dataset through
// `useApp.getState()` directly with ONE `recordHistory` call so the whole
// reorder is one undo entry.
//
// CODES ARE IDENTITY (the invariant this whole file exists to protect). A
// formula literal like `A==1` binds to the raw numeric code — reordering
// must only ever permute the DISPLAY sequence, never renumber, invent, or
// drop a code. `commit()` never writes the draft verbatim for exactly this
// reason: it runs the draft through `lib/categorical.ts`'s `orderLevels`
// against the column's CURRENT present codes first, which is the ONE
// authority on what a level order is allowed to mean (fail-open: a code the
// draft doesn't name still renders, ascending, at the end) and — for free —
// the same operation that repairs a STALE draft (a code that appeared or
// vanished from the column while the panel sat open) into a correct
// permutation instead of a wrong membership. Reimplementing that rule here
// instead of calling it would be exactly the "second private copy of one
// decision" mistake `lib/categorical.ts`'s own header warns about (Group
// O-1 / BUG-008).
//
// RESET VS. STORE-ASCENDING (the other invariant this file protects):
// "reset to code order" DELETES the `level_order[channel]` entry rather
// than writing an ascending array. Absent means ascending, so a stored
// ascending array would freeze the order against levels added LATER (a
// re-import, a new row landing a fresh code) — the exact fail-open
// guarantee `orderLevels` gives every OTHER order would quietly stop
// applying to this one column. `commit()` enforces this the same way
// whether the user clicked "Reset to code order" or just manually dragged
// back to ascending by hand: it always compares the resolved result against
// ascending and deletes on a match, so the two paths can never disagree.
//
// DEFECT B (store/recode.ts's term, Sol audit P1-3), same shape here: this
// is a non-modal panel that keeps `channel` as a plain index for its whole
// open lifetime, so a column shift elsewhere (a formula/recode column
// removed, a reimport) while the panel is open could silently retarget it
// at a DIFFERENT column sitting at that stale index. `openLevelOrder` also
// captures the column's LABEL (`openLabel`) as a stable identity; `commit`
// re-resolves it via `lib/recode.ts`'s `resolveRecodeChannel` before
// trusting `channel` at all — unchanged if the label still matches,
// silently RETARGETS if exactly one other column now carries it, REFUSES
// (toast, panel stays open, draft untouched) if it's gone or ambiguous.
// `resolveRecodeChannel` is reused for the RESOLUTION LOGIC only — its own
// message text says "recode" (it is Recode's own helper); this rewrites the
// two fixed phrases it can produce rather than duplicate the whole
// resolution algorithm just to get different copy.

import { create } from "zustand";

import {
  categoricalLevels,
  columnOf,
  levelOrderFor,
  levelsOf,
  orderLevels,
} from "../lib/categorical";
import { levelLabelIn } from "../lib/columnTimeLabel";
import { canOrderLevels, orderRefusal } from "../lib/levelOrderEligible";
import { resolveRecodeChannel } from "../lib/recode";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import type { DataStruct } from "../lib/types";
import { resolvePendingEdit } from "./pendingEdit";
import { toast } from "./toasts";
import { useApp } from "./useApp";

function arraysEqual(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** The codes this panel may order for `channel`, ascending: every code the
 *  column's rows actually hold, UNION every code its level table DECLARES.
 *
 *  Review round HIGH 1 — the union, not just the present codes, is what makes
 *  a commit non-destructive. `orderLevels`' read side skips a named code that
 *  no row holds (it cannot match one), which is harmless: the stored order
 *  keeps the preference and the level reappears in place the moment a row
 *  holds that code again. Deriving the write domain from PRESENT codes alone
 *  broke that: committing pruned every absent-but-named code, and when the
 *  survivors happened to be ascending it DELETED the whole entry. Measured:
 *  with `cat_levels {0: ["Low","Mid","High"]}` and a stored order `[1,0,2]`
 *  (Mid, Low, High), deleting the Mid rows and then clicking Commit while
 *  changing nothing left `orderLevels([0,2], [1,0,2]) === [0,2]`, equal to
 *  ascending — so a Commit the user believes is a no-op destroyed their
 *  Mid-first preference, silently, and it came back ascending when the rows
 *  did. Reachable without this panel at all: `lib/merge.ts` remaps dataset 0's
 *  order onto the UNION table regardless of presence, `lib/formulaInputs.ts`
 *  carries one across a recompute, and a `.dwk`/API payload can simply hold
 *  one. The union also keeps such a level VISIBLE in the panel, which is the
 *  only way a user can position it deliberately. */
function domainOf(data: DataStruct, channel: number): number[] {
  const declared = categoricalLevels(data, channel);
  const present = levelsOf(columnOf(data, channel));
  if (!declared) return present;
  // A code outside the table's range is still a real code (the module's
  // documented "coherence degrades at READ time" rule lets values hold one),
  // so the union keeps it too rather than dropping it on the next commit.
  return [...new Set([...present, ...declared.map((_, i) => i)])].sort((a, b) => a - b);
}

/** DEFECT B, read side. `channel` is a plain index that can go stale while
 *  this non-modal panel is open, so every path that READS the column — not
 *  just `commit()` — has to re-resolve it against `openLabel` first. The
 *  precedent does exactly this: `store/recode.ts`'s `activeRecodePreview`
 *  re-resolves "so a mid-edit shift doesn't preview against the wrong column
 *  either", and returns null rather than reading the wrong one. Without this,
 *  removing a column to the LEFT of the open one made `sortByLabel` sort by
 *  code STRING (the label lookup found no table at the stale index, so every
 *  label degraded to a bare number) and `resetToCodeOrder` produce an empty
 *  draft — both then committed, through `commit()`'s correct retarget, onto
 *  the right column. */
export function resolvedChannelOf(
  data: DataStruct,
  channel: number | null,
  openLabel: string | null,
): number | null {
  if (channel == null || openLabel == null) return null;
  const resolved = resolveRecodeChannel(data.labels, channel, openLabel);
  return resolved.ok ? resolved.channel : null;
}

interface LevelOrderState {
  open: boolean;
  datasetId: string | null;
  channel: number | null;
  /** DEFECT B: the column's identity as of open time, independent of
   *  `channel`'s position — see module header. */
  openLabel: string | null;
  /** The panel's working order, seeded from the column's CURRENT display
   *  order at open time (`domainOf` + the stored order) so the list starts
   *  where the
   *  user already sees it, not re-sorted by code. */
  draft: number[];

  /** Open the panel on `channel` of `datasetId` — refuses (toast, stays
   *  closed) when the column isn't categorical, mirroring `openRecode`'s
   *  refusal (store/recode.ts). */
  openLevelOrder: (datasetId: string, channel: number) => void;
  closeLevelOrder: () => void;
  /** Swap `code` up one place in `draft`; a no-op at the first row. */
  moveUp: (code: number) => void;
  /** Swap `code` down one place in `draft`; a no-op at the last row. */
  moveDown: (code: number) => void;
  /** Reorder `draft` by each level's display LABEL (`groupLevelLabel`),
   *  `localeCompare`, stable — two levels sharing one label keep their
   *  prior relative order rather than the comparator arbitrarily reordering
   *  a "tie". */
  sortByLabel: () => void;
  /** Set `draft` to ascending code order. Only edits the DRAFT — whether
   *  that ends up DELETING the stored order or (redundantly) writing an
   *  ascending array happens once, uniformly, in `commit()`. */
  resetToCodeOrder: () => void;
  /** Commit `draft` as `channel`'s stored display order — or delete the
   *  entry when the resolved result is plain ascending order (see module
   *  header). ONE undo entry. Returns false (toast, zero mutation, panel
   *  stays open) on any refusal; true and closes the panel on success. */
  commit: () => boolean;
}

export const useLevelOrder = create<LevelOrderState>((set, get) => ({
  open: false,
  datasetId: null,
  channel: null,
  openLabel: null,
  draft: [],

  openLevelOrder: (datasetId, channel) => {
    const ds = useApp.getState().datasets.find((d) => d.id === datasetId);
    if (!ds || !canOrderLevels(ds.data, channel)) {
      const why = ds ? orderRefusal(ds.data, channel) : null;
      toast(`"${ds?.data.labels[channel] ?? "that column"}" isn't categorical — level order needs a level table${why ? `, and ${why}` : ""}.`, "danger");
      return;
    }
    // The recalc rebuilds a re-derived dataset's `data` from raw/its source,
    // which lacks this order, so a reorder would silently vanish (measured in
    // levelEditsRederived.test.ts). Refused here and again at commit.
    if (isRederived(ds)) {
      toast(editRefusalNotice(ds), "danger");
      return;
    }
    set({
      open: true,
      datasetId,
      channel,
      openLabel: ds.data.labels[channel],
      draft: orderLevels(domainOf(ds.data, channel), levelOrderFor(ds.data, channel)),
    });
  },

  closeLevelOrder: () => set({ open: false, datasetId: null, channel: null, openLabel: null, draft: [] }),

  moveUp: (code) =>
    set((s) => {
      const i = s.draft.indexOf(code);
      if (i <= 0) return {};
      const draft = [...s.draft];
      [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]];
      return { draft };
    }),

  moveDown: (code) =>
    set((s) => {
      const i = s.draft.indexOf(code);
      if (i < 0 || i >= s.draft.length - 1) return {};
      const draft = [...s.draft];
      [draft[i], draft[i + 1]] = [draft[i + 1], draft[i]];
      return { draft };
    }),

  sortByLabel: () =>
    set((s) => {
      const { datasetId, channel, openLabel } = s;
      const ds = datasetId != null ? useApp.getState().datasets.find((d) => d.id === datasetId) : undefined;
      const live = ds ? resolvedChannelOf(ds.data, channel, openLabel) : null;
      if (!ds || live == null) return {};
      const labelOf = (code: number) => levelLabelIn(ds.data, live, code, ds.columnProps);
      // Array.prototype.sort has been a STABLE sort since ES2019 in every
      // engine this app targets — equal labels keep their incoming (prior
      // draft) relative order, never an arbitrary comparator-dependent one.
      const draft = [...s.draft].sort((a, b) => labelOf(a).localeCompare(labelOf(b)));
      return { draft };
    }),

  resetToCodeOrder: () =>
    set((s) => {
      const { datasetId, channel, openLabel } = s;
      const ds = datasetId != null ? useApp.getState().datasets.find((d) => d.id === datasetId) : undefined;
      const live = ds ? resolvedChannelOf(ds.data, channel, openLabel) : null;
      if (!ds || live == null) return {};
      return { draft: domainOf(ds.data, live) };
    }),

  commit: () => {
    const { datasetId, channel, openLabel, draft } = get();
    if (datasetId == null || channel == null || openLabel == null) return false;
    const app = useApp.getState();
    const ds = app.datasets.find((d) => d.id === datasetId);
    if (!ds) {
      toast("can't reorder levels: dataset not found", "danger");
      return false;
    }
    if (isRederived(ds)) {
      toast(editRefusalNotice(ds), "danger");
      return false;
    }
    if (ds.pending != null) {
      const requestedDraft = [...draft];
      resolvePendingEdit(() => useApp.getState(), ds, "reordering levels", () => {
        const current = get();
        const unchanged = current.open
          && current.datasetId === datasetId
          && current.channel === channel
          && current.openLabel === openLabel
          && arraysEqual(current.draft, requestedDraft);
        if (!unchanged) return false;
        const committed = current.commit();
        if (!committed) useApp.getState().setStatus("Full data loaded, but the level order could not be applied — review the open panel");
        return true;
      });
      return true;
    }
    // DEFECT B — re-resolve the LABEL identity before trusting `channel` at
    // all (see module header). A resolved retarget updates `channel` in the
    // panel state too; a refusal leaves the draft untouched.
    const resolved = resolveRecodeChannel(ds.data.labels, channel, openLabel);
    if (!resolved.ok) {
      const reason = resolved.reason
        .replace("can't commit recode", "can't reorder levels")
        .replace("reopen Recode", "reopen Reorder levels");
      toast(reason, "danger");
      return false;
    }
    const resolvedChannel = resolved.channel;
    if (resolvedChannel !== channel) set({ channel: resolvedChannel });
    if (!canOrderLevels(ds.data, resolvedChannel)) {
      toast(`can't reorder levels for "${ds.data.labels[resolvedChannel]}": no longer categorical`, "danger");
      return false;
    }
    // The union domain (see `domainOf`), ascending by construction — NOT just
    // the codes present in `values`, or a commit would prune the rest.
    const domain = domainOf(ds.data, resolvedChannel);
    // Fail-open re-derivation: `orderLevels` is the ONE authority on what a
    // level order means (lib/categorical.ts header) — named codes that are
    // still present, in the draft's sequence, then any present code the
    // draft doesn't name, ascending. Running the (possibly stale) draft
    // through it is what keeps invariant 1 (codes are identity, never
    // invented or dropped) even when a code appeared or vanished from the
    // column while the panel sat open — the result is always exactly the
    // set `domain` holds, never the draft's raw membership.
    const reordered = orderLevels(domain, draft);
    const ascending = arraysEqual(reordered, domain);
    // "Reset to code order" and a manual drag back to ascending must agree
    // (invariant 3): both funnel through this same ascending check, so
    // either path DELETES the stored entry rather than writing one.
    const { level_order: prevOrder, ...restData } = ds.data;
    const nextOrder: Record<number, number[]> = { ...(prevOrder ?? {}) };
    if (ascending) delete nextOrder[resolvedChannel];
    else nextOrder[resolvedChannel] = reordered;
    const data: DataStruct = Object.keys(nextOrder).length
      ? { ...restData, level_order: nextOrder }
      : (restData as DataStruct);
    // No `recordMacro` call, deliberately: this is a pure DISPLAY-order
    // change, the same class `setSeriesOrder` ("reorder curves", store/
    // useApp.ts) is — that action records history for undo but has no
    // macro line either. A column-MUTATING action (`setChannelType`,
    // `commitRecode`) does call recordMacro; this isn't one.
    app.recordHistory("reorder levels");
    useApp.setState((s) => ({
      datasets: s.datasets.map((d) => (d.id === datasetId ? { ...d, data } : d)),
    }));
    toast(`reordered levels for "${ds.data.labels[resolvedChannel]}"`, "ok");
    set({ open: false, datasetId: null, channel: null, openLabel: null, draft: [] });
    return true;
  },
}));
