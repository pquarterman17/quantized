// POST /api/magnetic/transition-temperature (Tc, T_N, superconducting Tc from M(T)).

import { postJSON } from "./http";
import type { components } from "./schema";

export type TransitionResponse = components["schemas"]["TransitionResponse"];
export type TransitionBranch = components["schemas"]["TransitionBranch"];
export type TransitionRow = components["schemas"]["TransitionRow"];
export type TransitionMethod = "auto" | "steepest" | "chi_peak" | "fisher" | "two_tangent" | "sc_step";

export function magneticTransitionTemperature(body: {
  temperature: number[];
  value: number[];
  methods: TransitionMethod[];
  window?: number | null;
}): Promise<TransitionResponse> {
  return postJSON("/api/magnetic/transition-temperature", {
    temperature: body.temperature,
    value: body.value,
    methods: body.methods,
    ...(body.window ? { window: body.window } : {}),
  });
}
