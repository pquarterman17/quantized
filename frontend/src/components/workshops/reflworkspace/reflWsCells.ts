// Reflectometry workspace: what the sample table needs to know to draw a cell, apart from the model's own numbers. Pure.
//
//   * `fitCells`: the fit's error, "at limit" and "not determined" for each wire name;
//   * `setInfos`: the data sets as the table names and colours them (the colour is the plots' colour of that data set);
//   * `shownValue` / `storedValue`: a value as a cell shows it and as the model keeps it (the magnetic SLD in the chosen unit,
//     read back exactly: typing 800 in kA/m shows 800).

import { perAngstromSq, type MagUnit } from "../../../lib/reflMagUnit";
import { stderrOf, type ErrorConvention } from "../../../lib/reflErrors";
import type { LayerField, SampleId, WsModel } from "./reflWsTypes";
import { displayValue, fromShown, toShown } from "./modelPaneView";
import { chipColour } from "./reflWsPlots";
import type { WsParamResult } from "./reflWsResults";
import { EXTENSION } from "../../../lib/nameTail";

export interface FitCell {
  value: number;
  stderr: number | null;
  atLimit: boolean;
  /** The limit the fit stopped at (from the request it ran with), when it stopped at one. */
  limit?: number;
  /** Which end it was, and the limits the fit ran between: what a widening starts from (the defaults have moved on with the value since). */
  side?: "lo" | "hi";
  range?: readonly [number, number];
  notDetermined: boolean;
}

/** The request's own limits by wire name (what the fit really used, defaults included). */
export type SentBounds = readonly { name: string; min: number | null; max: number | null }[];

/** The fitted parameters by wire name (the ones the fit moved). */
export function fitCells(params: readonly WsParamResult[] | undefined | null, errors: ErrorConvention = "scaled", sent: SentBounds = []): ReadonlyMap<string, FitCell> {
  const out = new Map<string, FitCell>();
  const bounds = new Map(sent.map((b) => [b.name, b]));
  const stoppedAt = (name: string, v: number): { limit: number; side: "lo" | "hi"; range: readonly [number, number] } | undefined => {
    const b = bounds.get(name);
    if (!b || b.min === null || b.max === null) return undefined;
    const near = (x: number): boolean => Math.abs(x - v) <= 1e-6 * Math.max(Math.abs(x), Math.abs(v), 1e-300);
    return near(b.max) ? { limit: b.max, side: "hi", range: [b.min, b.max] } : near(b.min) ? { limit: b.min, side: "lo", range: [b.min, b.max] } : undefined;
  };
  for (const p of params ?? []) {
    if (!p.vary || p.tie || p.derived) continue;
    const stop = p.at_bound ? stoppedAt(p.name, p.value) : undefined;
    out.set(p.name, { value: p.value, stderr: stderrOf(p, errors), atLimit: !!p.at_bound, ...(stop ? { limit: stop.limit, side: stop.side, range: stop.range } : {}), notDetermined: !!p.not_determined });
  }
  return out;
}

/** The fit's word about a cell, only while the cell still holds the number the fit found (an edit since makes it stale). */
export function freshFit(cell: FitCell | undefined, current: number): FitCell | undefined {
  if (!cell) return undefined;
  const scale = Math.max(Math.abs(cell.value), Math.abs(current), 1e-300);
  return Math.abs(cell.value - current) <= 1e-6 * scale ? cell : undefined;
}

export interface SetInfo {
  id: SampleId;
  name: string;
  /** The CSS colour of the data set (the colour of its curves). */
  colour: string;
}

const DEFAULT_LABEL = /^(?:Sample \d+|S\d)$/;

/** The data sets in the order the plots colour them (the order their first curve appears), named by the user's label, else
 *  by the measurement's own name. `fileNames` maps a library data id to its name. */
export function setInfos(model: WsModel, fileNames: ReadonlyMap<string, string>): SetInfo[] {
  const order: SampleId[] = [];
  for (const d of model.data) if (!order.includes(d.sample)) order.push(d.sample);
  if (order.length === 0) order.push("S1");
  const raw = order.map((id) => {
    const label = model.samples.find((s) => s.id === id)?.label ?? id;
    const file = fileNames.get(model.data.find((d) => d.sample === id)?.channel.datasetId ?? "");
    return DEFAULT_LABEL.test(label) && file ? file.replace(EXTENSION, "") || file : label;
  });
  // Two data sets of one name (one file fitted as several) are told apart by their number, as the plots do.
  return order.map((id, k) => ({ id, name: raw.indexOf(raw[k]) !== k || raw.lastIndexOf(raw[k]) !== k ? `Data set ${k + 1}` : raw[k], colour: chipColour(k) }));
}

const FIELD_SIG = 5;

/** A value as its cell shows it (the magnetic SLD in the chosen unit). */
export function shownValue(field: LayerField, v: number, unit: MagUnit): number {
  if (field !== "msld" || unit === "sld") return displayValue(field, v);
  const x = Number((v * perAngstromSq(unit)).toPrecision(12));
  return Number(x.toPrecision(FIELD_SIG));
}

/** What a number typed in a cell stores. */
export function storedValue(field: LayerField, shown: number, unit: MagUnit): number {
  if (field !== "msld" || unit === "sld") return fromShown(field, shown);
  return Number((shown / perAngstromSq(unit)).toPrecision(12));
}

/** The unit-aware number, whole (the cell's tooltip, the limits boxes). */
export function exactShown(field: LayerField, v: number, unit: MagUnit): number {
  return field === "msld" && unit !== "sld" ? Number((v * perAngstromSq(unit)).toPrecision(12)) : toShown(field, v);
}

/** An error as a short text in the same unit as the cell ("± 0.03"). */
export function errorText(field: LayerField, stderr: number, unit: MagUnit): string {
  const x = exactShown(field, stderr, unit);
  const text = x >= 100 ? String(Math.round(x)) : Number(x.toPrecision(2)).toString();
  return `± ${text}`;
}
