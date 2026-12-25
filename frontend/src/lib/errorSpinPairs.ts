// Polarized reflectivity error columns: `dR++` is the error of `R++`, `dRmm`
// of `Rmm`, `dR_up` of `R_up`. The label classifier cannot see this (its
// normal form drops `+` and `-`, so every state reads "r"). Exact names only:
// a `dR<state>` column pairs with the ONE `R<state>` column of the sheet, and
// with nothing when there is more than one. With NO column of that state the
// name says nothing here (`dR_up` or "dR mm" beside a plain `R`), and the
// ordinary label rule applies. Spellings are the ones
// lib/declaredSpin.ts reads, plus uu/dd/ud/du and up/down. The Python twin is
// io/error_spin_pairs.py.

const ERROR_NAME = /^d[\s_]*(r[\s_]*(?:\+\+|--|\+-|-\+|pp|mm|pm|mp|po|mo|uu|dd|ud|du|(?:up|down){1,2}))$/;

const squash = (label: string): string => label.trim().toLowerCase().replace(/[\s_]+/g, "");

/** For every `dR<state>` column of `labels`: the index of its `R<state>`
 *  column, or -1 when several carry that name; a column with no `R<state>`
 *  of its own is not listed. */
export function spinErrorPairs(labels: readonly string[]): Map<number, number> {
  const names = labels.map(squash);
  const out = new Map<number, number>();
  labels.forEach((label, ch) => {
    const m = ERROR_NAME.exec(label.trim().toLowerCase());
    if (!m) return;
    const want = squash(m[1]);
    const hits = names.flatMap((n, i) => (n === want ? [i] : []));
    if (hits.length) out.set(ch, hits.length === 1 ? hits[0] : -1);
  });
  return out;
}
