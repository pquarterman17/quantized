// What a Curie-Weiss fit can take from the file itself: the sample mass and molar mass a Quantum Design header states,
// and which column is the applied field. Everything here is a DEFAULT the user can overwrite; the note says where each
// value came from, and drops a value's claim as soon as the user types a different one. Pure: no store, no React.

import type { DataStruct } from "../../../lib/types";
import { fieldColumns } from "./curieWeissData";

export interface CurieWeissHeaderDefaults {
  /** Sample mass in mg, or null when the header has none (or the moment is not in emu). */
  massMg: number | null;
  /** Molar mass in g/mol, or null. */
  molarMass: number | null;
  /** The column of the file's own applied-field reading, or null when it cannot be told from the others. */
  fieldIndex: number | null;
  fieldLabel: string | null;
}

const asRecord = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const positive = (raw: unknown): number | null => {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** "Magnetic Field", "Field", "Applied Field" (without a Min./Max./Std. qualifier) is the reading at each point. */
const OWN_FIELD = /^(applied |magnetic )?field$/i;

export function curieWeissHeaderDefaults(
  data: DataStruct, yKey: number, errorChannels: readonly number[] = [],
): CurieWeissHeaderDefaults {
  const info = asRecord(data.metadata?.instrument);
  // The QD header gives no unit for the mass. mg is what MultiVu's sample dialog uses, and the same reading
  // `sampleProfileMetadata` makes; it is refused when the moment is not in emu (MOMENT_UNITS other than 0).
  const momentUnits = info?.MOMENT_UNITS;
  const emu = momentUnits === undefined || String(momentUnits).trim() === "0";
  const fields = fieldColumns(data, yKey, errorChannels);
  const own = fields.filter((f) => OWN_FIELD.test(f.label.trim()));
  const chosen = fields.length === 1 ? fields[0] : own.length === 1 ? own[0] : null;
  return {
    massMg: emu ? positive(info?.SAMPLE_MASS) : null,
    molarMass: positive(info?.SAMPLE_MOLECULAR_WEIGHT),
    fieldIndex: chosen?.index ?? null,
    fieldLabel: chosen ? `${chosen.label} (${chosen.unit})` : null,
  };
}

/** The sentence under the inputs: which of the current values still are the header's. "" when none is. */
export function curieWeissHeaderNote(
  header: CurieWeissHeaderDefaults, current: { massMg: number; molarMass: number; fieldIndex: number | null },
): string {
  const parts: string[] = [];
  if (header.massMg !== null && current.massMg === header.massMg) {
    parts.push(`sample mass ${header.massMg} mg (SAMPLE_MASS; the header gives no unit, mg is assumed, so check it)`);
  }
  if (header.molarMass !== null && current.molarMass === header.molarMass) {
    parts.push(`molar mass ${header.molarMass} g/mol (SAMPLE_MOLECULAR_WEIGHT)`);
  }
  if (header.fieldIndex !== null && current.fieldIndex === header.fieldIndex) {
    parts.push(`applied field ${header.fieldLabel} (the file's own field reading)`);
  }
  return parts.length ? `From the file: ${parts.join("; ")}. Type a different value to replace one.` : "";
}
