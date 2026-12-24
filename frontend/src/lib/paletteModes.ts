// What the palette searches, chosen by the first typed character. ">" is the
// default and optional. "@" and "?" start no command label, so neither changes
// what an ordinary command query finds.

export type PaletteMode = "command" | "entity" | "help";

export interface PaletteQuery {
  mode: PaletteMode;
  /** The text to search for, without the prefix. */
  text: string;
}

export function parsePaletteQuery(raw: string): PaletteQuery {
  const s = raw.replace(/^\s+/, "");
  if (s.startsWith("@")) return { mode: "entity", text: s.slice(1).trim() };
  if (s.startsWith("?")) return { mode: "help", text: s.slice(1).trim() };
  return { mode: "command", text: (s.startsWith(">") ? s.slice(1) : s).trim() };
}
