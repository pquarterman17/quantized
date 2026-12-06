// Starts loading the figure face (kept out of the eager bundle: `main.tsx` imports it lazily at start-up).
import { fonts } from "./figureFont";

let ready: Promise<unknown> | null = null;

/** Starts loading the four faces a figure draws with (regular, bold, italic, bold italic); resolves when they are in,
 *  or at once where the Font Loading API is absent or loading fails (a figure then draws in the fallbacks). */
export const whenFigureFontReady = (): Promise<unknown> =>
  (ready ??= Promise.all(["", "bold ", "italic ", "bold italic "].map((s) => fonts()?.load(`${s}12px Arimo`, "AaBb09−µΩ"))).catch(() => undefined));
