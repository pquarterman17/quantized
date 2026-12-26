// The half of `./plotview` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./plotview` re-exports it, so importers name that module.



export function strOrDefault(v: unknown, d: string): string {
  return typeof v === "string" ? v : d;
}
