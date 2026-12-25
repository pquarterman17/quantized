import { relative, sep } from "node:path";

/** `file` relative to `root`, with forward slashes on every system: a skip list or a message written as "lib/api.ts"
 *  matches on Windows too. */
export const posixRel = (root: string, file: string): string => relative(root, file).split(sep).join("/");
