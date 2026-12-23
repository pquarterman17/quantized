// `/api/refl-map/extract`: one reflectivity curve from a low-angle detector
// map. Only the lazy "Detector map to reflectivity" window calls it. The map is
// tens of MB, so the path is on the dataset-handle list (lib/api/datasetCache):
// it is sent once (not at all after an import) and then by handle.

import type { DataStruct } from "../types";
import { postJSON } from "./http";
import type { components } from "./schema";

export type ReflMapOptions = Partial<components["schemas"]["ReflMapOptions"]>;

export interface ReflMapCheck {
  id: string;
  status: "ok" | "warn" | "fail";
  value: Record<string, unknown> | null;
}

/** One sample angle: what the band and windows held. Positions are 2theta in deg. */
export interface ReflMapAngle {
  omega: number;
  included: boolean;
  reason: string | null;
  flags: string[];
  /** 2theta - 2 omega the band is centred on. */
  centre: number;
  left?: [number, number] | null;
  right?: [number, number] | null;
  signal?: number;
  background?: number;
  net?: number;
  err?: number;
  /** Background density (counts/s per deg) at the band centre, and its slope. */
  density?: number;
  slope?: number;
}

export interface ReflMapDetails {
  ridge: { offset_deg: number; theta_offset_deg: number; theta_offset_err_deg: number };
  band: { half_width_deg: number; gap_deg: number; window_deg: number; channel_deg: number };
  resolution: { source: string; sigma_theta_deg: number | null };
  angles: ReflMapAngle[];
  checks: { verdict: "ok" | "check" | "fail"; checks: ReflMapCheck[] } | null;
  normalized: boolean;
}

export interface ReflMapResponse {
  curve: DataStruct;
  details: ReflMapDetails;
}

export function extractReflMap(
  body: { dataset: DataStruct; options: ReflMapOptions; quick: boolean },
  signal?: AbortSignal,
): Promise<ReflMapResponse> {
  return postJSON("/api/refl-map/extract", body, signal);
}
