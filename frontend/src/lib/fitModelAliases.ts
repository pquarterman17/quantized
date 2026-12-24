// What people type for a fit model that its name, category and formula do not
// say. Each row: a registry-name pattern and the extra search words.

const ALIASES: readonly (readonly [RegExp, string])[] = [
  [/^Gauss|Gaussian|Composite/, "gauss gaussian normal bell"],
  [/Lorentz/, "lorentz lorentzian cauchy"],
  [/Voigt/, "voigt pseudo-voigt"],
  [/^Exp(Dec|Decay|onential Decay)|Bi-exponential|DoubleExp|SingleExp/, "exp decay exponential decay relaxation lifetime"],
  [/^Exp(Gro|onential Growth)/, "exp growth exponential growth"],
  [/Stretched/, "kww kohlrausch exp decay"],
  [/^(Linear|Line|LineMod)$/, "line straight slope"],
  [/Quadratic|Parabola/, "parabola second order polynomial"],
  [/^Poly|Cubic|Quadratic/, "polynomial"],
  [/Arrhenius/, "activation energy"],
  [/VFT/, "vogel fulcher tammann glass"],
  [/Langevin/, "superparamagnet superparamagnetism"],
  [/Brillouin/, "paramagnet"],
  [/Curie-Weiss/, "susceptibility paramagnet"],
  [/Bloch/, "magnetization magnon spin wave"],
  [/Debye|Einstein/, "heat capacity specific heat"],
  [/Hill|DoseResp|Logistic|Boltzmann/, "sigmoid s-curve dose response ec50"],
  [/MichaelisMenten/, "enzyme kinetics michaelis menten"],
  [/Power|Allometric|Freundlich/, "power law"],
  [/Langmuir/, "adsorption isotherm"],
  [/BET/, "adsorption isotherm surface area"],
  [/^Sine/, "sine wave oscillation periodic"],
  [/SineDamp/, "damped oscillation ringing"],
  [/DoniachSunjic/, "xps asymmetric"],
  [/BWF/, "fano breit wigner"],
  [/Hysteresis|Two-Component|Approach to Saturation/, "mh loop coercivity hysteresis"],
  [/^SANS/, "saxs sans form factor scattering"],
];

export function fitModelAliases(name: string): string {
  return ALIASES.filter(([re]) => re.test(name)).map(([, words]) => words).join(" ");
}
