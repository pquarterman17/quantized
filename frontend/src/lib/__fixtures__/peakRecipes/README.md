# Frozen PeakRecipe v1 fixture (PRIMARY_SOFTWARE_AUDIT_PLAN — migration fixtures)

`v1.json` is a schema-exact pre-P2.4-slice-3 `StoredPeakRecipe`: no `fit`
section at all (that section, and `PEAK_RECIPE_VERSION` bumping to 2, is
the mixed-shape model-fit addition — `upgradePeakRecipe` migrates a v1
record to v2 by attaching `DEFAULT_FIT` verbatim, "lossless, so no
warning" per `lib/peakwizard.ts`'s own version notes). This is what
`localStorage["qz.peakRecipes"]` held before that slice landed.

Never hand-edit this file. See `peakRecipesMigration.test.ts` for the
load-path assertions.

`v2.json` is the frozen v2 recipe (the mixed-shape `fit` section, no `subset`). v3 is a v2 recipe that carries a `subset`
range, written only then, so an older release refuses it instead of running it on the whole data.
