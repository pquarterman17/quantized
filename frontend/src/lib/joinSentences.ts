// One notice built from several parts. Each part is a sentence or a clause; joining them with a bare space ran two
// sentences together when the first had no full stop ("...they were written for The page's colour legend is not
// drawn", pass 30 C1). Every non-empty part is trimmed, and every part but the last gets a full stop when it has no end
// punctuation (the last is left exactly as written, so a lone note is never altered).
export function joinSentences(parts: readonly (string | null | undefined | false)[]): string | null {
  const kept = parts.flatMap((p) => (typeof p === "string" && p.trim() ? [p.trim()] : []));
  return kept.length ? kept.map((s, i) => (i < kept.length - 1 && !/[.!?…:]$/.test(s) ? `${s}.` : s)).join(" ") : null;
}
