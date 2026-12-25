// Whether a fit request / saved recipe must carry its Hold flags. A model may hold
// parameters by default (`FitModel.hold`), and the server applies those holds to a
// request that gives no flags: an all-unticked table has to say so explicitly.

export const holdsChosen = (fixed: readonly boolean[], modelHold: readonly boolean[] | undefined): boolean =>
  fixed.some(Boolean) || !!modelHold?.some(Boolean);
