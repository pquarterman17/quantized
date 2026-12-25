# DiraCulator: materials calculators

A calculator suite for materials science, built in. Every formula ports from the MATLAB original or a cited reference, with tests. The same math is available headlessly (see [[Scripting & API|Scripting-and-API]]).

## Tabs

Pick a calculator from the selector at the top; tabs are grouped by area.

| Group | Tabs |
|---|---|
| Session | **Home** (a grouped index of everything), **History**, **Favorites** (remember your calculations) |
| Conversion | **Units** (dimensional conversions, energy to wavelength, H to B), **Constants** (CODATA) |
| Structure | **X-ray / Neutron** (Bragg d-spacing, Q and 2θ), **Crystal** (d-spacings for all 7 systems, cell volume, theoretical density), **SLD** (neutron and X-ray scattering length density from a chemical formula), **Elements** (periodic table reference), **Substrates** (lattice-mismatch database) |
| Transport | **Electrical**, **Thermal**, **Diffusion** |
| Optics & Vacuum | **Optics**, **Vacuum** |
| Devices | **Semiconductor**, **Superconductor**, **Thin Film** (deposition, Kiessig, Stoney...), **Film stack** |
| Magnetism | **Magnetic** |
| Electrochemistry | **Electrochemistry** |

Cross-links move results between tabs (crystal d to X-ray 2θ, formula to SLD to reflectivity model), and History and Favorites keep what you calculated.

## In the app

**Analyze ▸ Utilities ▸ Calculators…** (or Ctrl+K and type "dira"; the command palette matches "diraculator").

## Standalone

```bash
diraculator             # browser, calculator-only view
diraculator --desktop   # small native window (needs the [desktop] extra)
qz --calc               # same thing, explicit flag
```

It serves its own instance and automatically picks a free port if the full app is already running. The Windows installer also adds a **DiraCulator** Start Menu entry.

## Scripting

The calculator registry is callable over HTTP. It currently lists **107 operations across 18 domains**, named `<domain>.<operation>`; the names are stable.

| Domain | Operations include |
|---|---|
| `units`, `constants` | unit conversion, constants list |
| `xray` | Bragg d-spacing, 2θ, Q conversions, X-ray and neutron calculators |
| `crystal`, `epitaxy`, `composition`, `sld` | plane spacings, cell volume, density, bond angles, surface-net mismatch, coincidence search, film stack, atomic/weight percent, SLD from formula |
| `electrical`, `thermal`, `diffusion` | resistivity, Hall, van der Pauw, Debye temperature, Arrhenius, Fick |
| `optics`, `vacuum`, `electrochemistry` | Fresnel, critical and Brewster angles, mean free path, Nernst, Butler-Volmer |
| `substrates`, `semiconductor`, `superconductor`, `thinfilm`, `magnetic` | lattice mismatch, critical thickness, carrier density, London depth, BCS gap, Scherrer, Sauerbrey, Stoney stress, Curie-Weiss, demagnetizing factors |

```bash
curl -H "X-Quantized-Token: $QZ_API_TOKEN" "http://127.0.0.1:8000/api/calc/catalog?domain=xray"
curl -H "X-Quantized-Token: $QZ_API_TOKEN" http://127.0.0.1:8000/api/calc/describe/xray.bragg_d_spacing
curl -H "X-Quantized-Token: $QZ_API_TOKEN" -H "Content-Type: application/json" \
     -d @call.json http://127.0.0.1:8000/api/calc/call
```

Use `describe` to see each operation's parameters, and put `{"name": ..., "params": {...}}` in `call.json`. Authentication is explained on [[Scripting & API|Scripting-and-API]]. The registry has no Elements operation (the periodic table is a reference view).

See also [[Analysis Tools|Analysis-Tools]] and [[Tutorials]].
