/** The opacity of a legend's AUTOMATIC face (one the user or an import did not set): see-through, about 80 % clear, so a curve
 *  under it stays visible (owner decision 2026-12-14). The export's `calc.figure_legend_face.FACE_ALPHA` is the same number; the
 *  frame and the text stay fully opaque, and `.qzk-legend` in shell.css paints the screen's face at it too. */
export const LEGEND_FACE_ALPHA = 0.2;
