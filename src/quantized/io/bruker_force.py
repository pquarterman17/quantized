"""Bruker / Veeco Nanoscope force curves (``.001``, ``.002``, ... and ``.spm``) -- a
small in-house reader, written from the header and data of a real file (a
Dimension Icon, Nanoscope 9, one extend and one retract of 512 points), not
from any existing reader.

**Layout.** A text header of ``\\*Section`` blocks of ``\\Key: value`` lines ends
at ``\\*File list end``. Each ``\\*Ciao force image list`` block describes one
channel: ``Data offset`` / ``Data length`` / ``Bytes/pixel`` and ``Samps/line``
(extend points, retract points). Channel data are little-endian int16, the
extend block then the retract block. Physical scale is read from the line
``\\@4:Z scale: V [Sens. Name] (hard V/LSB) soft``: volts = raw * hard, and the
named ``\\@Sens. Name: V value unit`` of the scan list says nm per volt.

**Order.** Both blocks are stored starting at the ramp start, i.e. at the
surface, running away from it (Z sensor falling). The extend is therefore
stored in reverse time order. The table puts the curve in time order (extend
reversed, then retract), so Z rises toward the surface, turns, and falls: the
same shape an Asylum trace has, and what the force-curve tool splits at the Z
turn. This is checked on every file: the two blocks must meet at the turn
(their near-surface Z agree within 5 % of the Z range), otherwise the file is
refused rather than read in a guessed order.

**What an import is.** One row per sample (extend then retract), columns
``Z sensor`` (nm) and every other channel (``Deflection Error`` in V, other
channels in nm when the header gives nm/V). Metadata carries the header's
spring constant and deflection sensitivity (``bruker_spring_constant`` N/m,
``bruker_deflection_sensitivity`` nm/V) for the force-curve tool; they are
copied, never applied.

**Refused, with a reason:** a file without the Nanoscope force header, a
channel block outside the file, a data length that is not what the sample
counts say, blocks that do not meet at the turn, anything over the size,
channel-count or total-sample cap.

Pure layer.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct
from quantized.io._array_books import table_datastruct

__all__ = ["import_bruker_force", "is_bruker_force"]

MAX_BYTES = 64 * 1024 * 1024
# Channels may name the same stored block, so the file size does not bound what
# is decoded: the channel count is capped, and so are the samples over all
# channels, at no less than the stored data blocks can hold (a file whose
# channels each have their own data is never refused).
MAX_CHANNELS = 256
MAX_TOTAL_SAMPLES = 1 << 23
_MAGIC = b"\\*Force file list"
_END = b"\\*File list end"
_SCALE = re.compile(
    r"^V\s*\[Sens\.\s*(?P<sens>[^\]]+)\]\s*\((?P<hard>[-+0-9.eE]+)\s*V/LSB\)\s*(?P<soft>[-+0-9.eE]+)"
)
_SENS = re.compile(r"^V\s+(?P<v>[-+0-9.eE]+)\s*(?P<unit>\S*)")


def is_bruker_force(path: Path) -> bool:
    """Does the file start with the Nanoscope force header? Reads 32 bytes."""
    try:
        with path.open("rb") as fh:
            return fh.read(len(_MAGIC)) == _MAGIC
    except OSError:
        return False


def _sections(text: str) -> list[tuple[str, dict[str, str]]]:
    out: list[tuple[str, dict[str, str]]] = []
    for line in text.splitlines():
        if line.startswith("\\*"):
            out.append((line[2:].strip(), {}))
        elif line.startswith("\\") and out:
            key, _, value = line[1:].partition(": ")
            out[-1][1][key.strip()] = value.strip()
    return out


def import_bruker_force(filepath: str | Path) -> DataStruct:
    path = Path(filepath)
    if path.stat().st_size > MAX_BYTES:
        raise ValueError("the file is over the import size limit")
    raw = path.read_bytes()
    if not raw.startswith(_MAGIC):
        raise ValueError(f"not a Nanoscope force file (no force header): {path.name}")
    end = raw.find(_END)
    if end < 0:
        raise ValueError("the header has no end marker (\\*File list end)")
    sections = _sections(raw[:end].decode("latin-1"))
    sens: dict[str, tuple[float, str]] = {}
    for _, kv in sections:
        for key, value in kv.items():
            if key.startswith("@Sens. "):
                m = _SENS.match(value)
                if m:
                    sens[key[len("@Sens. ") :]] = (float(m["v"]), m["unit"])
    channels: list[dict[str, Any]] = []
    for name, kv in sections:
        if name != "Ciao force image list":
            continue
        scale_key = next((k for k in kv if k.endswith(":Z scale")), None)
        image_key = next((k for k in kv if k.endswith(":Image Data")), None)
        if scale_key is None or image_key is None:
            raise ValueError("a force image list has no channel name or scale")
        sm = _SCALE.match(kv[scale_key])
        label = re.search(r'"([^"]*)"', kv[image_key])
        ident = re.match(r"[^\[]*\[([^\]]*)\]", kv[image_key])
        if sm is None or label is None or ident is None:
            raise ValueError(f"cannot read the scale or name of a channel: {kv[image_key]}")
        samples = [int(v) for v in kv["Samps/line"].split()]
        if len(samples) == 1:
            samples.append(0)
        if kv.get("Bytes/pixel", "2") != "2":
            raise ValueError("only 16-bit force data are read")
        channels.append(
            {
                "name": label.group(1),
                "id": ident.group(1),
                "offset": int(kv["Data offset"]),
                "length": int(kv["Data length"]),
                "samples": samples[:2],
                "hard": float(sm["hard"]),
                "sens": sens.get(sm["sens"].strip()),
                "spring": float(kv["Spring Constant"]) if "Spring Constant" in kv else None,
            }
        )
    if not channels:
        raise ValueError("the file has no force image lists")
    n_ext, n_ret = channels[0]["samples"]
    if any(c["samples"] != [n_ext, n_ret] for c in channels):
        raise ValueError("the channels differ in the number of samples")
    if len(channels) > MAX_CHANNELS:
        raise ValueError(
            f"more than {MAX_CHANNELS} force channels; not read. Export fewer channels."
        )
    stored = max(len(raw) - min(c["offset"] for c in channels), 0) // 2
    limit = max(MAX_TOTAL_SAMPLES, stored)
    if min(n_ext, n_ret) < 0 or len(channels) * (n_ext + n_ret) > limit:
        raise ValueError(
            f"the sample counts pass the limit of {limit} in total; export fewer "
            "channels or split the file"
        )
    columns: list[tuple[str, np.ndarray, str]] = []
    zcol: np.ndarray | None = None
    for ch in channels:
        if ch["length"] != 2 * (n_ext + n_ret):
            raise ValueError(f"{ch['name']}: the data length does not match the sample counts")
        if ch["offset"] + ch["length"] > len(raw):
            raise ValueError(f"{ch['name']}: the data block lies outside the file")
        ints = np.frombuffer(raw, dtype="<i2", count=n_ext + n_ret, offset=ch["offset"])
        volts = ints.astype(float) * ch["hard"]
        unit = "V"
        is_z = ch["id"].lower() == "zsensor"
        is_defl = "defl" in ch["id"].lower()
        if ch["sens"] is not None and ch["sens"][1] == "nm/V" and not is_defl:
            volts, unit = volts * ch["sens"][0], "nm"
        # time order: the extend was stored from the surface outward, so reverse it
        series = np.concatenate([volts[:n_ext][::-1], volts[n_ext:]])
        col_label: str = "Z sensor" if is_z else ch["name"]
        columns.append((col_label, series, unit))
        if is_z:
            zcol = series
    if zcol is not None and n_ext and n_ret:
        span = float(np.ptp(zcol))
        if span > 0 and abs(float(zcol[n_ext - 1] - zcol[n_ext])) > 0.05 * span:
            raise ValueError(
                "the extend and retract blocks do not meet at the turn: the stored order of "
                "the points is not the one this reader knows"
            )
    defl = next((c for c in channels if "defl" in c["id"].lower()), None)
    meta: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_bruker_force",
        "bruker_samples_extend": n_ext,
        "bruker_samples_retract": n_ret,
    }
    head = sections[0][1] if sections else {}
    for key, mk in (("Date", "bruker_date"), ("Version", "bruker_version")):
        if key in head:
            meta[mk] = head[key]
    if defl is not None:
        if defl["spring"] is not None:
            meta["bruker_spring_constant"] = defl["spring"]
        if defl["sens"] is not None and defl["sens"][1] == "nm/V":
            meta["bruker_deflection_sensitivity"] = defl["sens"][0]
    for _, kv in sections:
        if "Deflection Sensitivity Correction" in kv:
            meta["bruker_deflection_sensitivity_correction"] = kv[
                "Deflection Sensitivity Correction"
            ]
    meta["notes"] = [
        "Rows are in time order: the extend (stored from the surface outward) reversed, "
        "then the retract."
    ]
    n = n_ext + n_ret
    return table_datastruct(
        columns, x=np.arange(n, dtype=float), x_name="Point", x_unit="", metadata=meta
    )
