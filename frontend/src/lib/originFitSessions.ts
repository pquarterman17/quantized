// `metadata.origin_fit_sessions` (io/origin_project/opju_fit_sessions.py): the fits an
// Origin project saved on this worksheet, each with Origin's function name, its
// parameters in Origin's order, and (when the library has that function with the same
// parameters) the registry model and start values in the registry's order.

export interface OriginFitSession {
  function: string;
  model: string | null;
  refusal: string | null;
  params: { name: string; value: number }[];
  /** Registry order; present only when `model` is. */
  p0?: number[];
  yChannel: number;
}

export function readFitSessions(meta: Record<string, unknown>): OriginFitSession[] {
  const raw = meta.origin_fit_sessions;
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is OriginFitSession => {
    if (!r || typeof r !== "object") return false;
    const s = r as Record<string, unknown>;
    return (
      typeof s.function === "string" &&
      Array.isArray(s.params) &&
      typeof s.yChannel === "number" &&
      (s.model === null || typeof s.model === "string")
    );
  });
}
