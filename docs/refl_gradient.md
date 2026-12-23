# Exact gradients of a reflectivity fit

A reflectivity fit gives the least-squares solver the exact Jacobian of its residuals
(`calc/refl_grad*.py`) instead of one finite-difference evaluation per free parameter. The
result's `gradient` record says what was used: `exact`, `mixed` (some columns differenced, named)
or `finite_difference` (`fit_reflectivity(..., gradient=False)`, or `"auto"` choosing it with
its `reason`: a spin-matrix model with few free parameters costs less to difference,
`GradientObjective.prefer_differences`; `gradient=True` always takes the exact one). `calc.refl_grad.
GradientObjective` returns chi-squared and its gradient in the bound-normalised free vector for a
sampler or optimiser (`value_and_gradient(x)`).

## How the derivatives are computed

1. **Kernels.** One forward and one backward sweep over the layers give the derivative of the
   reflectivity with respect to every number the kernel reads, at the cost of a few plain
   evaluations whatever the number of layers (reverse accumulation, Griewank and Walther,
   *Evaluating Derivatives*, 2nd ed., SIAM 2008, ch. 3; for the recursion itself Parratt,
   *Phys. Rev.* 95, 359 (1954)).
   - Scalar engine (`refl_grad_scalar.py`): the step `r -> (f + r p)/(1 + f r p)` has partials
     `(1 - u^2)/D^2` in `f` and `(1 - f^2)/D^2` in `u = r p`, `D = 1 + f u`; the adjoints flow
     into the wave numbers `k_j`, the thicknesses and the roughnesses, and from `k_j =
     sqrt(Q^2/4 - 4 pi SLD_j)` into the SLDs (`-2 pi / k`). A repeat block is the matrix power
     of `calc/refl_period.py`; its adjoint is the matrix-product rule (`dA = dC B^T`,
     `dB = A^T dC`) in the same `log2(count)` products. The per-product rescaling is a
     constant: the reflectivity is a degree-0 homogeneous function of the matrix.
   - Spin matrix (`refl_grad_spin.py`): the step `rho -> E (A^-1 B) E`, `A = P - rho M`,
     `B = rho P - M` has the adjoints `G = A^-T Xbar`, `Bbar = G`, `Abar = -G X^T`,
     `rho_bar = Bbar P^T - Abar M^T`, ... (Giles, *An extended collection of matrix derivative
     results for forward and reverse mode algorithmic differentiation*, 2008). The four cross
     sections are four seeds of one backward sweep; only the cross sections the channels read
     are seeded.
2. **Chain rule** (`refl_grad_inputs.py`). `J = dR/d(inputs) x d(inputs)/dx`. The inputs of a
   curve are scale, background, mixture share, angle offset, sample broadening and the numbers the
   kernels read, as the model's own builders write them (`ReflStack.compact`, `build_magnetic`,
   the second stack, dead layers, repeat blocks with top roughness and drift, graded layers,
   ties, expressions, data-set cells). The second factor never evaluates a reflectivity: it is a
   central difference of those cheap builders at `x +- 1e-4` (three-point one-sided on a bound).
   One path covers every feature.
3. **Resolution** (`refl_grad_model.py`). The average is linear in the curve, so the derivative
   curves are averaged on the same grid and partition as the value (the derivative is contracted
   with the chain factor at each node first, so the number of averaged rows is the number of
   free parameters).
4. **Weighting.** `dr`: columns divided by `dR`. `log`: divided by `model * ln 10`.

## Joint fits: only what a channel depends on

A data set's own values (scale, magnetic SLDs, angles, its cells of a second stack) change only
its own channels. `refl_grad_deps.py` finds once per fit which free values each channel group
(data set, spin class, the names of its scale, background and instrument values) depends on,
by moving each value in turn from two points and comparing everything the builders give the
kernels (`gather`: rows, magnetic SLDs, angles, scale, background, share, offset, broadening),
so expressions across data sets, ties, graded layers, repeats and drift are covered as the
builders cover them; never from names. A model of one group is not probed. Everything after
that is per group: the builders are read only for those values (one step where a builder is
affine in the value, found by a second difference at the first Jacobian), the chain factor is
contracted, and the resolution average carries only those columns (or, when a group has more
columns than kernel inputs, the kernel inputs, contracted after the average). The finite
differences (`refl_grad_diff.py`) use the same map: a value re-evaluates only the channels it
reaches, with the solver's own step. The spin-section sweeps of distinct data sets, and the
scalar channels, run in the thread pool the spin matrix engine already shares. Checked against
the full computation for every feature (`tests/test_refl_grad_sparse.py`): the columns the map
leaves out are exactly 0 in the full Jacobian, and the sparse Jacobian is the full one.

## What is exact, and what is not

- Kernels: relative error below 1e-6 against 4th-order central differences, 520 random scalar
  stacks (1 to 20 layers, blocks) and 150 spin stacks, away from critical edges
  (`tests/test_refl_grad_kernels.py`). With no resolution the whole chain matches differences
  of the model to 1e-5 (`tests/test_refl_grad_chain.py`).
- The grid of the resolution average is anchored on the critical edges, which move with the
  fitted values (`calc/refl_quad_anchor.py`). The derivative here is that of the exact average
  with the grid held fixed. Where a value moves an edge (the substrate SLD) and a point's
  window holds the edge, the integrand has a `1/sqrt` singularity that the grid, built for the
  sqrt kink of the curve itself, integrates to about 0.5 % of that point's slope (2e-3 of the
  column's largest slope in the substrate-SLD test); a finite difference that moves the grid
  does better there. Everywhere else the two agree to about 1e-5 or better.
- Roughness exactly 0 (or below 1e-3 Angstrom): the exact slope is 0 (the factor is even in
  sigma), so a fit could never leave it. Such a column is a forward difference with a
  0.5 Angstrom step, named in the report.
- Differenced (named in `gradient.differenced`, per column): a parameter that changes the
  structure of the stack around it, the sample broadening (it changes every Gaussian's width),
  an angle offset together with `smearing = "data_points"`.
- A point where the exact path raises or returns a non-finite number falls back to forward
  differences of the residuals there (`warnings` says so; `gradient.method` is `mixed`).
- Critical edge (`kz = 0`): the slope is infinite in the limit; it is set to 0 at that exact
  point. The grid places no node on an edge.
- Thickness 0: right-hand derivative. Absorption: the engine sign of the imaginary SLD is
  negative; at exactly 0 absorption below the critical edge the function is not analytic in it
  (the branch of the square root), the slope is the one for the engine's branch.

## Evaluation counts

`n_evaluations` is the work in whole-model evaluations, the same unit for every way of fitting:
the solver's residual evaluations, plus the channel evaluations of differences in units of a
whole model (a sparse difference of one data set's value counts its channels only), plus each
exact Jacobian at its estimated cost (`GradientObjective.costs`: about 3 for the scalar engine,
about 1.2 per cross section and stack for the spin matrix engine). `n_jacobians` is the solver's
steps (Jacobians asked for), for every way. `max_nfev` bounds the residual evaluations as
before. Which way a fit takes (`gradient="auto"`) is decided from `costs()`, from the shape of
the model alone.
