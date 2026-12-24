// Plot recipe matching (P1.3 / F4.3): resolve a saved `PlotRecipe` against a
// LIVE dataset, re-keying every signature-entry reference back into that
// dataset's real channel indices. Builds directly on
// `lib/quickPlotTemplates.ts`'s `resolveTemplate` (H4) idioms -- technique
// equality, per-channel re-key by LABEL (never index), and the errorRole
// guard that refuses rebinding a value column as an error column -- but
// diverges from it in one deliberate way the brief calls out explicitly:
//
//   quickPlotTemplates' `resolveTemplate` is refusal-OR-NOTHING -- any single
//   unresolved mapped column refuses the WHOLE apply. This module is softer
//   by design: an individually unresolved channel/field is collected into
//   `unmatched` and the rest of the recipe still resolves, because P1.3's
//   contract is "ambiguous matches show mapping/preview and report unmatched
//   fields" -- the store layer turns a non-empty `unmatched` into a preview+
//   confirm step, never a silent partial apply. Only TWO conditions are hard
//   refusals here (the `{ refused }` branch, short-circuiting before any
//   partial result is built): a technique mismatch, and an errorRole-guard
//   violation -- both name a plot that would be SEMANTICALLY WRONG if
//   applied at all (an intensity column plotted as error whiskers, or a
//   completely unrelated technique's figure), not merely incomplete.

import type { LegendXY } from "./legendHand";
import type { ExtraYAxis } from "./multiYModel";
import { inferErrorBindings, type ErrorBinding } from "./errorRoles";
import type { LegendPos } from "./plotview";
import type { PlotMark } from "./plotspec";
import type { SignatureErrorRole } from "./quickPlotTemplates";
import { matchesTimeAxis } from "./plotRecipeTimeAxis";
import { isTextFacetEntry, resolveTextFacet } from "./plotRecipeTextFacet";
import { isBuiltinPlotRecipeId } from "./builtinRecipeId";
import { techniqueOf } from "./techniqueDefaults";
import type { AxisFormat, AxisScale, Dataset, RefLine, SeriesStyle } from "./types";
import type { CompositionKind } from "./composition";
import {
  classifyErrorRole,
  normalizeLabel,
  type PlotRecipe,
  type RecipeAxisBreaks,
  type RecipeAxisRange,
  type RecipeChannelRole,
  type RecipeDecorations,
  type RecipeMapView,
  type RecipeSignatureEntry,
} from "./plotRecipe";
import {
  resolvePanels,
  resolvePanelWindow,
  type RecipePanelIssue,
  type ResolvedPanelWindow,
  type ResolvedRecipePanels,
  type ResolvePanelsOptions,
} from "./plotRecipePanels";

export type { RecipePanelBinding, RecipePanelIssue, ResolvedPanelWindow, ResolvedRecipePanels } from "./plotRecipePanels";

/** The re-keyed mapping, ready to apply to `dataset` -- the `PlotView`/
 *  `FigureBindings` shape, but assembled fresh rather than a patch (the
 *  store layer decides how to merge it onto a live view). */
export interface ResolvedRecipeMapping {
  xKey: number | null;
  yKeys: number[];
  y2Keys: number[];
  groupKey: number | null;
  facetKey: number | null;
  errors: ErrorBinding[];
  /** Mirrors `RecipeMapping.yAuto`: the applied view keeps the target's
   *  DEFAULT channel set (`yKeys: null`); `yKeys` then only says which
   *  channels the captured per-series styles landed on. */
  yAuto?: boolean;
}

/** The re-keyed visual payload -- identical field set to `RecipeVisual`
 *  except every signature-entry-id key/list is now a real channel index, and
 *  entries whose signature entry didn't resolve are dropped (their channel
 *  is already named in `unmatched`; there is nothing sane to key a style
 *  override to). */
export interface ResolvedRecipeVisual {
  mark: PlotMark;
  xScale: AxisScale;
  yScale: AxisScale;
  y2Scale: AxisScale | null;
  xRange: RecipeAxisRange;
  yRange: RecipeAxisRange;
  y2Range: RecipeAxisRange;
  xFmt: AxisFormat;
  yFmt: AxisFormat;
  y2Fmt: AxisFormat | null;
  axisBreaks: RecipeAxisBreaks;
  refLines: RefLine[];
  showLegend: boolean;
  legendPos: LegendPos;
  legendXY: LegendXY | null;
  legendFrameXY: [number, number] | null;
  legendSize: [number, number] | null;
  legendTitle: string | null;
  legendStatic: boolean;
  stackMode: boolean;
  waterfall: number;
  waterfallDx: number;
  plotTemplate: string;
  seriesStyles: Record<number, SeriesStyle>;
  seriesLabels: Record<number, string>;
  seriesOrder: number[] | null;
  hiddenChannels: number[];
  /** Gap audit 4 G11: the Y3+ axes, assignments re-keyed to this dataset's channels. */
  yAxes: ExtraYAxis[];
  yAxisOf: Record<number, number>;
  decorations: RecipeDecorations;
  compositionKind: CompositionKind | null;
}

export interface ResolvedRecipeApplication {
  mapping: ResolvedRecipeMapping;
  visual: ResolvedRecipeVisual;
  /** v3: the rebuilt SPATIAL composition (`lib/plotRecipePanels.ts`), or
   *  null for a plain recipe / when no panel resolved. */
  panels: ResolvedRecipePanels | null;
  /** v3: the map view to install on the target dataset, or null. */
  map: RecipeMapView | null;
  /** v3 (Q6): the composite panel window to open instead of a plot window;
   *  absent for every other recipe. */
  panelWindow?: ResolvedPanelWindow;
}

/** `panelIssues` is the structured twin of the panel entries in `unmatched`
 *  -- what the apply dialog offers a rebind for. Always `[]` for a plain
 *  recipe. */
export type RecipeResolution =
  | { resolved: ResolvedRecipeApplication; unmatched: string[]; warnings: string[]; panelIssues: RecipePanelIssue[] }
  | { refused: string };

/** The spatial-panel inputs (`lib/plotRecipePanels.ts`'s options): which
 *  datasets a named panel may bind to, and the user's explicit rebinds. */
export type ResolveRecipeOptions = ResolvePanelsOptions;

const ROLE_LABEL: Record<RecipeChannelRole, string> = {
  x: "X axis",
  y: "Y series",
  y2: "Y2 series",
  group: "Group",
  facet: "Facet",
  error: "Error channel",
};

function fieldName(entry: RecipeSignatureEntry): string {
  return `${ROLE_LABEL[entry.role]} ("${entry.label}")`;
}

/** Human-readable candidate list for an ambiguity/collision warning --
 *  1-based "column N" numbering (the `lib/importwizard.ts` human-facing
 *  convention), each with its raw label so a case-duplicate ("pass" vs.
 *  "PASS") reads clearly rather than looking like the same entry twice. */
function candidateList(labels: readonly string[], indices: readonly number[]): string {
  const parts = indices.map((i) => `${i + 1} ("${labels[i]}")`);
  if (parts.length <= 2) return parts.join(" and ");
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

type ChannelMatch =
  | { kind: "found"; index: number }
  | { kind: "ambiguous"; candidates: number[] }
  | { kind: "none" };

/** Find every current channel matching `entry` at ONE tier, in priority
 *  order: (a) EXACT raw-string label match, (b) folded (case/whitespace-
 *  insensitive) label match, (c) folded alias match -- stopping at the
 *  FIRST tier that produces any candidate at all, never falling through
 *  past it. A tier producing exactly one candidate resolves; a tier
 *  producing MORE than one is genuinely ambiguous and must not silently
 *  pick whichever sorts first -- case-duplicate labels are reachable in
 *  this repo (backend `_encode_categorical` is case-sensitive with no
 *  dedup; in-app rename/find-replace can create "pass"/"PASS" siblings),
 *  so an exact unique match is required to beat a same-folded duplicate
 *  ("B" saved, dataset has both "B" and "b" -> resolves to "B", not
 *  ambiguous) while a genuine fold-only duplicate with no exact hit
 *  refuses to guess. Never matches by index or position (the P1.3
 *  "reordered equivalent XRD columns map correctly" case) -- every tier is
 *  string-based. */
function findChannel(labels: readonly string[], entry: RecipeSignatureEntry): ChannelMatch {
  const byExact = (l: string) => l === entry.label;
  const target = normalizeLabel(entry.label);
  const byFoldedLabel = (l: string) => normalizeLabel(l) === target;
  const aliases = new Set(entry.aliases.map(normalizeLabel));
  const byFoldedAlias = (l: string) => aliases.has(normalizeLabel(l));

  for (const predicate of [byExact, byFoldedLabel, byFoldedAlias]) {
    const candidates: number[] = [];
    for (let i = 0; i < labels.length; i++) if (predicate(labels[i])) candidates.push(i);
    if (candidates.length === 1) return { kind: "found", index: candidates[0] };
    if (candidates.length > 1) return { kind: "ambiguous", candidates };
  }
  return { kind: "none" };
}

/** Resolve `recipe` against `dataset`. Pure -- never mutates any argument.
 *  See the module doc for the refusal-vs-unmatched split. A v3 spatial
 *  recipe's panels resolve through `resolvePanels` with `opts`; their misses
 *  join `unmatched` (so they stage the same preview) and `panelIssues`. */
export function resolveRecipe(recipe: PlotRecipe, dataset: Dataset, opts: ResolveRecipeOptions = {}): RecipeResolution {
  // B2 (figures audit, superseding the old "generic never matches" rule): a
  // "generic"-scoped recipe -- every figure saved from plain CSV/text data --
  // is a STYLE carrier, so it applies to any dataset, re-keyed by label /
  // alias first and, failing that, by column position (see `positional`
  // below). A technique-scoped recipe keeps its technique gate unchanged.
  const generic = recipe.technique === "generic";
  // A BUILT-IN technique recipe also reads a plain CSV (technique "generic") -- but only when every column it names is
  // found by label/alias (checked after the signature loop below); any other technique mismatch is refused outright.
  let plainFile = false;
  if (!generic) {
    const currentTechnique = techniqueOf(dataset);
    if (currentTechnique !== recipe.technique) {
      if (currentTechnique !== "generic" || !isBuiltinPlotRecipeId(recipe.id)) {
        return { refused: `saved for ${recipe.technique}, not ${currentTechnique}` };
      }
      plainFile = true;
    }
  }

  const labels = dataset.data.labels;
  const units = dataset.data.units;
  const currentBindings = dataset.errorRoles ?? inferErrorBindings(dataset.data);
  const currentErrorRole = (channel: number): SignatureErrorRole => classifyErrorRole(currentBindings, channel);

  const unmatched: string[] = [];
  const warnings: string[] = [];
  const resolvedByEntry = new Map<string, number>();
  const timeAxisIds = new Set<string>(); // X entries bound to the dataset's time axis (`xKey: null`)
  // A `yAuto` recipe's Y entries only key per-series STYLES -- the applied
  // view keeps the target's own default channel set -- so a Y entry with no
  // counterpart is a dropped style, not an unbound field.
  const styleOnlyY = recipe.mapping.yAuto === true;
  const reportMiss = (entry: RecipeSignatureEntry): void => {
    if (styleOnlyY && entry.role === "y") warnings.push(`${fieldName(entry)}: no matching column -- its style was not applied`);
    else unmatched.push(fieldName(entry));
  };
  // Entries no label/alias tier matched, kept for the generic positional tier.
  const positional: RecipeSignatureEntry[] = [];

  for (const entry of recipe.signature) {
    if (isTextFacetEntry(entry)) {
      // A text-column facet is found by NAME among this sheet's text columns, or reported with the reason.
      const found = resolveTextFacet(dataset.data, entry);
      if ("key" in found) resolvedByEntry.set(entry.id, found.key);
      else { reportMiss(entry); warnings.push(`${fieldName(entry)}: ${found.reason}`); }
      continue;
    }
    const match = findChannel(labels, entry);
    if (match.kind === "none") {
      // XRD and most instrument files keep X in the time axis, not in `labels`: it is a candidate for an X entry.
      const time = matchesTimeAxis(dataset.data, entry);
      if (time.match) {
        timeAxisIds.add(entry.id);
        continue;
      }
      if (time.unitChanged !== null) {
        warnings.push(`${fieldName(entry)}: unit changed (saved "${entry.unit}", now "${time.unitChanged || "(none)"}")`);
        reportMiss(entry);
        continue;
      }
      if (generic && entry.position !== undefined) positional.push(entry);
      else reportMiss(entry);
      continue;
    }
    if (match.kind === "ambiguous") {
      // A genuine fold-only (or alias-only) duplicate at this tier -- no
      // exact match won outright, so there is no defensible single answer.
      // Never guess: drop the field and report every candidate by name.
      reportMiss(entry);
      warnings.push(`${fieldName(entry)}: ambiguous -- matches columns ${candidateList(labels, match.candidates)}`);
      continue;
    }
    const idx = match.index;
    // The unit trap (a column named "B" in Oe at save time, "B" in Tesla
    // now): only checked when the recipe actually recorded a unit -- an
    // entry saved with no unit has nothing to compare against and always
    // passes this check, same "nothing to check" convention
    // `quickPlotTemplates.ts`'s `resolveChannel` uses.
    if (entry.unit && units[idx] !== entry.unit) {
      warnings.push(`${fieldName(entry)}: unit changed (saved "${entry.unit}", now "${units[idx] || "(none)"}")`);
      reportMiss(entry);
      continue;
    }
    // The errorRole guard (P1-4 idiom, quickPlotTemplates.ts ~238-264): a
    // resolved column whose CURRENT error-role classification no longer
    // matches what it was captured as is not evidence of "the same column"
    // -- it's evidence of a coincidental label collision with a column that
    // now means something structurally different (a value column renamed to
    // what used to be an error column's name, or vice versa). Unlike
    // quickPlotTemplates (which folds this into its own unmatched list),
    // this is a HARD REFUSAL here per the brief: plotting a value column as
    // error whiskers (or an uncertainty column as data) is a worse failure
    // than an unresolved channel, so the whole resolve aborts rather than
    // silently building a plot around it.
    const current = currentErrorRole(idx);
    if (current !== entry.errorRole) {
      return {
        refused:
          `${fieldName(entry)}: saved as "${entry.errorRole}", now classified as "${current}" -- ` +
          "refusing to rebind a value column as an error column (or vice versa)",
      };
    }
    resolvedByEntry.set(entry.id, idx);
  }

  // Generic positional tier: the same column position, provided no label
  // match already claimed it and it still plays the same error role (a
  // position is a weaker guess than a label, so a role change demotes the
  // entry to unmatched rather than refusing the whole recipe). Units are not
  // compared -- a different CSV's column at the same place is expected to
  // carry its own unit. Every positional bind is named in `warnings`, so the
  // apply preview says how each column was chosen.
  const claimed = new Set(resolvedByEntry.values());
  for (const entry of positional) {
    const idx = entry.position!;
    if (idx >= labels.length || claimed.has(idx) || currentErrorRole(idx) !== entry.errorRole) {
      reportMiss(entry);
      continue;
    }
    claimed.add(idx);
    resolvedByEntry.set(entry.id, idx);
    warnings.push(`${fieldName(entry)}: matched by column position ${idx + 1} ("${labels[idx]}")`);
  }

  if (plainFile) {
    const missing = recipe.signature.filter((e) => !resolvedByEntry.has(e.id) && !timeAxisIds.has(e.id));
    if (missing.length > 0) {
      const named = missing.map((e) => `"${fieldName(e)}"${e.aliases?.length ? ` (or ${e.aliases.join(", ")})` : ""}`).join("; ");
      return { refused: `no column ${named} for the ${recipe.technique} recipe` };
    }
  }

  // Cross-entry collision check: TWO DIFFERENT signature entries can each
  // individually resolve unambiguously (per findChannel's own per-entry
  // tiers above) yet still land on the SAME channel index -- one via its
  // own label, another via an alias that happens to equal that label (or
  // any other combination). Picking a winner here would be the identical
  // silent guess findChannel's ambiguity handling above refuses to make, so
  // BOTH (all) colliding entries are demoted to unmatched together, with one
  // warning naming every colliding entry and the shared column.
  const entriesByChannel = new Map<number, RecipeSignatureEntry[]>();
  for (const entry of recipe.signature) {
    const ch = resolvedByEntry.get(entry.id);
    if (ch === undefined) continue;
    const list = entriesByChannel.get(ch) ?? [];
    list.push(entry);
    entriesByChannel.set(ch, list);
  }
  for (const [ch, entries] of entriesByChannel) {
    if (entries.length < 2) continue;
    const names = entries.map(fieldName).join(" and ");
    warnings.push(`${names}: collide on column ${ch + 1} ("${labels[ch]}") -- neither applied`);
    for (const entry of entries) {
      unmatched.push(fieldName(entry));
      resolvedByEntry.delete(entry.id);
    }
  }

  // Belt-and-braces referential-integrity guard (P1.3 code-review finding
  // 2b): `sanitizeRecipes`/`parseRecipe` (lib/plotRecipeIO.ts) already
  // refuse to construct a `PlotRecipe` whose mapping names a signature id
  // that doesn't exist -- but a recipe can also reach this function without
  // passing through that boundary (constructed in-memory, or a future bug
  // upstream), so this function does not simply TRUST every mapping id.
  // `resolveId`/`resolveIdList` below are for MAPPING fields only: an id
  // entirely ABSENT from the signature (not merely unresolved against the
  // dataset -- that case already pushed its own `fieldName`-based message
  // above) is structurally different from an ordinary resolution failure
  // and gets its own synthetic message so it is never silently dropped
  // into a null/missing binding the way the old code did.
  const signatureIds = new Set(recipe.signature.map((e) => e.id));
  function resolveId(id: string | null, role: RecipeChannelRole): number | null {
    if (id === null) return null;
    if (timeAxisIds.has(id)) return null; // the time axis IS the default X
    if (!signatureIds.has(id)) {
      unmatched.push(`${ROLE_LABEL[role]} (unknown saved channel)`);
      return null;
    }
    return resolvedByEntry.get(id) ?? null;
  }
  function resolveIdList(ids: readonly string[], role: RecipeChannelRole): number[] {
    return ids.flatMap((id) => {
      const ch = resolveId(id, role);
      return ch !== null ? [ch] : [];
    });
  }

  const xKey = resolveId(recipe.mapping.xId, "x");
  const yKeys = resolveIdList(recipe.mapping.yIds, "y");
  const y2Keys = resolveIdList(recipe.mapping.y2Ids, "y2");
  const groupKey = resolveId(recipe.mapping.groupId, "group");
  const facetKey = resolveId(recipe.mapping.facetId, "facet");

  const errors: ErrorBinding[] = [];
  for (const e of recipe.mapping.errors) {
    const channel = resolveId(e.channel, "error");
    if (channel === null) continue;
    const target = e.target === null ? -1 : resolveId(e.target, e.axis === "x" ? "x" : "y");
    if (target === null) continue;
    errors.push({ channel, target, axis: e.axis, side: e.side });
  }

  // Plain, silent-drop resolution for VISUAL overrides (unchanged from
  // before findings 2/3): a `seriesStyles`/`seriesOrder`/`hiddenChannels`
  // entry keyed to a channel that didn't resolve (or doesn't exist) has no
  // sane style/order/visibility to fall back to, so it is simply omitted --
  // it is not a channel BINDING, so it never earns an `unmatched` entry of
  // its own (see `ResolvedRecipeVisual`'s doc).
  const resolveList = (ids: readonly string[]): number[] =>
    ids.flatMap((id) => {
      const ch = resolvedByEntry.get(id);
      return ch !== undefined ? [ch] : [];
    });
  // Deep-copies every value (P1.3 code-review finding 3): without this,
  // `seriesStyles` values would be the SAME `SeriesStyle` objects `recipe`
  // itself owns, so a later in-Stage style edit on the applied view would
  // silently mutate the saved recipe too.
  const pickRecord = <T>(rec: Readonly<Record<string, T>>): Record<number, T> => {
    const out: Record<number, T> = {};
    for (const [id, val] of Object.entries(rec)) {
      const ch = resolvedByEntry.get(id);
      if (ch !== undefined) out[ch] = structuredClone(val);
    }
    return out;
  };

  const panelsResolution = recipe.panels ? resolvePanels(recipe.panels, dataset, opts) : null;
  unmatched.push(...(panelsResolution?.unmatched ?? []));
  const windowResolution = recipe.panelWindow ? resolvePanelWindow(recipe.panelWindow, dataset, opts) : null;
  unmatched.push(...(windowResolution?.unmatched ?? []));
  const panelIssues = [...(panelsResolution?.issues ?? []), ...(windowResolution?.issues ?? [])];

  const resolved: ResolvedRecipeApplication = {
    mapping: { xKey, yKeys, y2Keys, groupKey, facetKey, errors, ...(styleOnlyY ? { yAuto: true } : {}) },
    panels: panelsResolution?.panels ?? null,
    map: recipe.map ? { ...recipe.map, colorLimits: recipe.map.colorLimits ? [...recipe.map.colorLimits] : null } : null,
    ...(windowResolution?.window ? { panelWindow: windowResolution.window } : {}),
    visual: {
      mark: recipe.visual.mark,
      xScale: recipe.visual.xScale,
      yScale: recipe.visual.yScale,
      y2Scale: recipe.visual.y2Scale,
      xRange: recipe.visual.xRange,
      yRange: recipe.visual.yRange,
      y2Range: recipe.visual.y2Range,
      xFmt: recipe.visual.xFmt,
      yFmt: recipe.visual.yFmt,
      y2Fmt: recipe.visual.y2Fmt,
      axisBreaks: recipe.visual.axisBreaks,
      // Deep-copied, same reason as `decorations` below: these are mutable
      // objects owned by `recipe`.
      refLines: structuredClone(recipe.visual.refLines),
      showLegend: recipe.visual.showLegend,
      legendPos: recipe.visual.legendPos,
      legendXY: recipe.visual.legendXY,
      legendFrameXY: recipe.visual.legendFrameXY ?? null,
      legendSize: recipe.visual.legendSize,
      legendTitle: recipe.visual.legendTitle,
      legendStatic: recipe.visual.legendStatic,
      stackMode: recipe.visual.stackMode,
      waterfall: recipe.visual.waterfall,
      waterfallDx: recipe.visual.waterfallDx ?? 0,
      plotTemplate: recipe.visual.plotTemplate,
      seriesStyles: pickRecord(recipe.visual.seriesStyles),
      seriesLabels: pickRecord(recipe.visual.seriesLabels),
      seriesOrder: recipe.visual.seriesOrder ? resolveList(recipe.visual.seriesOrder) : null,
      hiddenChannels: resolveList(recipe.visual.hiddenChannels),
      yAxes: structuredClone(recipe.visual.yAxes ?? []),
      yAxisOf: pickRecord(recipe.visual.yAxisOf ?? {}),
      // Deep-copied (finding 3): `decorations` arrays hold objects owned by
      // `recipe` -- without this, mutating an applied annotation/shape would
      // silently mutate the saved recipe too.
      decorations: structuredClone(recipe.visual.decorations),
      compositionKind: recipe.visual.compositionKind,
    },
  };

  return { resolved, unmatched, warnings, panelIssues };
}
