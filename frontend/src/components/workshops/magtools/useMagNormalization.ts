// Magnetometry Units tab — state hook for explicit-basis sample normalization
// (MAIN_PLAN #42). Owns the SampleProfile form, the basis/output-unit choice,
// the live calculation summary, the explicit "Use metadata values" fill, the
// saved-profile actions, and Apply. MagToolsPanel calls it (not the pane,
// which unmounts on every tab switch), so the user's choices survive tabs.
//
// Rules this hook enforces (the item's contract):
//  - The basis is only ever the user's choice. Nothing reads metadata to pick
//    one, and a fill or a loaded profile leaves it alone.
//  - Apply is NON-DESTRUCTIVE: it writes a NEW dataset, never the source's
//    values, and records every geometry input, original unit, canonical value,
//    basis, output unit, factor and formula in `magnetometry_normalization`.
//  - The summary is derived from the current form on every render, so it can
//    never describe a stale profile; the same summary gates Apply.
//
// Gaps (NaN) follow the elementwise contract of the old Units tab: each axis
// is substituted on the way out and restored on the way back
// (lib/api/finiteSubstitute.ts), so a moment gap never costs a good field.

import { useState } from "react";

import { restoreSubstituted, substituteGaps } from "../../../lib/api/finiteSubstitute";
import { normalizeMagMoment } from "../../../lib/api/magnetometry";
import { analysisSeries } from "../../../lib/analysisInputs";
import { stampXIdentity } from "../../../lib/magDataKind";
import { ownXKey } from "../../../lib/perSeriesX";
import {
  convertQuantityUnit,
  emptySampleProfile,
  makeQuantity,
  profileWire,
  PROFILE_FIELDS,
  type ProfileField,
  type SampleGeometry,
  type SampleProfile,
} from "../../../lib/sampleGeometry";
import { normalizationProvenance, withFieldConversion } from "../../../lib/normalizationProvenance";
import {
  BASIS_OPTIONS,
  geometriesFor,
  outputUnitsFor,
  summarizeNormalization,
  type NormalizationBasis,
  type NormalizationSummary,
} from "../../../lib/sampleNormalization";
import { profileFromMetadata } from "../../../lib/sampleProfileMetadata";
import type { DataStruct, Dataset } from "../../../lib/types";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { carriedRowState } from "../../../lib/carriedRowState";
import { declaredUnits } from "./magRows";
import { commitComputedOutput } from "../../../store/commitComputedOutput";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { profileFromRecord } from "../../../lib/sampleProfileSeed";
import { seedChoice, useReopenSeed } from "../resultcommit/useReopenSession";
import { useReplaceLayoutBlock } from "../resultcommit/useReplaceLayoutBlock";
import { magChannelsExtra } from "./magReopen";
import { carryNote, sourceErrors, withCarriedErrors, type CarriedColumn } from "../../../lib/derivedErrorCarry";
import {
  FIELD_UNITS,
  requestView,
  resolveCurrentRequest,
  resolvedSourceStillCurrent,
  sourceUnits,
} from "./useMagTools";
import { magColumns, resolveMagInputs } from "./magInputs";
import { useSampleProfiles, type SampleProfilesApi } from "./useSampleProfiles";
import { EXTENSION } from "../../../lib/nameTail";

type Texts = Record<ProfileField, string>;

const textOf = (v: number | null): string => (v === null || !Number.isFinite(v) ? "" : String(v));
const textsOf = (p: SampleProfile): Texts =>
  Object.fromEntries(PROFILE_FIELDS.map((f) => [f, textOf(p[f].value)])) as Texts;

/** "" -> null (blank); anything Number() cannot read -> NaN (named invalid). */
export function parseEntered(text: string): number | null {
  const t = text.trim();
  return t === "" ? null : Number(t);
}

/** Area basis cannot use a direct volume; fall back to the first area path. */
function fitGeometry(basis: NormalizationBasis, geometry: SampleGeometry): SampleGeometry {
  const allowed = geometriesFor(basis);
  return allowed.length && !allowed.includes(geometry) ? allowed[0] : geometry;
}

const NORMALIZATION_PRODUCER = { id: "mag-normalization", label: "Magnetometry normalization", version: 2 } as const;

const NOTHING_TO_DO = "Nothing to change: choose a basis, another output unit, or another field unit.";

interface Readout {
  owners: readonly string[];
  warning: string | null;
  error: string | null;
  notice: string | null;
}
const EMPTY: Readout = { owners: [], warning: null, error: null, notice: null };

export interface MagNormalizationState {
  active: Dataset | null;
  fromField: string | null;
  xUnit: string;
  fromMoment: string;
  /** The column states no moment (or field) unit: the user declares it here; nothing is assumed. */
  momentUnitMissing: boolean;
  fieldUnitMissing: boolean;
  declaredMoment: string;
  setDeclaredMoment: (u: string) => void;
  declaredField: string;
  setDeclaredField: (u: string) => void;
  basis: NormalizationBasis;
  setBasis: (b: NormalizationBasis) => void;
  outputUnits: readonly string[];
  toMoment: string;
  setToMoment: (u: string) => void;
  fieldUnits: readonly string[];
  toField: string;
  setToField: (u: string) => void;
  profile: SampleProfile;
  texts: Texts;
  setGeometry: (g: SampleGeometry) => void;
  setFieldText: (f: ProfileField, text: string) => void;
  /** Re-express the field in `unit`, keeping the physical quantity. */
  setFieldUnit: (f: ProfileField, unit: string) => void;
  summary: NormalizationSummary;
  /** Why Apply is disabled, or null. Always names the exact field. */
  applyBlocked: string | null;
  busy: boolean;
  /** A reopened result's recorded setting that could not be restored (Replace is off), or null. */
  seedProblem: string | null;
  warning: string | null;
  error: string | null;
  notice: string | null;
  fillFromMetadata: () => void;
  profiles: SampleProfilesApi;
  saveProfile: (name: string) => void;
  loadProfile: (id: string) => void;
  apply: () => Promise<void>;
}

export function useMagNormalization(): MagNormalizationState {
  const active = useActiveDataset();
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const profiles = useSampleProfiles();
  // Lane RO3: opened from a committed Units result, start from its recorded
  // basis, units and sample profile (read once, only on the recorded source).
  const seed = useReopenSeed(NORMALIZATION_PRODUCER.id, active?.id)?.settings;
  const [seeded] = useState(() => {
    if (!seed) return null;
    const profile = profileFromRecord(seed["profile"], seed["geometry"]);
    const recorded = seedChoice(seed["basis"], BASIS_OPTIONS.map((o) => o.value), "none");
    return profile && recorded === seed["basis"] ? { profile, basis: recorded } : { profile: null, basis: null };
  });
  const [seedProblem, setSeedProblem] = useState<string | null>(() =>
    seeded && !seeded.profile ? "The recorded sample profile or basis could not be restored, so the form starts empty; set it again. Replace is off until then." : null);
  useReplaceLayoutBlock(NORMALIZATION_PRODUCER.id, active?.id, null, seedProblem);
  const [basis, setBasisState] = useState<NormalizationBasis>(() => seeded?.basis ?? "none");
  const [chosenMoment, setToMoment] = useState(() => (seeded?.profile && typeof seed?.["toMoment"] === "string" ? seed["toMoment"] : ""));
  // "" = keep the source's own field unit: normalizing never silently
  // converts the field axis as a side effect.
  const [chosenField, setToField] = useState(() => (seeded?.profile && typeof seed?.["toField"] === "string" ? seed["toField"] : ""));
  const [form, setFormState] = useState(() => {
    const p = seeded?.profile ?? emptySampleProfile();
    return { profile: p, texts: textsOf(p) };
  });
  // Any edit of the form is the user setting it again: the seed problem is over.
  const setForm: typeof setFormState = (next) => { setSeedProblem(null); setFormState(next); };
  const [busy, setBusy] = useState(false);
  const [readout, setReadout] = useState<Readout>(EMPTY);
  const visible = active && readout.owners.includes(active.id) ? readout : EMPTY;

  // A column that states no unit has none until the user says which it is (never assumed).
  // A declaration belongs to the worksheet column it was made for, never to the next one.
  const columns = active ? magColumns(active, xKey, yKeys, seriesOrder) : null;
  const momentKey = `${active?.id}:${columns?.yKey}:${active?.data.labels[columns?.yKey ?? 0]}`;
  const fieldKey = `${active?.id}:${columns?.xKey}:${active?.data.labels[columns?.xKey ?? -1]}`;
  const [momentDecl, setMomentDecl] = useState({ key: "", unit: "" });
  const [fieldDecl, setFieldDecl] = useState({ key: "", unit: "" });
  const declaredMoment = momentDecl.key === momentKey ? momentDecl.unit : "";
  const declaredField = fieldDecl.key === fieldKey ? fieldDecl.unit : "";
  const setDeclaredMoment = (unit: string): void => setMomentDecl({ key: momentKey, unit });
  const setDeclaredField = (unit: string): void => setFieldDecl({ key: fieldKey, unit });
  const srcRaw = active ? sourceUnits(active, xKey, yKeys, seriesOrder) : null;
  const momentUnitMissing = !!srcRaw && srcRaw.fromMoment === "";
  const fieldUnitMissing = !!srcRaw && srcRaw.fromField === "";
  const src = srcRaw && declaredUnits(srcRaw, declaredMoment, declaredField);
  const fromMoment = src?.fromMoment ?? "";
  // A non-field x (an M(T) curve) is never converted: its own unit is the only
  // choice. A field unit outside the standard list is offered as-is.
  const fieldUnits = src && src.fromField == null ? [src.xUnit]
    : src?.fromField && !FIELD_UNITS.includes(src.fromField) ? [src.fromField, ...FIELD_UNITS] : FIELD_UNITS;
  const toField = chosenField && fieldUnits.includes(chosenField) ? chosenField : (src?.fromField || src?.xUnit || "");
  const outputUnits = outputUnitsFor(basis, fromMoment);
  // Derived, never stored: switching basis or dataset can never leave a unit
  // from another family selected.
  const toMoment = outputUnits.includes(chosenMoment) ? chosenMoment : (outputUnits[0] ?? "");
  const summary = summarizeNormalization(form.profile, basis, fromMoment, toMoment);
  // Declaring a unit the column lacked IS something to do (a copy that states it), even with no conversion.
  const nothingToDo = basis === "none" && toMoment === fromMoment && !momentUnitMissing && !fieldUnitMissing && (src?.fromField == null || src.fromField === toField);
  const applyBlocked = !active ? "Select a dataset first."
    : (fieldUnitMissing && !declaredField ? "The field column has no unit. Choose the unit it is in (above); nothing is assumed." : null)
      ?? summary.problem ?? (nothingToDo ? NOTHING_TO_DO : null);

  const replaceProfile = (p: SampleProfile): void =>
    setForm({ profile: { ...p, geometry: fitGeometry(basis, p.geometry) }, texts: textsOf(p) });
  const setBasis = (b: NormalizationBasis): void => {
    setBasisState(b);
    setSeedProblem(null);
    setReadout((r) => (r.notice === null ? r : { ...r, notice: null })); // "Filled from metadata: …" described the OTHER basis's form
    setForm((f) => ({ ...f, profile: { ...f.profile, geometry: fitGeometry(b, f.profile.geometry) } }));
  };
  const setGeometry = (g: SampleGeometry): void => setForm((f) => ({ ...f, profile: { ...f.profile, geometry: g } }));
  const setFieldText = (field: ProfileField, text: string): void =>
    setForm((f) => ({
      profile: { ...f.profile, [field]: makeQuantity(field, parseEntered(text), f.profile[field].unit) },
      texts: { ...f.texts, [field]: text },
    }));
  const setFieldUnit = (field: ProfileField, unit: string): void =>
    setForm((f) => {
      const q = convertQuantityUnit(field, f.profile[field], unit);
      // An unparseable entry is kept verbatim under the new unit: there is no
      // physical value to preserve, and silently clearing it would hide it.
      const text = q.value !== null && Number.isFinite(q.value) ? String(q.value) : f.texts[field];
      return { profile: { ...f.profile, [field]: q }, texts: { ...f.texts, [field]: text } };
    });

  const note = (notice: string | null, error: string | null = null): void =>
    setReadout({ owners: active ? [active.id] : [], warning: null, error, notice });

  const fillFromMetadata = (): void => {
    if (!active) return;
    const fill = profileFromMetadata(active.data.metadata, form.profile, fromMoment, basis === "none" ? "mass" : basis);
    if (!fill) {
      note(null, `This dataset's metadata states no sample ${basis === "none" ? "mass" : basis} or geometry; nothing was filled.`);
      return;
    }
    if (fill.kind === "refused") {
      note(null, fill.reason);
      return;
    }
    if (fill.kind === "offer") {
      note(fill.message);
      return;
    }
    replaceProfile(fill.profile);
    note(`Filled from metadata: ${fill.filled.join("; ")}. Check the units before applying.`);
  };
  const saveProfile = (name: string): void => {
    const saved = profiles.save(name, form.profile);
    if (saved.ok) note(`Saved sample profile "${saved.name}".`);
    else note(null, saved.reason);
  };
  const loadProfile = (id: string): void => {
    const p = profiles.get(id);
    if (!p) return;
    replaceProfile(p);
    note(`Loaded sample profile "${profiles.saved.find((s) => s.id === id)?.name ?? id}" into the form. Nothing is applied until you press Apply.`);
  };

  async function apply(): Promise<void> {
    if (!active) return;
    const request = requestView(active.id, xKey, yKeys, seriesOrder);
    const owners = [request.sourceId];
    const profile = form.profile;
    const fail = (error: string): void => setReadout({ owners, warning: null, error, notice: null });
    setBusy(true);
    setReadout(EMPTY);
    try {
      const ds = await resolveCurrentRequest(request);
      if (!ds) return;
      const rawFrom = sourceUnits(ds, request.xKey, request.yKeys, request.seriesOrder);
      const from = declaredUnits(rawFrom, declaredMoment, declaredField);
      if (from.fromField === "") return fail("The field column has no unit. Choose the unit it is in; nothing is assumed.");
      // Re-derived from the RESOLVED source: a lazy book's real moment unit
      // decides the summary, not the placeholder the panel rendered with.
      const units = outputUnitsFor(basis, from.fromMoment);
      const outUnit = units.includes(chosenMoment) ? chosenMoment : (units[0] ?? "");
      const plan = summarizeNormalization(profile, basis, from.fromMoment, outUnit);
      if (plan.problem) return fail(plan.problem);
      const outField = from.fromField == null ? from.xUnit : chosenField || from.fromField;
      if (basis === "none" && outUnit === from.fromMoment && rawFrom.fromMoment !== "" && rawFrom.fromField !== "" && (from.fromField == null || from.fromField === outField)) return fail(NOTHING_TO_DO);
      const inputs = resolveMagInputs(ds, request.xKey, request.yKeys, request.seriesOrder);
      if (!inputs.ok) return fail(inputs.reason);
      const { x, y, yKey } = analysisSeries(inputs);
      const xs = substituteGaps(x);
      const ys = substituteGaps(y);
      const anyX = xs.finite.includes(true);
      const anyY = ys.finite.includes(true);
      if (x.length === 0 || (!anyX && !anyY)) return fail("No finite field or moment values to convert.");
      const warnings: string[] = [];
      if (!anyX) warnings.push("Every field value is a gap; the converted x column is all gaps.");
      if (!anyY) warnings.push("Every moment value is a gap; the converted y column is all gaps.");
      if (from.fromField == null) warnings.push(`x (${from.xLabel || "unnamed"}) is not a field, so only the moment was converted.`);
      const res = await normalizeMagMoment({
        x: xs.safe,
        y: ys.safe,
        from_field: from.fromField ?? from.xUnit,
        to_field: outField,
        from_moment: from.fromMoment,
        basis,
        to_moment: outUnit,
        geometry: plan.geometry ?? "",
        profile: profileWire(profile),
      });
      if (!resolvedSourceStillCurrent(request, ds.data)) return;
      const metadata = { ...ds.data.metadata };
      const fromX = from.fromField ?? from.xUnit;
      // The returned unit is the authority for what was written: a new record
      // only when the backend really produced the requested moment unit.
      const momentRequested = basis !== "none" || outUnit !== from.fromMoment;
      if (momentRequested && res.y_unit === outUnit) {
        metadata.magnetometry_normalization = normalizationProvenance({
          profile, summary: plan, record: res, toField: res.x_unit,
          source: {
            datasetId: ds.id, datasetName: ds.name, xKey: ownXKey(ds, request.xKey, yKey), yKey,
            channel: ds.data.labels[yKey] ?? "", xUnit: fromX,
          },
        });
      } else {
        if (momentRequested) warnings.push(`The moment stayed in ${res.y_unit}; no normalization was recorded.`);
        // Field-only: an earlier normalization record keeps its moment part,
        // but its field part must follow the x axis it now describes.
        const chained = res.x_unit !== fromX
          ? withFieldConversion(metadata.magnetometry_normalization, {
            from_field: fromX, to_field: res.x_unit, source_dataset_id: ds.id, source_dataset_name: ds.name,
          })
          : null;
        if (chained) metadata.magnetometry_normalization = chained;
      }
      // Bound error columns follow the scale: sigma' = |factor| * sigma, per axis
      // (a unit conversion is purely multiplicative). The x factor is read from
      // the backend with a unit probe so it is the SAME conversion the x column got.
      const found = sourceErrors(ds, inputs.data, yKey, inputs.xKey);
      const carriedCols: CarriedColumn[] = [];
      if (found.carried.length) {
        const needX = found.carried.some((c) => c.role.axis === "x");
        const xFactor = needX && anyX
          ? Math.abs((await normalizeMagMoment({
            x: [1], y: [1], from_field: from.fromField ?? from.xUnit, to_field: outField, from_moment: from.fromMoment,
            basis, to_moment: outUnit, geometry: plan.geometry ?? "", profile: profileWire(profile),
          })).x[0] ?? Number.NaN)
          : 1;
        if (!resolvedSourceStillCurrent(request, ds.data)) return;
        for (const c of found.carried) {
          const f = c.role.axis === "x" ? xFactor : Math.abs(res.factor);
          if (!Number.isFinite(f)) { found.dropped.push(`"${c.label}" could not be converted`); continue; }
          carriedCols.push({
            role: c.role, label: c.label, unit: c.role.axis === "x" ? res.x_unit : res.y_unit,
            values: c.values.map((v) => Math.abs(v) * f),
          });
        }
      }
      const note = carryNote({ carried: found.carried.filter((c) => carriedCols.some((k) => k.role === c.role)), dropped: found.dropped }, "scaled by |factor|");
      const base: DataStruct = {
        time: restoreSubstituted(res.x, xs.finite),
        values: restoreSubstituted(res.y, ys.finite).map((v) => [v]),
        labels: [ds.data.labels[yKey] ?? "Moment"],
        units: [res.y_unit],
        metadata: stampXIdentity(metadata, ds.data, ownXKey(ds, request.xKey, yKey), res.x_unit),
      };
      const { data, errorRoles } = withCarriedErrors(base, carriedCols);
      // One undo step, no duplicate on a repeat Apply, stale when the source
      // changes (store/analysisOutputCommit.ts).
      const rowState = carriedRowState(ds, ds.data.time.length);
      const outcome = commitComputedOutput({
        producer: NORMALIZATION_PRODUCER,
        sources: [{ id: ds.id, computedOn: analysisDataFingerprint(ds) }],
        settings: {
          basis, toMoment: outUnit, toField: res.x_unit, xKey: request.xKey, yKey, profile: profileWire(profile),
          geometry: profile.geometry,
        },
        reopenExtra: magChannelsExtra(ds, request.xKey, yKey),
        xKey: ownXKey(ds, request.xKey, yKey), // the X the data was read against (C9)
        name: `${ds.name.replace(EXTENSION, "")} (${res.y_unit})`, data, errorRoles, patch: rowState.patch,
        status: `converted to ${res.x_unit} / ${res.y_unit}${note ? `; ${note}` : ""}${rowState.note ? `; ${rowState.note}` : ""}`,
      });
      if (outcome.kind === "refused") return fail(outcome.reason);
      if (res.warning) warnings.push(res.warning);
      if (found.dropped.length) warnings.push(`Error column dropped: ${found.dropped.join("; ")}.`);
      setReadout({ owners: [...owners, outcome.outputId], warning: warnings.length ? warnings.join(" ") : null, error: null, notice: null });
    } catch (e) {
      fail(e instanceof Error ? e.message : "normalization failed");
    } finally {
      setBusy(false);
    }
  }

  return {
    active, fromField: src?.fromField ?? null, xUnit: src?.xUnit ?? "", fromMoment,
    momentUnitMissing, fieldUnitMissing, declaredMoment, setDeclaredMoment, declaredField, setDeclaredField,
    basis, setBasis, outputUnits, toMoment, setToMoment,
    fieldUnits, toField, setToField,
    profile: form.profile, texts: form.texts, setGeometry, setFieldText, setFieldUnit,
    summary, applyBlocked, busy, seedProblem,
    warning: visible.warning, error: visible.error, notice: visible.notice,
    fillFromMetadata, profiles, saveProfile, loadProfile, apply,
  };
}
