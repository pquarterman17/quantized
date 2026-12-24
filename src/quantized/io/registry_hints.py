"""Plain-words refusals for file types Quantized knows about but does not read.

One table, ``UNSUPPORTED_HINTS``: extension -> why, so a known vendor format never falls through to
the generic "no parser registered".
"""

from __future__ import annotations

from pathlib import Path

# Extensions the browser Open dialog offers but no parser reads: say why.
UNSUPPORTED_HINTS: dict[str, str] = {}
for _ext in (".h5", ".hdf5", ".nxs"):
    UNSUPPORTED_HINTS[_ext] = (
        "not an HDF5 file (no HDF5 signature); it may be damaged, truncated, or another "
        "format saved under this extension"
    )

# Origin's single-window and template files share the project family but are
# not projects: Quantized reads .opj/.opju projects only (audit 2026-11 -- these
# used to get the generic "no parser registered").
_ORIGIN_WINDOW_HINT = (
    "Quantized can't decode Origin window files yet. If you have Origin, export "
    "the data from it (worksheet to CSV/ASCII); otherwise import the .opj/.opju "
    "project the window belongs to"
)
for _ext in (".ogw", ".ogwu", ".ogg", ".oggu", ".ogm", ".ogmu", ".otw", ".otwu", ".otm", ".otmu"):
    UNSUPPORTED_HINTS[_ext] = _ORIGIN_WINDOW_HINT
UNSUPPORTED_HINTS[".opx"] = (
    "an Origin package (.opx) installs an Origin App or add-on and holds no data; "
    "install it in Origin, or import the data files it works on"
)
for _ext in (".otp", ".otpu"):
    UNSUPPORTED_HINTS[_ext] = (
        "an Origin graph template holds no data; use File > Import > Origin template "
        "(.otp/.otpu) to apply it to a plot"
    )


# JPK (Bruker NanoWizard) atomic-force files: a known vendor format that is not read yet. Said in
# plain words naming the format, never "no parser registered".
_JPK_HINT = (
    "a JPK force-map file (JPK / Bruker NanoWizard). Quantized does not read this format yet; "
    "export the curves from JPK Data Processing as text, or open them as an .ibw or .curves file"
)
for _ext in (".jpk", ".jpk-force", ".jpk-force-map", ".jpk-qi-data", ".jpk-qi-image"):
    UNSUPPORTED_HINTS[_ext] = _JPK_HINT


# Scanning-probe formats (AFM / STM) that Quantized does not read. A file of one of these holds an
# image, a grid of spectra, or a few curves, and the extension alone does not say which, so the
# refusal says what the format is, that it is not read yet, and where each kind of content goes.
_SPM_WAY = (
    "For force curves or spectra, export them from the vendor software as text. "
    "Images belong in FermiViewer."
)
_SPM_NAMES = {
    ".gwy": "a Gwyddion file (.gwy)",
    ".gsf": "a Gwyddion simple field (.gsf), which holds one image",
    ".sxm": "a Nanonis scan image (.sxm)",
    ".top": "a WSxM image (.top)",
    ".stp": "a WSxM image (.stp)",
    ".adh": "a WSxM adhesion image (.adh)",
}
for _ext, _name in _SPM_NAMES.items():
    UNSUPPORTED_HINTS[_ext] = f"{_name}. Quantized does not read this format yet. {_SPM_WAY}"

# Extensions with a reader that knows its files by their content: a file it does not know.
for _ext, _name in {
    ".3ds": "a Nanonis grid of spectra",
    ".gsi": "a WSxM force volume",
    ".axz": "an Anasys AFM-IR document",
    ".msa": "an EMSA/MAS spectrum",
}.items():
    UNSUPPORTED_HINTS[_ext] = (
        f"not {_name} (its header is missing); it may be damaged, truncated, or another "
        "format saved under this extension"
    )

# Electron-microscopy files: a known kind of data that another program is for.
_EM_NAMES = {
    ".dm3": "a Gatan DigitalMicrograph file",
    ".dm4": "a Gatan DigitalMicrograph file",
    ".dm5": "a Gatan DigitalMicrograph file",
    ".bcf": "a Bruker EDS map",
    ".emd": "an electron-microscopy dataset (EMD)",
    ".hspy": "a HyperSpy file",
    ".ser": "an FEI / TIA microscope file",
    ".mrc": "an MRC image or volume",
    ".mib": "a Merlin detector file",
    ".emi": "an FEI / TIA microscope file",
    ".rpl": "the header of a Ripple data cube (.rpl with a .raw)",
    ".pts": "a JEOL EDS map",
}
for _ext, _name in _EM_NAMES.items():
    UNSUPPORTED_HINTS[_ext] = (
        f"{_name}. Quantized does not read electron-microscopy files; open it in FermiViewer."
    )

UNSUPPORTED_HINTS[".mdt"] = (
    f"an NT-MDT scanning-probe file (.mdt). Quantized does not read this format yet. {_SPM_WAY}"
)
UNSUPPORTED_HINTS[".zip"] = "a ZIP archive. Unpack it first, then import the data files inside."
UNSUPPORTED_HINTS[".raw"] = (
    "Quantized reads .raw files from Bruker and Rigaku X-ray diffractometers, and this file is "
    "neither. PANalytical binary .raw is not supported: export it as .xrdml from HighScore or "
    "Data Viewer. The .raw of a Ripple data cube belongs in FermiViewer, with its .rpl."
)
UNSUPPORTED_HINTS[".spc"] = (
    "Quantized reads GRAMS / Thermo spectra (.spc), and this file is not one. "
    "An EDAX X-ray spectrum (.spc) belongs in FermiViewer."
)

_TIFF = (b"II*\x00", b"MM\x00*")


def jpk_image_hint(path: Path) -> str | None:
    """The refusal for a JPK file that is a scan image: those are TIFF files,
    while the curves are ZIP files under some of the same extensions."""
    if not path.suffix.lower().startswith(".jpk"):
        return None
    try:
        with path.open("rb") as fh:
            head = fh.read(4)
    except OSError:
        return None
    if head not in _TIFF:
        return None
    return "a JPK scan image (JPK / Bruker NanoWizard). Images belong in FermiViewer."


# "\\*EC File list" is the same format written by the electrochemistry software.
_NANOSCOPE_IMAGE = (b"\\*File list", b"\\*EC File list")


def nanoscope_image_hint(path: Path) -> str | None:
    """The refusal for a Bruker / Veeco Nanoscope IMAGE file (``.spm`` or a numbered
    extension such as ``.001``), found by its header; ``None`` for anything else.
    Force curves are read elsewhere."""
    ext = path.suffix.lower()
    if ext != ".spm" and not ext[1:].isdigit():
        return None
    try:
        with path.open("rb") as fh:
            head = fh.read(32)
    except OSError:
        return None
    if not head.startswith(_NANOSCOPE_IMAGE):
        return None
    return (
        "a Bruker Nanoscope image file. Quantized reads only the force curves in this "
        "format, and this file holds scan images. Images belong in FermiViewer."
    )
