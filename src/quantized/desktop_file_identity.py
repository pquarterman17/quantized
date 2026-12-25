"""What this process last saw in each project file, so a save happens without a
question only over content this process wrote.

The rule: a path may be written without asking only if this process wrote it
before, or the person opened it here as their project
(``desktop_project_open``), AND the file still holds what this process last
read or wrote. A Save
dialog the person just answered is its own permission, for one write attempt,
whatever its result. Both
desktop shells pass through here; the page cannot widen it.

Content is compared by SHA-256, not by time and size: FAT and SMB times are too
coarse to see a same-size rewrite, and a sync program that only touches the
time should cause no question. The write itself always compares the hash. The
page's look beforehand trusts an unchanged time and size, so a save reads the
file once, not twice: a wrong "writable" there only ends in a refused write.
Cleared with the rest of the consent.
"""

from __future__ import annotations

import hashlib
import itertools
import os

__all__ = [
    "SaveWouldOverwrite",
    "adopt",
    "is_offered",
    "was_written",
    "withdraw",
    "offer",
    "check_write",
    "clear",
    "dialog_answered",
    "dialog_unused",
    "pending_answer",
    "spend_answer",
    "note_read",
    "note_written",
    "save_state",
]

NOT_SAVED_HERE = "not saved here"
CHANGED_ON_DISK = "changed on disk"
# The file is there and could not be read (another program has it open, or no
# permission): not known to be changed, and not safe to overwrite unasked.
UNREADABLE = "cannot be read"

# path -> (digest last read or written, whether this process wrote that content)
_known: dict[str, tuple[str, bool]] = {}
# path -> digest last read from it, not yet accepted by `adopt`.
_read: dict[str, str] = {}
# path -> digest of an opened project: accepted when this window takes its lock.
_offered: dict[str, str] = {}
# path -> the offer as it stood before the latest read, for a declined Open.
_before: dict[str, str | None] = {}
# path -> (mtime_ns, size) of the file this process last wrote.
_stamps: dict[str, tuple[int, int]] = {}
# Save dialogs answered and not yet used: path -> which answer.
_answered: dict[str, int] = {}
_answers = itertools.count()


class SaveWouldOverwrite(OSError):
    """A write without a fresh Save dialog over content that is not ours.

    An ``OSError`` so the write path reports its text like any failed write."""


def _digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _file_digest(path: str) -> str:
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def clear() -> None:
    _known.clear()
    _read.clear()
    _offered.clear()
    _before.clear()
    _stamps.clear()
    _answered.clear()


def dialog_answered(path: str) -> None:
    _answered[os.path.normcase(path)] = next(_answers)


def dialog_unused(path: str) -> None:
    """The save that dialog was for will not happen."""
    _answered.pop(os.path.normcase(path), None)


def pending_answer(path: str) -> int | None:
    """Taken as a write attempt starts, and handed to ``spend_answer`` as it ends."""
    return _answered.get(os.path.normcase(path))


def spend_answer(path: str, answer: int | None) -> None:
    """Use up ``answer``, not a newer one given while that write was running."""
    if answer is not None and pending_answer(path) == answer:
        dialog_unused(path)


def _stamp(path: str) -> tuple[int, int] | None:
    try:
        st = os.stat(path)
    except OSError:
        return None
    return st.st_mtime_ns, st.st_size


def note_read(path: str, data: bytes) -> None:
    key, digest = os.path.normcase(path), _digest(data)
    _read[key] = digest
    _before[key] = _offered.get(key)
    # A read alone never moves what a save may replace: a project read again
    # and then not loaded leaves this window holding the older content.
    entry = _known.get(key)
    if entry is None or not entry[1]:
        _known[key] = (digest, False)


def offer(path: str) -> None:
    """What was just read from ``path`` is an opened project's content."""
    key = os.path.normcase(path)
    if key in _read:
        _offered[key] = _read[key]


def was_written(path: str) -> bool:
    """True when this process wrote ``path`` (or accepted it as opened)."""
    entry = _known.get(os.path.normcase(path))
    return entry is not None and entry[1]


def is_offered(path: str) -> bool:
    return os.path.normcase(path) in _offered


def withdraw(path: str) -> None:
    """The offered content will not be loaded (declined, or the lock given up):
    a later lock must not accept it."""
    _offered.pop(os.path.normcase(path), None)


def declined(path: str) -> None:
    """The latest read will not be loaded: the offer goes back to what it was."""
    key = os.path.normcase(path)
    before = _before.pop(key, None)
    if before is None:
        _offered.pop(key, None)
    else:
        _offered[key] = before


def adopt(path: str) -> None:
    """This window has loaded the offered content and bound its lock: a save
    may now replace exactly that content."""
    key = os.path.normcase(path)
    digest = _offered.pop(key, None)
    if digest is not None:
        _known[key] = (digest, True)
        _stamps.pop(key, None)


def note_written(path: str, data: bytes) -> None:
    """``data`` is what the writer wrote, not a read-back: a change made since
    then by another program must not count as ours."""
    key = os.path.normcase(path)
    _known[key] = (_digest(data), True)
    stamp = _stamp(path)
    if stamp is not None and stamp[1] == len(data):
        _stamps[key] = stamp
    else:
        _stamps.pop(key, None)


def save_state(path: str, *, quick: bool = False) -> str | None:
    """``None`` when ``path`` may be saved without asking, else why not. A file
    that cannot be read is asked about too, and said to be unreadable, not
    changed. ``quick`` is the look before a save: an unchanged time and size is
    enough for it, and it looks at an offered project as if already adopted."""
    key = os.path.normcase(path)
    entry = _known.get(key)
    if quick and key in _offered:
        entry = (_offered[key], True)
    if entry is None or not entry[1]:
        return NOT_SAVED_HERE
    if quick and key not in _offered and key in _stamps and _stamp(path) == _stamps[key]:
        return None
    try:
        return None if _file_digest(path) == entry[0] else CHANGED_ON_DISK
    except FileNotFoundError:
        return None  # deleted: nothing there to overwrite, the save writes it anew
    except OSError:
        return UNREADABLE


def check_write(path: str) -> None:
    """Call under the lock, right before writing."""
    if os.path.normcase(path) in _answered:
        return
    reason = save_state(path)
    if reason is not None:
        raise SaveWouldOverwrite(reason)
