"""The curve-fit engine as it was before the scale work (BUG-047), kept verbatim.

A frozen REFERENCE, not a second implementation: ``test_calc_fit_scale_identity``
runs it beside ``quantized.calc`` in one process and asserts bit-identical results
on ordinary data. Frozen output numbers would not do: the last bits of ``exp`` and
of a sum differ between CPUs and platforms, so they would fail on some CI runner
without anything having changed.

Copied from commit cc86d871 (``fitting``, ``fit_simplex``, ``fit_covariance``,
``fit_stats``, ``global_curve_fit``); only the imports of modules outside this set
were made absolute. Do not edit it to make a test pass: a deliberate change of
ordinary results replaces the copy, with the reason in the commit message.
"""
