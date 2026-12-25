// The word a user reads for a shape kind: the stored kind, with "rect" written out.
export const shapeNoun = (kind: string): string => (kind === "rect" ? "rectangle" : kind);
/** `shapeNoun`, capitalised for a menu header or a toolbar name. */
export const shapeTitle = (kind: string): string => shapeNoun(kind).replace(/^./, (c) => c.toUpperCase());
