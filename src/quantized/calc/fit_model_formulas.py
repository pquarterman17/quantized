"""One-line formula of every registered curve-fit model, for the model picker.

Data, plus the catalog the picker lists. Written in a small plain-text notation:
``*`` ``/`` ``+`` ``-``,
``^`` for powers, ``exp ln log10 sqrt sin cos tanh coth atan abs`` and ``pi``,
with the model's own parameter names. ``tests/test_calc_fit_model_formulas.py``
evaluates every entry against its model (except ``DESCRIPTIVE``, the piecewise
and special-function ones), so a formula cannot drift from the code.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.fit_models import FIT_MODELS

__all__ = ["DESCRIPTIVE", "FORMULAS", "formula_for", "model_catalog"]


def _sum(term: str, n: int) -> str:
    return "y0 + " + " + ".join(term.format(i=i) for i in range(1, n + 1))


def _poly(prefix: str, order: int) -> str:
    terms = [f"{prefix}0", f"{prefix}1*x"]
    terms += [f"{prefix}{k}*x^{k}" for k in range(2, order + 1)]
    return " + ".join(terms)


_PSD_L = "2/pi*{w}/(4*(x-xc)^2 + {w}^2)"
_PSD_G = "sqrt(4*ln(2)/pi)/{w}*exp(-4*ln(2)*(x-xc)^2/{w}^2)"

FORMULAS: dict[str, str] = {
    # MATLAB-parity models
    "Linear": "m*x + b",
    "Quadratic": "a*x^2 + b*x + c",
    "Cubic": "a*x^3 + b*x^2 + c*x + d",
    "Poly 4": "a*x^4 + b*x^3 + c*x^2 + d*x + e",
    "Exponential Decay": "A*exp(-x/τ) + C",
    "Stretched Exponential": "A*exp(-(x/τ)^β) + C",
    "Bi-exponential Decay": "A₁*exp(-x/τ₁) + A₂*exp(-x/τ₂) + C",
    "Exponential Growth": "A*exp(x/τ) + C",
    "Saturation Growth": "A*(1 - exp(-x/τ)) + C",
    "Gaussian": "A*exp(-(x-μ)^2/(2*σ^2))",
    "Lorentzian": "A/(1 + ((x-x₀)/γ)^2)",
    "Pseudo-Voigt": "A*(η/(1+((x-x₀)/(w*sqrt(2*ln(2))))^2) + (1-η)*exp(-(x-x₀)^2/(2*w^2)))",
    "Power Law": "A*abs(x)^n + C",
    "Allometric": "A*abs(x)^n",
    "Logistic": "A/(1 + exp(-k*(x-x₀))) + C",
    "Tanh": "A*tanh(k*(x-x₀)) + C",
    "Curie-Weiss": "C/(x - θ)",
    "Bloch T^3/2": "M₀*(1 - B*x^1.5)",
    "Arrhenius": "A*exp(-(Eₐ/kB)/x)",
    "VFT": "τ₀*exp(Ea_eV/(8.617e-5*(x - T₀)))",
    "Langmuir": "A*x/(K + x)",
    "Logarithmic": "a*ln(abs(x)) + b",
    "Square Root": "a*sqrt(abs(x)) + b",
    # Magnetic, thermal, hysteresis
    "Langevin": "A*(coth(x/B) - B/x)",
    "Brillouin": "Ms*B_J(g*μB*J*x/(kB*T))",
    "Stoner-Wohlfarth": "Ms*tanh((x - sign(x)*Hc)/Hk)",
    "Debye": "gamma*x + 1000*n*9R*(x/thetaD)^3 * ∫₀^(thetaD/x) t^4 e^t/(e^t-1)^2 dt",
    "Einstein": "gamma*x + 1000*n*3*8.314*(thetaE/x)^2*exp(-thetaE/x)/(1-exp(-thetaE/x))^2",
    "Debye+Einstein": "gamma*x + 1000*(n_D*C_Debye(thetaD) + n_E*C_Einstein(thetaE))",
    "Tanh Hysteresis": "Ms*tanh((x - Hc)/Hw)",
    "Two-Component (F+P)": "Ms*tanh((x - Hc)/Hw) + χ*x",
    "Linear Background": "χ*x + offset",
    "Approach to Saturation": "Ms*(1 - a/abs(x) - b/x^2) + χ*x",
    "Langevin + Background": "Ms*(coth((μ/kT)*x) - 1/((μ/kT)*x)) + χ*x",
    # SANS
    "SANS sphere": "I(Q) = scale * sphere form factor(radius) + background",
    "SANS spherical shell": "I(Q) = scale * core-shell form factor + background",
    "SANS cylinder": "I(Q) = scale * orientation-averaged cylinder form factor + background",
    # Origin peak functions
    "Gauss": "y0 + A/(w*sqrt(pi/2))*exp(-2*((x-xc)/w)^2)",
    "GaussAmp": "y0 + A*exp(-(x-xc)^2/(2*w^2))",
    "Lorentz": "y0 + 2*A/pi*w/(4*(x-xc)^2 + w^2)",
    "Voigt": "y0 + A*Voigt(x-xc; wG, wL)",
    "PsdVoigt1": f"y0 + A*(mu*{_PSD_L.format(w='w')} + (1-mu)*{_PSD_G.format(w='w')})",
    "PsdVoigt2": f"y0 + A*(mu*{_PSD_L.format(w='wL')} + (1-mu)*{_PSD_G.format(w='wG')})",
    "LogNormal": "y0 + A/(sqrt(2*pi)*w*x)*exp(-ln(x/xc)^2/(2*w^2))",
    "Asym2Sig": "y0 + A/(1+exp(-(x-xc+w1/2)/w2))*(1 - 1/(1+exp(-(x-xc-w1/2)/w3)))",
    "Gaussian (Origin)": "y0 + A/(w*sqrt(pi/(4*ln(2))))*exp(-4*ln(2)*(x-xc)^2/w^2)",
    "Composite": "y0 + A/(w*sqrt(pi/2))*exp(-2*((x-xc)/w)^2)",
    "AsymmetricGaussian": "y0 + A*exp(-(x-xc)^2/(2*w^2)),  w = w1 below xc, w2 above",
    "Bigaussian": "y0 + H*exp(-(x-xc)^2/(2*w^2)),  w = w1 below xc, w2 above",
    "DoniachSunjic": "y0 + H*cos(pi*a/2 + (1-a)*atan((x-xc)/w))/(w^2 + (x-xc)^2)^((1-a)/2)",
    "BWF": "y0 + H*(1 + (x-xc)/(q*w))^2/(1 + ((x-xc)/w)^2)",
    "Gaussian_LorenCross": "y0 + A/(1 + s*((x-xc)/w)^2*exp(0.5*(1-s)*((x-xc)/w)^2))",
    "GaussMod": "y0 + A/t0*exp(w^2/(2*t0^2) - (x-xc)/t0)*erfc(-((x-xc)/w - w/t0)/sqrt(2))/2",
    "Giddings": "y0 + A/w*sqrt(xc/x)*I1(2*sqrt(xc*x)/w)*exp(-(x+xc)/w)",
    "Logistpk": "y0 + 4*A*exp(-(x-xc)/w)/(1 + exp(-(x-xc)/w))^2",
    "InvsPoly": "y0 + A/(1 + A1*(2*(x-xc)/w)^2 + A2*(2*(x-xc)/w)^4 + A3*(2*(x-xc)/w)^6)",
    "Beta": ("y0 + A*(1 + u*(w2+w3-2)/(w2-1))^(w2-1)*(1 - u*(w2+w3-2)/(w3-1))^(w3-1)"
             ",  u = (x-xc)/w1"),
    "Extreme": "y0 + A*exp(-exp(-(x-xc)/w) - (x-xc)/w + 1)",
    "Weibull3": "y0 + A*c^((1-w2)/w2)*s^(w2-1)*exp(c - s^w2),  s = (x-xc)/w1 + c^(1/w2)",
    # u^4 - 6*u^3 is what the model computes (GCAS has the Hermite u^2 term).
    "ECS": ("y0 + A/(w*sqrt(2*pi))*exp(-u^2/2)*(1 + a3/6*u*(u^2-3) + a4/24*(u^4-6*u^3+3)"
            " + 10*a3^2/720*(u^6-15*u^4+45*u^2-15)),  u = (x-xc)/w"),
    "GCAS": ("y0 + A/(w*sqrt(2*pi))*exp(-u^2/2)*(1 + a3/6*(u^3-3*u) + a4/24*(u^4-6*u^2+3))"
             ",  u = (x-xc)/w"),
    "PearsonVII": "y0 + A*height(w, m)*(1 + 4*(2^(1/m)-1)*(x-xc)^2/w^2)^(-m)",
    "SchulzFlory": "Schulz-Flory peak on a log10(M) axis (y0, xc, w, A)",
    # Exponential
    "ExpDec1": _sum("A{i}*exp(-x/t{i})", 1),
    "ExpDec2": _sum("A{i}*exp(-x/t{i})", 2),
    "ExpDec3": _sum("A{i}*exp(-x/t{i})", 3),
    "ExpDecay1": _sum("A{i}*exp(-(x-x0)/t{i})", 1),
    "ExpDecay2": _sum("A{i}*exp(-(x-x0)/t{i})", 2),
    "ExpDecay3": _sum("A{i}*exp(-(x-x0)/t{i})", 3),
    "ExpGro1": _sum("A{i}*exp(x/t{i})", 1),
    "ExpGro2": _sum("A{i}*exp(x/t{i})", 2),
    "ExpGro3": _sum("A{i}*exp(x/t{i})", 3),
    "ExpGrow1": _sum("A{i}*exp((x-x0)/t{i})", 1),
    "ExpGrow2": _sum("A{i}*exp((x-x0)/t{i})", 2),
    "ExpGrow": _sum("A{i}*exp((x-x0)/t{i})", 2),
    "Exp1P1": "exp(x - A)",
    "Exp1p2": "exp(-A*x)",
    "Exp1p2Md": "B^x",
    "Exp1p3": "A*exp(-A*x)",
    "Exp1P3Md": "-ln(B)*B^x",
    "Exp1P4": "1 - exp(-A*x)",
    "Exp1P4Md": "1 - B^x",
    "Exp2P": "a*b^x",
    "Exp2PMod1": "a*exp(b*x)",
    "Exp2PMod2": "exp(a + b*x)",
    "Exp3P1": "a*exp(b/(x + c))",
    "Exp3P1Md": "exp(a + b/(x + c))",
    "Exp3P2": "exp(a + b*x + c*x^2)",
    "BoxLucas1": "a*(1 - exp(-b*x))",
    "BoxLucas1Mod": "a*(1 - b^x)",
    "BoxLucas2": "a1/(a1 - a2)*(exp(-a2*x) - exp(-a1*x))",
    "Chapman": "a*(1 - exp(-b*x))^c",
    "Reich": "a1*exp(-b1*x) + a2*exp(-b2*x)",
    "Shah": "a + b*x + c*r^x",
    "Stirling": "a + b*(exp(k*x) - 1)/k",
    "YldFert": "a + b*r^x",
    "YldFert1": "a + b*exp(-k*x)",
    "Exponential": "y0 + A*exp(R0*x)",
    "ExpLinear": "p1*exp(-x/p2) + p3 + p4*x",
    "SingleExp": "ymax*exp(-k*x)",
    "SingleExpOffset": "y0 + ymax*exp(-k*x)",
    "DoubleExp": "ymax1*exp(-k1*x) + ymax2*exp(-k2*x)",
    "DoubleExpOffset": "y0 + ymax1*exp(-k1*x) + ymax2*exp(-k2*x)",
    "FirstOrder": "lmt*(1 - exp(-k*x))",
    "FirstOrderOffset": "lmt*(1 - exp(-k*x)) + offset",
    "ExponentialCDF": "y0 + A*(1 - exp(-x/mu))  for x >= 0, else y0",
    "Lanczos3": "b1*exp(-b2*x) + b3*exp(-b4*x) + b5*exp(-b6*x)",
    "ExpAssoc": "y0 + A1*(1 - exp(-x/t1)) + A2*(1 - exp(-x/t2))",
    "ExpAssoc1": "Yb + A*(1 - exp(-(x - TD)/Tau))",
    "ExpAssoc2": "Yb + A1*(1 - exp(-(x-TD1)/Tau1)) + A2*(1 - exp(-(x-TD2)/Tau2)) from TD2",
    "ExpAssocDelay1": "Yb + A*(1 - exp(-(x - TD)/Tau))  from x = TD, else Yb",
    "ExpAssocDelay2": "Yb, then two exponential rises A1, A2 starting at TD1, TD2",
    "ExpGrowDec": "exponential rise (Ag, tg) up to xc, then decay (Ad, td) to y0",
    "ExpGrow3Dec2": "three exponential rises up to xc, then two decays to y0",
    "Pulse": "y0 + A*(1 - exp(-(x-x0)/t1))^P*exp(-(x-x0)/t2)  from x0, else y0",
    "Pulse1": "A*(1 - exp(-(x-x0)/t1))^P*exp(-(x-x0)/t2)  from x0, else 0",
    # Growth / sigmoidal
    "Boltzmann": "A2 + (A1 - A2)/(1 + exp((x-x0)/dx))",
    "DoseResp": "A1 + (A2 - A1)/(1 + 10^((LOGx0 - x)*p))",
    "Hill": "Vmax*x^n/(k^n + x^n)",
    "Hill1": "START + (END - START)*x^n/(k^n + x^n)",
    "MichaelisMenten": "Vmax*x/(Km + x)",
    "Logistic (Origin)": "A2 + (A1 - A2)/(1 + (x/x0)^p)",
    "Logistic5": "Amin + (Amax - Amin)/(1 + (x/x0)^(-h))^s",
    "SLogistic1": "a/(1 + exp(-k*(x-xc)))",
    "SGompertz": "a*exp(-exp(-k*(x-xc)))",
    "SWeibull1": "A*(1 - exp(-(k*(x-xc))^d))",
    "ExpGrowth": "exp(k*(x - x0))",
    "TimePow": "a*x^b",
    "MnMolecular": "A*(1 - exp(-k*(x-xc)))",
    "MnMolecular1": "A1 - A2*exp(-k*x)",
    "Asymptotic1": "a - b*c^x",
    "Asymptotic2": "a - b*exp(-k*x)",
    "Asymptotic3": "a*(1 - exp(-k*(x-xc)))",
    "Asymptotic4": "a + (I - a)*b^x",
    "Asymptotic5": "a + (I - a)*exp(-k*x)",
    "Asymptotic6": "a - exp(-(b + k*x))",
    "Asymptotic7": "I + b*(1 - exp(-k*x))",
    "SLogistic2": "a/(1 + (a - y0)/y0*exp(-4*Wmax*x/a))",
    "SLogistic3": "a/(1 + b*exp(-k*x))",
    "SLogistic4": "b + (a - b)/(1 + exp(-k*(x-xc)))",
    "SWeibull2": "a - (a - b)*exp(-(k*x)^d)",
    "SRichards1": "(a^(1-d) - exp(-k*(x-xc)))^(1/(1-d)),  + for d > 1",
    "SRichards2": "a*(1 + (d-1)*exp(-k*(x-xc)))^(1/(1-d))",
    "Richards": "a*(1 + exp(-(l + k*x)/d))^d",
    "MWChang": "Vmax*(k1*x/(1+k1*x) + l1*k2*x/(1+k2*x))/(l1 + 1),  l1 = (L*(1+k1*x)/(1+k2*x))^q",
    "DoubleBoltzmann": "y0 + A*(frac/(1+exp((x-x01)/k1)) + (1-frac)/(1+exp((x-x02)/k2)))",
    "Biphasic": "Amin + (Amax1-Amin)/(1+10^((x-x0_1)*h1)) + (Amax2-Amin)/(1+10^((x0_2-x)*h2))",
    "BiDoseResp": "A1 + (A2-A1)*p/(1+10^((LOGx01-x)*h1)) + (A2-A1)*(1-p)/(1+10^((LOGx02-x)*h2))",
    # Polynomial
    "Poly5": _poly("A", 5),
    "Poly 6": _poly("A", 6),
    "Poly 7": _poly("A", 7),
    "Poly 8": _poly("A", 8),
    "Poly": _poly("a", 9),
    "Proportional": "A*x",
    "Constant": "y0",
    "Line": "A + B*x",
    "LineMod": "a*(x - b)",
    "Parabola": "A + B*x + C*x^2",
    "Cubic (Origin)": "A + B*x + C*x^2 + D*x^3",
    "Poly4": _poly("A", 4),
    "PolyCtr5": "y0 + p1*(x-x0) + p2*(x-x0)^2 + p3*(x-x0)^3 + p4*(x-x0)^4 + p5*(x-x0)^5",
    # Power
    "Allometric1": "a*x^b",
    "Allometric2": "a + b*x^c",
    "Power": "x^A",
    "Freundlich": "a*x^b",
    "FreundlichMod1": "a*x^(1/b)",
    "Freundlich3P": "a + b*x^c",
    "Freundlich3PMod": "a + b*x^(1/k)",
    "FreundlichEXT": "a*x^(b*x^(-c))",
    "Belehradek": "a*(x - b)^c",
    "Pow2P1": "a*(1 - x^(-b))",
    "Pow2P2": "a*(1 + x)^b",
    "Pow2P3": "1 - 1/(1 + a*x)^b",
    "Pareto": "1 - 1/x^A",
    "Pareto2": "1 - (b/x)^a",
    "Power0": "y0 + A*abs(x - xc)^P",
    "Power1": "A*abs(x - xc)^P",
    "Power2": "A*abs(x - xc)^pl below xc, A*abs(x - xc)^pu above",
    "LangmuirEXT1": "a*b*x^(1-c)/(1 + b*x^(1-c))",
    "LangmuirEXT2": "1/(a + b*x^(c-1))",
    "Gunary": "x/(a + b*x + c*sqrt(x))",
    "BlNeldSmp": "(a + b*x)^(-1/c)",
    "BlNeld": "(a + b*x^f)^(-1/c)",
    "FarazdaghiHarris": "1/(a + b*x^c)",
    # Hyperbola, logarithm, rational
    "Hyperbl": "P1*x/(P2 + x)",
    "RectHyperbola": "a*b*x/(1 + b*x)",
    "Dhyperbl": "P1*x/(P2 + x) + P3*x/(P4 + x) + P5*x",
    "HyperbolaGen": "a - b/(1 + c*x)^(1/d)",
    "HyperbolaMod": "x/(T1*x + T2)",
    "BentHyperblSmp": "a*(1 + b*(x+c) - (1 + (b*(x+c))^d)^(1/d))",
    "Logarithm": "ln(x - A)",
    "Log2P1": "b*ln(x - a)",
    "Log2P2": "ln(a + b*x)",
    "Log3P1": "a - b*ln(x + c)",
    "Bradley": "a*ln(-b*ln(x))",
    "Reciprocal0": "1/(1 + A*x)",
    "Reciprocal1": "1/(x + A)",
    "Reciprocal": "1/(a + b*x)",
    "ReciprocalMod": "a/(1 + b*x)",
    "Rational0": "(b + c*x)/(1 + a*x)",
    "Rational1": "(1 + c*x)/(a + b*x)",
    "Rational2": "(b + c*x)/(a + x)",
    "Rational3": "(b + x)/(a + c*x)",
    "Rational4": "c + b/(x + a)",
    "Rational5": "(a + b*x)/(1 + c*x + d*x^2)",
    "Holliday": "1/(a + b*x + c*x^2)",
    "Holliday1": "a/(1 + b*x + c*x^2)",
    "Nelder": "(x + a)/(b0 + b1*(x+a) + b2*(x+a)^2)",
    "BET": "a*b*x/(1 + (b-2)*x - (b-1)*x^2)",
    "BETMod": "x/(a + b*x - (a+b)*x^2)",
    # Waveform
    "Sine": "y0 + A*sin(pi*(x - xc)/w)",
    "SineDamp": "y0 + A*exp(-x/t0)*sin(pi*(x - xc)/w)",
    "SineSqr": "y0 + A*sin(pi*(x - xc)/w)^2",
    "SawtoothWave": "y0 + A*((x - x0) mod T)/T",
}

# Entries written as a description (piecewise, special functions): the test does
# not evaluate these.
DESCRIPTIVE: frozenset[str] = frozenset({
    "Brillouin", "Stoner-Wohlfarth", "Debye", "Debye+Einstein", "SANS sphere",
    "SANS spherical shell", "SANS cylinder", "Voigt", "AsymmetricGaussian", "Bigaussian",
    "GaussMod", "Giddings", "Beta", "Weibull3", "GCAS", "PearsonVII", "SchulzFlory",
    "ExponentialCDF", "ExpAssoc2", "ExpAssocDelay1", "ExpAssocDelay2", "ExpGrowDec",
    "ExpGrow3Dec2", "Pulse", "Pulse1", "Power2", "SRichards1", "MWChang", "SawtoothWave",
})


def formula_for(name: str) -> str:
    """The model's formula, or "" (a plugin model has none)."""
    return FORMULAS.get(name, "")


def model_catalog() -> list[dict[str, Any]]:
    """Every registered model with its formula, parameter names and defaults."""
    return [
        {
            "name": name,
            "category": spec["category"],
            "formula": formula_for(name),
            "paramNames": spec["paramNames"],
            "nParams": spec["nParams"],
            "p0": spec["p0"],
            "lb": spec["lb"],
            "ub": spec["ub"],
            "hold": [i in spec.get("hold", ()) for i in range(spec["nParams"])],
            "note": spec.get("note", ""),
        }
        for name, spec in FIT_MODELS.items()
    ]
