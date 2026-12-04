"""The luminance weights of a colour image (ITU-R BT.601, the ones Pillow's own greyscale conversion
uses): ONE definition for the grey map of ``image_import`` and the grey matrix of a picture."""

from __future__ import annotations

import numpy as np

__all__ = ["LUMA"]

LUMA = np.array([0.299, 0.587, 0.114])
