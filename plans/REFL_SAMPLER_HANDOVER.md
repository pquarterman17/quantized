# Reflectometry posterior sampler: handover

Where the sampler work of branch `claude/refl-nuts` stands, for the session that finishes it.
Method, tables and diagnostics: `docs/refl_posterior.md`.

**Status:** Active
**Parent:** MAIN_PLAN.md
**Created:** 2026-12-23
**Updated:** 2026-12-23

## Context

### Resolved decisions

- 2026-12-23: the sampler work continues in a cloud session; the owner's PC is kept for work
  that needs it.
- 2026-12-23: a milder "rough" state sits between good and unreliable, for DREAM and the
  gradient sampler alike.

### Owner gates

- Which sampler the fit window offers first (DREAM is the default until the owner has seen the
  comparison).

### Goal and rules of the brief

The deliverable is error bars and intervals a user can trust, sooner; not a sampler for its own
sake. The trigger: DREAM on a joint fit of 24 curves ran 126 s without converging.

- Same model, likelihood and uniform prior inside the limits as DREAM; same result shape, job
  route (a `method` field), `expect_chi2`, abort, deadline, seed. **DREAM stays the default until
  the owner has seen the comparison.**
- Own code on numpy/scipy. numpyro, blackjax and pymc are out (size).
- Honest diagnostics; never report one of several solutions as the whole answer.
- If a simpler method wins, say so and use it first. The measured result decides, not the name.
- 500 lines per module; small commits by pathspec; no push from a lane; no AI attribution.

### What is built

| module | what |
|---|---|
| `calc/refl_posterior_is.py` | `method: "importance"`: adaptive importance sampling about the fit; falls back to NUTS (15 free values or fewer) or DREAM, and says why |
| `calc/refl_psis.py` | Pareto smoothing, k, the "nearly equal weights" exception, resampling |
| `calc/refl_nuts.py`, `calc/refl_posterior_nuts.py` | `method: "nuts"`; chains run in turn (threads were slower) |
| `calc/refl_mcmc_diag.py` | split R-hat, bulk, tail and mean effective sample size |
| `calc/refl_posterior_verdict.py` | the state good / rough / unreliable, and the error of the 95 % ends |
| `calc/refl_posterior_report.py` | the reporting all three share |
| `calc/refl_dream.py` | adds the verdict; old fields unchanged, `converged` can only be stricter |
| `routes/reflectivity*.py` | `method`, `chains`, `warmup`; OpenAPI and types regenerated |
| `tools/refl_posterior_bench.py` | benchmark on six synthetic cases |
| `tools/refl_posterior_coverage.py` | coverage by simulation, resumes from its output file |

### Result in brief

DREAM converged only on the one-film case among eight. **Importance sampling** takes 1 to 35 s on
small models and 165 to 300 s on two of the three large joint fits, and refuses what it cannot
describe. **NUTS is not clearly better than DREAM**: good on small well fitted models (15 s,
155 s), under 20 draws per chain in 900 s on 26 values or more. Table: `docs/refl_posterior.md`.

### Proven, and not

Proven: NUTS on analytic targets (correlated Gaussian, bounded, funnel, banana); importance
sampling against DREAM where DREAM converged (ends within 0.1 standard deviation); coverage at
68 / 95 % on two small models (200 sets each for importance, 200 and 65 for NUTS), including
truths near a limit; DREAM's "rough" limit against a large reference.

Not proven:
- Coverage on large or joint models, and on misfits.
- Agreement with a **converged** DREAM run on any joint fit (none converged; 0.47 standard
  deviations against an unconverged one on 4 fields).
- A mode that neither the fit nor the multistart found is missed by importance sampling and NUTS.
- The fallback of a large model to DREAM inside the 300 s limit: the time split is tested with a
  stub, not end to end. DREAM in the remaining 150 s on 33 values will not converge.
- NUTS on a magnetic film beyond 65 sets.

## Tier 1 — High Impact

1. **Window text and result reading** — show the state and the new methods
   - [ ] New fields: `convergence.state` (`good` / `rough` / `unreliable`), `advice` (one
     sentence, `rough` only), `unreliable`, `rough` (value names), `rhat_split_max`,
     `ess_bulk_min`, `ess_tail_min`, `end_error95_max` (share of the interval width); per value
     `rhat_split`, `ess_bulk`, `ess_tail`, `end_error95`; result `method` (`importance` / `nuts`
     / `dream`, absent on a plain DREAM run) and `fallback`; importance only `pareto_k`, `ess`,
     `solutions_at_start`, with `rhat` and `rhat_max` null
   - [ ] Trap: `posteriorCaveat` in `reflPosterior.ts` reads a null `rhat_max` as "too few
     draws, not trustworthy", so an importance result would be shown as untrustworthy; a deadline
     run of importance sampling with state `good` must not be called provisional
   - Accept: vitest on saved `good`, `rough`, `unreliable` and fallback results of each method;
     an old saved posterior without `state` reads as before.

## Tier 2 — Medium Impact

2. **Finish coverage** — NUTS on the magnetic film stopped at 65 of 200
   - Accept: 200 sets, pooled 68 % within 62 to 74 and 95 % within 92 to 98. Worth adding: one
     joint model (two fields) for importance sampling.

3. **Large-model fallback end to end** — importance refuses, DREAM runs in the other half of the
   time limit
   - Accept: on `sf_dom` through the route, a result with `fallback` set comes back (marked
     unreliable if it is), never a time-limit error.

## Tier 3 — Nice-to-Have

4. **One process per NUTS chain** — measured, not built (2.97x on 11 values, still slower than
   importance sampling, no help for large fits)
   - Accept, if built: 2.5x or more with start-up included; abort and deadline honoured; no
     process left after a stop; one process in the frozen desktop build (its entry point has no
     `freeze_support`); one BLAS thread per worker.

## Completed

- ~~**Per-channel map in the likelihood**~~ (2026-12-23) — measured, nothing to do: DREAM needs
  values only, each channel once; 0.00 % of channel curves were reusable on 11, 26, 33 and 38
  values. No code.
- ~~**The "rough" state**~~ (2026-12-23) — built and calibrated (DREAM 1.05 / 300 ESS, NUTS
  1.01 / 400, importance k 0.5 / 400); `tests/test_refl_posterior_verdict.py`.

## Appendix: running it

### Commands (one core of a desktop PC)

```bash
uv run ruff check src tools tests && uv run mypy src          # under 1 min
uv run pytest tests/ -n 4 -k "refl or reflectiv or repo_integrity or heavy_import or openapi or bounded or peak_model"
uv run python tools/refl_posterior_bench.py importance        # about 15 min (all six)
uv run python tools/refl_posterior_bench.py nuts xrr pnr      # about 3 min
uv run python tools/refl_posterior_bench.py dream             # up to 30 min
uv run python tools/refl_posterior_coverage.py is_film.jsonl film 200 importance   # 25 min
uv run python tools/refl_posterior_coverage.py is_pnr.jsonl pnr 200 importance     # 45 min
uv run python tools/refl_posterior_coverage.py nuts_pnr.jsonl pnr 200 nuts        # 2.5 h
```

Set `OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1` for the long ones. The bench's `nuts` uses 500
warmup draws; the table in the docs used 300, so its times are a little lower. The bench's
`superlattice` case stops in a poor minimum (a misfit), which is useful: NUTS must hand it to
DREAM.

### Needs the private corpus (that PC only)

The two "real file" rows of the tables (real measured XRR files), and any test that skips without
the sibling `test-data` corpus. Everything else is synthetic and runs anywhere.
