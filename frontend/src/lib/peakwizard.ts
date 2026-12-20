// Peak analyzer wizard (#31/#32) — pure helpers + the recipe contract. A
// PeakRecipe is the wizard's full configuration (range, baseline, find, model,
// report mode, and — since v2 — the mixed-shape model fit's engine / shapes /
// background / parameter-table edits, lib/peakRecipeFit.ts) as plain diffable
// JSON: saved recipes re-run the whole flow on another dataset, and the shape
// is designed to drop into the future pipeline (#6) as a step's params
// verbatim. Pure (no React / app store / fetch); a refused storage write
// toasts through lib/storageWarning.ts.
//
// VERSIONS. v1 had no `fit`; it migrates to v2 with `DEFAULT_FIT`, which is
// exactly how the wizard treated every v1 recipe (model engine, shapes from
// the global shape, background from the degree, no table edits) — lossless,
// so no warning. A stored v2 edit FIELD that cannot be honoured (bounds with
// min > max, a name past the peak cap) is dropped with a warning and the rest
// of the recipe loads. Anything else that cannot be read (an unknown version,
// a structurally malformed fit section) FAILS CLOSED: it is skipped with a
// named warning (`loadRecipesChecked`), never half-loaded, never deleted by a
// later save or delete, and its name stays TAKEN — a save onto it is refused
// (`saveRecipe` throws) and rename / duplicate / import dedupe around it.

import type { PeakPoint } from "./peakDirection";
import { DEFAULT_FIT, parseRecipeFit, type PeakRecipeFit } from "./peakRecipeFit";
import { parseRecipeSubset, type RecipeSubset } from "./peakRecipeRange";
import { warnStorageRefused } from "./storageWarning";

/** The highest recipe version this build READS. v3 is a v2 recipe that carries a `subset` range (lib/peakRecipeRange):
 *  written ONLY then (`recipeVersion`), so an older release, which refuses a version above its own, never loads it and
 *  runs it on the whole data in place of the range it carries. A recipe without one stays v2, readable by every release. */
export const PEAK_RECIPE_VERSION = 3;
export const PEAK_RECIPE_PLAIN_VERSION = 2;

/** The version a recipe is written as: 3 only when it carries a subset range. */
export const recipeVersion = (recipe: Pick<PeakRecipe, "subset">): 2 | 3 => (recipe.subset ? 3 : 2);

/** The peak detector's Advanced settings — every other knob
 *  `/api/peaks/find` takes beyond the three the wizard's step ② has always
 *  shown. Each is OPTIONAL in a recipe: absent means the route's own default
 *  (`peaks/peakFindParams.ts`'s `DEFAULT_PEAK_FIND` mirrors them), so a
 *  recipe saved before these existed loads, runs and re-saves exactly as it
 *  did — still v2, no migration. Only the wizard's / batch runner's
 *  `recipeFind` sends the ones a recipe carries. The `_deg` names are the
 *  route's: x-axis units, degrees only for a 2θ scan. */
export interface PeakFindAdvanced {
  sensitivity: "low" | "medium" | "high";
  min_separation: number;
  min_width_deg: number;
  max_width_deg: number;
  bg_method: "snip" | "polynomial";
  max_window_deg: number;
  bg_poly_degree: number;
  bg_iterative: boolean;
  /** `min_prominence` as a true floor: every peak stands out by that
   *  fraction of the tallest (the route's opt-in; the wizard's default). */
  strict_prominence: boolean;
  /** Finder mode (route `finder`): the residual finder, or first / second derivative. */
  finder: "residual" | "derivative1" | "derivative2";
  /** Savitzky-Golay window of the derivative finders; 0 = automatic. */
  smooth_window: number;
  /** Which way the peaks point: automatic (dips for a transmittance column), up, or down (lib/peakDirection). */
  point: PeakPoint;
}

/** The step-① baseline methods: the original three plus the Baseline
 *  workshop's SNIP, anchor points, Shirley and full-range polynomial, run by
 *  the same /api/baseline endpoints (recipeSteps.ts). */
export const PEAK_BASELINE_METHODS = ["none", "als", "rollingball", "modpoly", "snip", "anchor", "shirley", "poly"] as const;
export type PeakBaselineMethod = (typeof PEAK_BASELINE_METHODS)[number];
export const PEAK_ANCHOR_METHODS = ["pchip", "linear", "spline"] as const;

/** The integrate route's per-region baselines (`/api/peaks/integrate`). */
export const INTEGRATE_BASELINES = ["linear", "tangent", "none"] as const;
export type IntegrateBaseline = (typeof INTEGRATE_BASELINES)[number];

export interface PeakRecipe {
  version: 2 | 3;
  name: string;
  range: { lo: number | null; hi: number | null };
  baseline: {
    method: PeakBaselineMethod;
    lam: number; // ALS smoothness
    p: number; // ALS asymmetry
    radius: number; // rolling-ball radius (points)
    order: number; // modpoly / polynomial order
    /** Shirley iteration cap (absent = the Baseline workshop's 50). */
    maxIter?: number;
    /** Anchor-point X positions; each anchor's y is the working trace's y at
     *  the nearest point, so one recipe anchors every batch dataset on its own
     *  data. Absent/fewer than two = no anchor baseline (an error at run). */
    anchorX?: number[];
    /** Anchor interpolation (calc.backgrounds.anchor_baseline's keys). */
    anchorMethod?: "pchip" | "linear" | "spline";
  };
  find: { snr_threshold: number; min_prominence: number; max_peaks: number } & Partial<PeakFindAdvanced>;
  model: { shape: string; bgDegree: number; linkMode: string; constrain: boolean };
  /** `regionWidth` is a width in ×FWHM. `integrateBaseline` (optional; absent =
   *  the route's default, a straight line across each region) is the
   *  integrate-only path's per-region baseline, applied to the step-① trace. */
  report: { mode: "fit" | "integrate"; regionWidth: number; integrateBaseline?: IntegrateBaseline };
  fit: PeakRecipeFit;
  /** The subset range the recipe was saved over (lib/peakRecipeRange); absent = the whole data. */
  subset?: RecipeSubset;
}

/** The peak shapes and width-linking modes the wizard offers (steps.tsx) —
 *  mirrors the backend's `MODELS` (calc/peak_fit.py) and `LINK_MODES`
 *  (routes/peaks.py), which reject anything else at fit time. The recipe
 *  file importer (lib/nameKeyedRecipes.ts) validates against these same
 *  tuples so an imported recipe cannot name a shape the fit will refuse. */
export const PEAK_SHAPES = ["Lorentzian", "Gaussian", "Pseudo-Voigt", "Split Pearson VII", "TCH-pV"] as const;
export const PEAK_LINK_MODES = ["None", "Shared FWHM", "Shared FWHM + eta"] as const;

/** The wizard's per-field edit rules (steps.tsx applies these to every typed
 *  value BEFORE `patchRecipe`), kept pure so they can be unit-tested and so
 *  the recipe-file importer (lib/nameKeyedRecipes.ts) can mirror exactly the
 *  same bounds: a recipe this app saved must always re-import. `null` means
 *  "reject the edit, keep the previous value" — used for the fields with an
 *  open interval where no clamp target exists (ALS `lam` > 0, ALS `p` in
 *  (0, 1) per calc/baseline.py's baseline_als, region width > 0). Integer
 *  counts/orders round, then clamp at their floor (rolling-ball radius >= 1
 *  point, modpoly order >= 0, max peaks >= 1, background degree >= 0);
 *  thresholds clamp at 0. */
export const peakClamp = {
  lam: (v: number): number | null => (v > 0 ? v : null),
  p: (v: number): number | null => (v > 0 && v < 1 ? v : null),
  radius: (v: number): number => Math.max(1, Math.round(v)),
  order: (v: number): number => Math.max(0, Math.round(v)),
  snrThreshold: (v: number): number => Math.max(0, v),
  maxPeaks: (v: number): number => Math.max(1, Math.round(v)),
  bgDegree: (v: number): number => Math.max(0, Math.round(v)),
  regionWidth: (v: number): number | null => (v > 0 ? v : null),
  maxIter: (v: number): number => Math.max(1, Math.round(v)),
} as const;

export const DEFAULT_RECIPE: PeakRecipe = {
  version: 2,
  name: "",
  range: { lo: null, hi: null },
  baseline: { method: "none", lam: 1e5, p: 0.01, radius: 50, order: 2 },
  // Adaptive find (UX audit 8 #5): the noise is the detector's robust MAD of
  // differences of the trace it is given -- the baseline-corrected one --
  // and every peak must stand out by 3 % of the tallest (Origin's Find: a
  // local-noise threshold, 5 % of max, <= 10 by default). The old 0 / 20 /
  // non-strict marked 14 noise points at 10-27° of an XRD scan with only 6
  // real peaks. At most 9: 9 pseudo-Voigt peaks + a linear background is 38
  // free parameters, inside the model fit's MAX_FREE of 40
  // (peakwizard/peakDefaults; 12 pV ran into the 10 s time limit).
  find: { snr_threshold: 3, min_prominence: 0.03, max_peaks: 9, strict_prominence: true },
  model: { shape: "Gaussian", bgDegree: 1, linkMode: "None", constrain: false },
  report: { mode: "fit", regionWidth: 3 },
  fit: DEFAULT_FIT,
};

/** Contiguous slice of (x, y) with x inside [lo, hi] (null bound = open). Also
 *  returns the kept original indices so results can align back to the full x. */
export function cutRange(
  x: readonly number[],
  y: readonly number[],
  lo: number | null,
  hi: number | null,
): { x: number[]; y: number[]; kept: number[] } {
  const kept: number[] = [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (lo !== null && x[i] < lo) continue;
    if (hi !== null && x[i] > hi) continue;
    kept.push(i);
  }
  return { x: kept.map((i) => x[i]), y: kept.map((i) => y[i]), kept };
}

/** y minus baseline, null/NaN baseline points passed through unchanged. */
export function subtractBaseline(
  y: readonly number[],
  baseline: readonly (number | null)[],
): number[] {
  return y.map((v, i) => {
    const b = baseline[i];
    return b === null || b === undefined || !Number.isFinite(b) ? v : v - b;
  });
}

/** Map a cut-segment y (or overlay) back onto the full row count: value at its
 *  kept original index, null elsewhere (an index outside the rows is skipped).
 *  `kept` must be FULL-row indices — for the wizard's analysis-view segment,
 *  map them first (peakwizard/modelFitOverlay's `segmentRows`). */
export function expandToFullRows(
  values: readonly (number | null)[],
  kept: readonly number[],
  fullLength: number,
): (number | null)[] {
  const out: (number | null)[] = new Array<number | null>(fullLength).fill(null);
  kept.forEach((orig, i) => {
    if (orig >= 0 && orig < fullLength) out[orig] = values[i] ?? null;
  });
  return out;
}

/** Integration regions from peak positions: center ± (width×FWHM)/2, clamped
 *  to the data range, overlapping regions kept as-is (the integrator handles
 *  them independently — matches Origin's per-region model). */
export function regionsFromPeaks(
  peaks: readonly { center: number; fwhm: number }[],
  width: number,
  xMin: number,
  xMax: number,
): [number, number][] {
  return peaks.map((p) => {
    const half = (Math.max(p.fwhm, 0) * width) / 2 || (xMax - xMin) / 50;
    return [Math.max(xMin, p.center - half), Math.min(xMax, p.center + half)];
  });
}

// ── Saved recipes (localStorage, like recent files / prefs) ────────────────
const KEY = "qz.peakRecipes";

/** A stored or imported record whose ENVELOPE is a peak recipe of a version
 *  this app reads (v1 or v2): a name and the five v1 sections as objects.
 *  Exported (P3.5) so `lib/nameKeyedRecipes.ts` checks an imported file with
 *  the SAME envelope rule storage uses; `upgradePeakRecipe` does the rest. */
export type StoredPeakRecipe = Omit<PeakRecipe, "version" | "fit"> & { version: 1 | 2 | 3; fit?: unknown };

export function isPeakRecipe(v: unknown): v is StoredPeakRecipe {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  const obj = (k: string) => typeof o[k] === "object" && o[k] !== null;
  return (
    (o.version === 1 || o.version === 2 || o.version === 3) &&
    typeof o.name === "string" &&
    ["range", "baseline", "find", "model", "report"].every(obj)
  );
}

const fieldOf = (v: unknown, k: string): unknown =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>)[k] : undefined;

/** Any stored value -> a current (v2) PeakRecipe, or an Error saying why not:
 *  v1 gains `DEFAULT_FIT`; v2's fit section is validated and rebuilt
 *  (lib/peakRecipeFit's `parseRecipeFit` — TOLERANTLY when `warnings` is
 *  given: an unusable edit field is dropped and described there). */
export function upgradePeakRecipe(v: unknown, warnings?: string[]): PeakRecipe {
  const version = fieldOf(v, "version");
  if (typeof version === "number" && version > PEAK_RECIPE_VERSION) {
    throw new Error(`unsupported version ${version} (this app reads up to ${PEAK_RECIPE_VERSION})`);
  }
  if (!isPeakRecipe(v)) throw new Error("not a peak recipe");
  const fit = v.version === 1 ? DEFAULT_FIT : parseRecipeFit(v.fit, warnings);
  const { subset: raw, ...rest } = v;
  const subset = parseRecipeSubset(raw); // throws when malformed: the record is skipped with that reason, never half-loaded
  return { ...rest, version: recipeVersion({ subset }), fit, ...(subset ? { subset } : {}) };
}

function readRaw(): unknown[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** A load warning. `key` (name + version + what) lets a caller say it once
 *  per session however often the list is read. */
export interface RecipeWarning {
  key: string;
  message: string;
}

function upgradeAll(raw: readonly unknown[], warnings: RecipeWarning[] | null): PeakRecipe[] {
  const out: PeakRecipe[] = [];
  for (const entry of raw) {
    const name = fieldOf(entry, "name");
    const label = typeof name === "string" && name ? ` "${name}"` : "";
    const id = `${typeof name === "string" ? name : "?"}@v${String(fieldOf(entry, "version"))}`;
    const dropped: string[] = [];
    try {
      out.push(upgradePeakRecipe(entry, dropped));
      for (const d of dropped) warnings?.push({ key: `${id}:${d}`, message: `saved peak recipe${label}: ${d}` });
    } catch (e) {
      const why = e instanceof Error ? e.message : "unreadable";
      warnings?.push({ key: `${id}:${why}`, message: `skipped saved peak recipe${label}: ${why}` });
    }
  }
  return out;
}

/** Every readable saved recipe (upgraded to v2), plus one warning per record
 *  skipped or field dropped — the wizard shows them the way a workspace load
 *  shows its `migrationWarnings` (store/toasts' `notifyMigrationWarnings`). */
export function loadRecipesChecked(): { recipes: PeakRecipe[]; warnings: RecipeWarning[] } {
  const warnings: RecipeWarning[] = [];
  return { recipes: upgradeAll(readRaw(), warnings), warnings };
}

export function loadRecipes(): PeakRecipe[] {
  return upgradeAll(readRaw(), null);
}

const readable = (v: unknown): boolean => {
  try {
    upgradePeakRecipe(v, []);
    return true;
  } catch {
    return false;
  }
};

/** Names held by stored records this app cannot read (a newer version, a
 *  malformed fit). They are TAKEN: a save, rename, duplicate or import must
 *  never land on one (lib/nameKeyedRecipes counts them when deduping). */
export function unreadablePeakRecipeNames(): string[] {
  return readRaw().flatMap((r) => {
    const name = fieldOf(r, "name");
    return typeof name === "string" && !readable(r) ? [name] : [];
  });
}

/** Rewrite the slot as `raw` — records this app cannot read ride through
 *  untouched (a newer app's v3, say) — and return the readable list, even
 *  when storage refused the write (the change then stays session-local). */
function writeRaw(raw: unknown[]): PeakRecipe[] {
  try {
    localStorage.setItem(KEY, JSON.stringify(raw));
  } catch {
    warnStorageRefused("peak recipe"); // stays session-local
  }
  return upgradeAll(raw, null);
}

/** Save (upsert by name) and return the new list. Throws — writing nothing —
 *  when the name belongs to a stored record this app cannot read: replacing
 *  it would silently destroy it. */
export function saveRecipe(recipe: PeakRecipe): PeakRecipe[] {
  if (unreadablePeakRecipeNames().includes(recipe.name)) {
    throw new Error(`a saved peak recipe named "${recipe.name}" could not be read (a newer or damaged record) — save under another name`);
  }
  return writeRaw([...readRaw().filter((r) => fieldOf(r, "name") !== recipe.name), { ...recipe, version: recipeVersion(recipe) }]);
}

/** Delete the READABLE record(s) of that name; an unreadable one is kept. */
export function deleteRecipe(name: string): PeakRecipe[] {
  return writeRaw(readRaw().filter((r) => fieldOf(r, "name") !== name || !readable(r)));
}
