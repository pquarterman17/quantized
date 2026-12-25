// Map stack fit: pair each layer with its error map by NAME. A layer "T300" pairs with
// a map whose name is the layer's name plus an `_err`, `_sigma` or `d` suffix
// ("T300_err", "T300_sigma", "T300d"; case-insensitive, `-`/space also separate, a file
// extension on either is ignored, and so is the " · grid Linear" tail gridding adds to a
// map's name). Only a UNIQUE match pairs, and an error map claimed
// by two layers pairs with neither; anything else stays unpicked so the user chooses.
// The pairing is only a default: a pick made by hand always wins.

import { stripGridSuffix } from "../mapgrid/gridNameSuffix";

// An extension has a letter in it, or is a 3-digit run number after a non-digit ("scan.001"): the ".5" of "T_1.5" and the ".5K" of "T_1.5K" are part of the name.
const stem = (name: string): string => stripGridSuffix(name.trim()).trim().replace(/(?!(?<=\d)\.\d)\.(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{1,5}$|(?<!\d)\.\d{3}$/, "").toLowerCase();
const SUFFIX = /^[_\- ]?(?:err|sigma|d)$/;

export function pairErrorMaps(
  layers: readonly { id: string; name: string }[],
  choices: readonly { id: string; name: string }[],
): Record<string, string> {
  const found = new Map<string, string[]>();
  for (const layer of layers) {
    const base = stem(layer.name);
    const hits = base === "" ? [] : choices.filter((c) => {
      const s = stem(c.name);
      return s.startsWith(base) && s !== base && SUFFIX.test(s.slice(base.length));
    });
    found.set(layer.id, hits.map((h) => h.id));
  }
  const claims = new Map<string, number>();
  for (const ids of found.values()) for (const id of ids) claims.set(id, (claims.get(id) ?? 0) + 1);
  const out: Record<string, string> = {};
  for (const [layerId, ids] of found) {
    const only = ids.length === 1 ? ids[0]! : undefined;
    if (only !== undefined && claims.get(only) === 1) out[layerId] = only;
  }
  return out;
}
