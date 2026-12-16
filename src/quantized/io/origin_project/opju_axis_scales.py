"""The combined axis-scale byte of a ``.opj`` / ``.opju`` layer record as ``(x_log, y_log)``.

Moved out of ``figures_opju`` (500-line ceiling); behaviour unchanged.
"""

from __future__ import annotations

from quantized.io.origin_project.figure_layers import _log_heuristic

__all__ = ["axis_scales"]

# The byte after _Y_TRANSITION is a *combined* axis-scale field, pinned from
# four single/dual-variable specimens (fig_lin/log toggled Y, fig_linx/logx
# toggled X, fig_xylog toggled both — see tools/origin_trial/generate_specimens*):
#   0x03 -> X-lin, Y-lin      0x04 -> X-log, Y-lin
#   0x0d -> Y-log  (whether X is lin OR log: the field does NOT encode X once Y is
#                   log — X lives in the separate filler flag, see _parse_specimen_record;
#                   heuristic only if that is unrecognized too). Y-scale is always exact.
TYPE_LOG = 0x0D  # Y log (X unencoded)
TYPE_LIN = 0x03  # both linear
TYPE_XLOG = 0x04  # X log, Y linear


def axis_scales(
    type_byte: int, x_from: float, x_to: float, y_from: float, y_to: float
) -> tuple[bool, bool]:
    """``(x_log, y_log)`` from the combined scale byte (see ``TYPE_*`` notes).

    Y-scale is exact for every observed byte; X-scale is exact only when the
    byte isolates it (``0x04``) and otherwise honestly falls back to the
    decade heuristic — the byte carries no X information once Y is log.
    """
    if type_byte == TYPE_LIN:  # 0x03: both linear
        return False, False
    if type_byte == TYPE_XLOG:  # 0x04: X log, Y linear
        return True, False
    if type_byte == TYPE_LOG:  # 0x0d: Y log; X not encoded -> heuristic
        return _log_heuristic(x_from, x_to), True
    # unrecognized flag: no isolated evidence, heuristic for both (like .opj)
    return _log_heuristic(x_from, x_to), _log_heuristic(y_from, y_to)
