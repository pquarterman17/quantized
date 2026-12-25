/** A file extension at the end of a name, for `name.replace(EXTENSION, "")`. Never a
 *  decimal point: "R²=0.99986" and "run_1.5K" keep their digits. No spaces, at most
 *  ten characters, so "0.5 mm film" or "no. 3 (overlay)" is not an extension either. */
export const EXTENSION = /(?!(?<=\d)\.\d)\.[^.\s/\\]{1,10}$/;
