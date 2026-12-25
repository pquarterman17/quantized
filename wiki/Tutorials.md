# Tutorials

Three worked, end-to-end tutorials live in the repository. They use real numbers from the project's own fixtures, and each ends with common pitfalls and next steps. For first steps in the app itself, start with [[Getting Started|Getting-Started]].

| Tutorial | Topic |
|---|---|
| [XRD scan to publication](#xrd-scan-to-publication) | Peaks, d-spacing, labels, error bars, export |
| [Reciprocal-space map cuts](#reciprocal-space-map-cuts) | Strain and relaxation from an RSM |
| [Reflectivity fit workbench](#reflectivity-fit-workbench) | Fit XRR / PNR data and estimate uncertainty |

## XRD scan to publication

Takes a two-phase powder XRD scan from raw file to a publication figure: find peaks, convert 2θ to d-spacing, label peaks with the matched reference reflection's phase and (hkl), add square-root-of-counts error bars, and export a vector figure. The peak-finding and d-spacing steps are shown as Python; labelling and export are done in the app.

[Read it on GitHub](https://github.com/pquarterman17/quantized/blob/main/docs/tutorials/xrd-peaks-to-publication.md). Related: [[Analysis Tools|Analysis-Tools]], [[Figures & Publication|Figures-and-Publication]].

## Reciprocal-space map cuts

Answers "is my epitaxial film strained or relaxed, and how good is the epitaxy?" Load a PANalytical `.xrdml` area scan, view it in Q-space, find the substrate and film peaks, take radial and transverse cuts, cross-check with a sector (chi) profile, and extract strain and relaxation numbers. It also covers what the answer means, common pitfalls, and what to do when a single reflection cannot settle the question.

[Read it on GitHub](https://github.com/pquarterman17/quantized/blob/main/docs/tutorials/rsm-analysis-workflow.md). Related: [[Analysis Tools|Analysis-Tools]].

## Reflectivity fit workbench

Walks through the Reflectivity workshop (Analyze ▸ Reflectometry and SANS ▸ Reflectometry workspace…): bind measured XRR or polarised-neutron data to a layer stack, set up the parameters, run the fit and read the result, keep fits as durable saved records, and estimate each fit's posterior uncertainty with DREAM. Units are Å for thickness and roughness, Å⁻² for SLD, Å⁻¹ for Q.

[Read it on GitHub](https://github.com/pquarterman17/quantized/blob/main/docs/tutorials/reflectivity-fit-workbench.md). Related: [[Curve Fitting|Curve-Fitting]], [[DiraCulator]] (SLD from a chemical formula).

## Theory reference

Short, citable entries for the physics behind the calculations: the formula, the convention and sign choice used, units, a worked example and a reference. One file per domain: X-ray and neutron diffraction (including RSM geometry and strain), transport, thin films and epitaxy, fundamental constants, and analysis (curve averaging, computed error bars, secondary axes).

[Open the theory index](https://github.com/pquarterman17/quantized/blob/main/docs/theory/README.md).

## Elsewhere

- [[Scripting & API|Scripting-and-API]] for the headless versions of these workflows
- [[Keyboard Shortcuts|Keyboard-Shortcuts]] to speed them up
