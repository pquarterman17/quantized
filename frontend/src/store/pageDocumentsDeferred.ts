// The half of `./pageDocuments` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./pageDocuments` re-exports it, so importers name that module.



let pageSequence = 0;

export const nextPageDocumentId = (): string => `page-${Date.now().toString(36)}-${++pageSequence}`;
