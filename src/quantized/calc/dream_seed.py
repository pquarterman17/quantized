"""A seeded, exclusive random stream for bumps' DREAM sampler.

Pure calc layer (used by :mod:`quantized.calc.refl_dream` and the DREAM
engine of :mod:`quantized.calc.fit_bumps`). bumps.dream draws every random
number from a module-level ``rng`` — ``numpy.random`` itself by default — and
several of its modules bind that name, or one of its functions, at import
(``from .util import rng``; ``pchoice = rng.choice`` in the DE step), so "set
``bumps.dream.util.rng``", the seeding recipe bumps documents, leaves the DE
step and the chain bookkeeping on the global stream. A seeded run therefore
swaps EVERY such binding for the length of the run (measured: without the
``pchoice`` swap, one seed gave different posteriors run to run), and holds a
lock while it does: two DREAM runs in one process (the job pool runs two at
once) would otherwise draw from each other's stream, and a seed would no
longer reproduce a result. The lock serialises DREAM runs; it is not a worker
thread and holds no state beyond the swap. An unseeded run takes the lock
too, so it cannot draw from a seeded run's stream. The cost is
throughput: a curve-fit DREAM and a reflectivity DREAM no longer run side by
side. A run queued behind another stays cancellable (``while_waiting``), and
a reflectivity run's time budget starts only once it holds the sampler.

Two installs a seed cannot fully control, reported by :func:`seed_reproducible`
so a caller can say so: with numba installed bumps JIT-compiles its DE step,
and numba keeps its own generator that no Python-level seed reaches; with
bumps' compiled DE kernel (``bumps.dream.compiled.dll``) the kernel's
generator is seeded from this stream — reproducible, but a different sequence
from the pure-Python path. Either way a seed reproduces a result on one
installation at best, never across installations.

quantized imports bumps with numba hidden (``heavy_import``), so the first case
arises only where a script imported bumps itself. numba reads ``rng`` when it
compiles a kernel, at the kernel's first call, and can type ``numpy.random`` but
not a ``RandomState``; so there the kernels are run once before the first swap
(:func:`_compile_kernels`), or the seeded run dies in numba.
"""

from __future__ import annotations

import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.heavy_import import heavy_import

__all__ = ["DREAM_RNG_MODULES", "DreamCancelled", "seed_reproducible", "seeded_dream"]

#: Every bumps.dream module that holds the sampler's ``rng`` as an attribute
#: (measured against bumps 1.0.5: ``rg -n "rng" bumps/dream``; the others
#: read ``util.rng`` at call time, which the first entry covers).
DREAM_RNG_MODULES = (
    "bumps.dream.util", "bumps.dream.core", "bumps.dream.diffev", "bumps.dream.state",
)

_LOCK = threading.Lock()
_WAIT_POLL_S = 0.25
_compiled = False  # this process has run the numba kernels; read and written under _LOCK


class DreamCancelled(Exception):
    """Raised by a ``while_waiting`` hook to give up waiting for the sampler."""


def seed_reproducible() -> bool:
    """False when bumps runs its DE step under numba, whose generator a seed
    set from Python cannot reach (a seeded run is then NOT reproducible)."""
    diffev = heavy_import("bumps.dream.diffev")
    return getattr(diffev, "prange", range) is range


class _Flat:
    """The smallest bumps.dream model: two parameters in [0, 1], every point as likely."""

    labels = ["a", "b"]
    bounds = np.array([[0.0, 0.0], [1.0, 1.0]])

    def map(self, population: NDArray[np.float64]) -> NDArray[np.float64]:
        return np.zeros(len(population))


def _compile_kernels(dream: Any) -> None:
    """Make numba compile bumps' kernels while their ``rng`` is still ``numpy.random``.

    A tiny run, not a call per kernel: the sampler itself then picks the argument types, and
    those are the ones it will ask for again. It draws on the global stream, which is put back.
    """
    global _compiled
    if _compiled:
        return
    kept = np.random.get_state()
    try:
        start = np.random.RandomState(0).rand(1, 10, 2)  # a step draws on up to 6 other chains
        dream.Dream(model=_Flat(), population=start, draws=100, burn=100, alpha=0.0,
                    monitor=lambda *_: True).sample()
    finally:
        np.random.set_state(kept)
    _compiled = True


@contextmanager
def seeded_dream(
    seed: int | None, *, while_waiting: Callable[[], None] | None = None,
) -> Iterator[np.random.RandomState]:
    """Run the body exclusively, with every DREAM module drawing from
    ``RandomState(seed)``; yields that stream (for the caller's own draws).

    ``seed`` None swaps nothing — the run keeps bumps' default, the global
    ``numpy.random`` stream (so a caller that seeded that, as the bumps engine's
    own tests do, keeps its seed) — and yields a fresh unseeded stream; the run
    is still exclusive. The previous bindings are restored on exit, whether
    the body returns or raises.

    While another DREAM run holds the sampler, ``while_waiting`` is called
    every quarter second; it may raise (``DreamCancelled``, or the job
    runner's cancellation) to give up, so a queued run stays cancellable --
    including while a first import of the bumps modules waits on another
    thread's first import (``heavy_import``'s sliced wait).
    """
    mods: list[Any] = [
        heavy_import(name, while_waiting=while_waiting) for name in DREAM_RNG_MODULES
    ]
    diffev = mods[DREAM_RNG_MODULES.index("bumps.dream.diffev")]
    while not _LOCK.acquire(timeout=_WAIT_POLL_S):
        if while_waiting is not None:
            while_waiting()
    try:
        stream = np.random.RandomState(seed)
        if seed is None:
            yield stream
            return
        swaps: list[tuple[Any, str, Any]] = [(m, "rng", stream) for m in mods]
        if seed_reproducible():  # the pure-Python DE step's import-time choice()
            swaps.append((diffev, "pchoice", stream.choice))
        else:
            _compile_kernels(mods[DREAM_RNG_MODULES.index("bumps.dream.core")])
        saved = [(m, attr, getattr(m, attr)) for m, attr, _ in swaps]
        try:
            for m, attr, new in swaps:
                setattr(m, attr, new)
            yield stream
        finally:
            for m, attr, old in saved:
                setattr(m, attr, old)
    finally:
        _LOCK.release()
