// A caption longer than the canvas is broken at its spaces into lines of at most `maxW` px (a word wider than that stays whole), instead of
// being squeezed by fillText's maxWidth (which distorts the glyphs). The context's font must be the one the text is drawn in.
export function wrapWords(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(" ")) {
    const trial = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(trial).width > maxW) {
      out.push(cur);
      cur = w;
    } else cur = trial;
  }
  out.push(cur);
  return out;
}
