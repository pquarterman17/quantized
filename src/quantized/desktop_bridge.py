"""Native file-dialog bridge for the desktop shells (MAIN_PLAN #31).

The gap this closes, quoted from ``Dataset.source``'s own doc: a real path is
"set ONLY where a real path is actually knowable... neither the pywebview
desktop shell — no js_api bridge — nor the Tauri shell... surface one today".
So every GUI import went through ``/upload`` (bytes, no path), which is why a
Recent entry could not reopen by path and a re-import had to re-ask the picker.

This module is that missing bridge. Its methods run IN THE SERVER PROCESS, so a
picked path can be handed to :mod:`quantized.desktop_consent` and imported
through the ordinary ``/api/parsers/import`` route — no new import pathway, and
the dataset ends up with a genuine ``source.path`` that re-import already knows
how to use. Both desktop shells (the installed app and ``qz --desktop``) serve
it to their page over ``/api/desktop/<method>`` (``routes/desktop_bridge.py``);
they differ only in the window the dialogs come from.

Browser mode has no bridge, so the frontend degrades to the file picker. That
asymmetry is deliberate and visible rather than papered over: a browser
genuinely cannot know a path, and pretending otherwise would be the "false
promise" the plan warns against.

Kept free of FastAPI/pydantic imports: this is a launch-path helper, not a
route, and the desktop shell must stay importable without the web stack.

## Bridge contract (P1.1)

``DesktopApi``, below, is the server half of the
shell-agnostic frontend contract in ``frontend/src/lib/desktopBridge.ts``. The
dialog / project-READ methods (``probe``, ``pick_files``, ``pick_directory``,
``pick_relink_directory``, ``revoke_relink_dir``, ``path_status``,
``save_file_dialog``, ``open_project_file``, ``read_project_file``,
``probe_source``, ``grant_source_paths``) live on the
:class:`~quantized.desktop_bridge_dialogs.DesktopDialogBridge` mixin this
class inherits from (split out once this module neared the repo's 500-line
god-module ceiling — see that module's doc for the split rationale). This
module keeps the project-file WRITE path (``write_project_file``) and the I2
project-LOCK bridge (below).

**``null`` vs. cancel, everywhere in this contract:** every dialog method
returns a well-formed dict even on cancel or on a recoverable dialog
failure (``{"path": None}``, optionally with an ``"error"`` string) — it
never raises into the page. The FRONTEND is what turns that into the two distinct
outcomes callers must not conflate: a missing/broken bridge method reports
``null`` ("no usable bridge — fall back to the browser input/download"),
while a well-formed cancel result reports ``[]`` (list calls) or a distinct
cancel value (single-result calls) meaning "the user backed out — do
NOTHING, never fall back". See ``desktopBridge.ts``'s own module doc for the
exact frontend-side rule.

**Write consent:** a path is writable through ``write_project_file`` ONLY
when ``save_file_dialog`` (or, in tests, a directly-called
``desktop_consent.grant_write_path``) returned it THIS process. Read consent
does NOT double as write consent, and vice versa. No HTTP route accepts a
path and grants either kind; a route may only ask for a dialog
(``routes/desktop_bridge.py``, docs/api_auth.md).

## PR I2 filesystem lock provider (P0-3 + P1-1)

``project_lock_acquire`` / ``project_lock_refresh`` / ``project_lock_takeover``
/ ``project_lock_release`` / ``project_lock_read`` below are the durable,
cross-process half of the single-writer lock the audit found missing —
``frontend/src/store/projectLock.ts``'s default provider is an in-memory
process-local ``Map``, which cannot protect two separate ``qz --desktop``
processes. Each is a THIN adapter: resolve the path, require
``consented_write_path`` (the gate ``write_project_file`` uses, so the bridge
cannot probe arbitrary paths; ``project_lock_read`` alone also answers for a
path only opened, read consent, without the token), then delegate to the pure
:mod:`quantized.desktop_project_lock` CAS primitives. See that module's own
doc for the actual compare-and-swap mechanics.

``self._instance_id`` is generated ONCE per process, server-side
(``uuid4()`` at ``DesktopApi.__init__``) — the frontend never supplies it
and cannot override it, so a compromised page in the window can request a
lock but can never impersonate a DIFFERENT running instance's identity; the
only thing it could do is act as (a very confused copy of) the one real
instance it is actually running inside.

**Explicitly deferred (not this slice), matching the existing "Explicitly
deferred" list above:** Tauri wiring; packaged Windows/macOS E2E of the
full native lifecycle; the browser/multi-tab cross-TAB lock provider
(``store/projectLock.ts``'s own header covers that gap — a filesystem lock
protects separate OS PROCESSES, not two tabs sharing one server, which
needs an entirely different mechanism).

**``project_lock_refresh``'s CONTENDED "soft success" (R1 follow-up,
hardened in round 3).** ``desktop_project_lock.refresh`` can report
``Contended`` — the lock is merely BUSY right now (another mutation/save
holds the exclusive OS lock this instant), never actually lost. Reporting
that honestly as ``refreshed: False`` would make
``frontend/src/store/projectLock.ts``'s ``heartbeat()`` demote a perfectly
healthy session (it does not retry a single failed refresh) over a single
busy tick. This module instead reports a CONTENDED refresh as
``refreshed: True`` with the LAST lock record this SAME ``DesktopApi``
genuinely observed for this path (``self._last_known_lock_record``).

**Round-3 hardening — a single-writer violation the round-2 version had.**
Two conditions are BOTH required before this soft-success fires, not just
"a cached record exists":

1. ``cached.token == token`` — the CALLER's own presented token must
   match the cached record. Without this check, a DISPLACED instance A
   whose earlier plain read (or a refused acquire) had cached instance
   B's LIVE record could have its own now-stale heartbeat soft-succeed
   with B's record echoed back — the frontend would then adopt B's live
   token as "its own", and A's NEXT save would present B's token and WIN,
   a genuine two-writer violation. ``_remember`` (below) already prevents
   the cache from ever holding another instance's record, but this check
   is the second, independent gate — belt AND braces, not either/or.
2. Fewer than ``_MAX_CONSECUTIVE_CONTENDED_SOFT_SUCCESSES`` (2) consecutive
   soft successes have already been granted for this path
   (``self._contended_streak``). A THIRD consecutive contended tick
   returns the honest refusal instead (the frontend demotes) — matching
   the TTL rationale that justified this design in the first place
   (``STALE_AFTER_MS`` = 3 heartbeat ticks absorbs ONE missed/contended
   refresh; this bridge must not silently absorb unbounded ones on a
   pathologically or permanently contended path). The streak resets to 0
   on any non-soft-success outcome — see ``project_lock_refresh``.

This keeps the frontend's ``record.token`` intact for its next save
attempt across a SHORT contention window, which
``write_project_file``/``write_holding_token`` re-verifies for REAL at
write time regardless — this mapping is a bounded bookkeeping softening
for the recurring heartbeat only, never a substitute for that real check.
The frontend needs no change for this: it already treats "refreshed: true"
as "still holds it" and does not otherwise inspect the record's heartbeat
for freshness itself.

**``_remember``'s cache is instance-scoped success-only (round-3 fix).**
``self._last_known_lock_record`` may ONLY ever hold a record this SAME
``DesktopApi`` instance itself just won — an ``ok: True`` acquire,
refresh, or takeover. It is NEVER populated from a refusal (whose record
belongs to WHOEVER currently holds the lock — possibly a different
instance entirely) or from a plain ``project_lock_read`` (ditto, and it
has no "mine vs. theirs" concept at all). Caching from either would let
the CONTENDED soft-success above echo back a record this instance does
not actually hold — the exact defect described above.
"""

from __future__ import annotations

import os
import time
import uuid
from typing import Any

from quantized import desktop_file_identity as identity
from quantized import desktop_project_lock as lockmod
from quantized import desktop_project_lock_write as lockwrite
from quantized.desktop_bridge_clipboard import DesktopClipboardBridge
from quantized.desktop_bridge_dialogs import DesktopDialogBridge
from quantized.desktop_bridge_exit import DesktopExitBridge
from quantized.desktop_bridge_pack import DesktopPackBridge
from quantized.desktop_consent import (
    consented_path,
    consented_write_path,
    is_declared_source,
    normalize_path,
    record_page_project,
)
from quantized.desktop_project_file import (
    WRITE_TEMP_PREFIX,
    cleanup_stray_write_temps,
    parse_workspace_payload,
    payload_declares_source,
)
from quantized.portable.publish import atomic_replace_file

__all__ = ["DesktopApi"]

# See this module's "round-3 hardening" doc section: caps how many
# CONSECUTIVE contended heartbeat ticks in a row get the non-demoting
# soft-success treatment before `project_lock_refresh` falls back to an
# honest refusal. Matches the TTL design's own rationale — `refresh`'s doc
# and `DEFAULT_TTL_SECONDS`'s 3-tick staleness window already assume ONE
# missed/contended tick is safely absorbed; this is that same assumption
# enforced explicitly rather than left to chance on a path that could stay
# contended indefinitely (a stuck/pathological holder, not just a normal
# brief save).
_MAX_CONSECUTIVE_CONTENDED_SOFT_SUCCESSES = 2


class DesktopApi(
    DesktopDialogBridge, DesktopPackBridge, DesktopClipboardBridge, DesktopExitBridge
):
    """The bridge object the ``/api/desktop`` routes call.

    Every method is callable from the page, so each one is written as if the
    caller were hostile. The protection is not in this class: opening a modal
    OS dialog requires a human to choose a file, and nothing here can grant
    consent for a path the dialog did not return.

    P1.7 PR 4 adds :class:`~quantized.desktop_bridge_pack.DesktopPackBridge`
    to the base list, the same mixin shape as ``DesktopDialogBridge`` — see
    that module's own doc for the "Pack Project" methods and the
    full consent ruling behind them. ``DesktopClipboardBridge`` (gap-4 G14)
    adds the OS-gated native "Copy figure" clipboard write.
    """

    def __init__(self, *, shell: str = "pywebview", window: Any = None) -> None:
        DesktopPackBridge.__init__(self)
        # "tauri" with a `desktop_shell_channel.ShellWindow` in the sidecar.
        self._shell = shell
        self._window: Any = window
        # One id per running process, minted ONCE — see this module's "PR I2"
        # section for why the frontend can never supply or override this.
        self._instance_id = str(uuid.uuid4())
        # Last LockRecord THIS instance itself genuinely WON, per granted
        # path — see this module's "round-3 hardening" doc section. Never
        # fabricated, and NEVER populated from a refusal or a plain read
        # (both could carry a DIFFERENT instance's record) — only from an
        # ok:True acquire/refresh/takeover response, via `_remember`.
        self._last_known_lock_record: dict[str, lockmod.LockRecord] = {}
        # Consecutive CONTENDED soft-successes granted per path — see
        # `_MAX_CONSECUTIVE_CONTENDED_SOFT_SUCCESSES`'s doc.
        self._contended_streak: dict[str, int] = {}

    def attach(self, window: Any) -> None:
        """Called by the launcher once the window exists — the dialog methods
        are on the window object, not the module."""
        self._window = window

    # -- capability probe ---------------------------------------------------

    def probe(self) -> dict[str, Any]:
        """What the shell can do. The frontend calls this once and adapts;
        it never assumes a capability just because ``pywebview`` is present."""
        return {
            "shell": self._shell,
            "canPickFiles": self._window is not None,
            "canPickDirectory": self._window is not None,
            "cwd": os.getcwd(),
            "home": os.path.expanduser("~"),
        }

    # -- project write (P1.1 C2 + I2 lock-token binding) ---------------------

    def _write_project_file(self, path: str, content: str, lock_token: str) -> dict[str, Any]:
        """Write ``content`` to ``path`` IN-PROCESS. The HTTP route for this
        method only forwards to it, so it spends write consent and never
        grants it.

        Refuses any path that was not returned by ``save_file_dialog`` this
        process, and, without a Save dialog just answered, any file that no
        longer holds what this process wrote there (``desktop_file_identity``).
        Also refuses (P1.2 box 4) any path the OPEN project's own
        payload declared as a dataset's ``source.path`` — see
        ``desktop_consent.is_declared_source`` — so a save/autosave/quick-
        save can never overwrite the raw file the project was built from,
        even if that path also happens to hold write consent. The write
        itself is temp-file-plus-``os.replace`` (same directory, so the
        replace is atomic on a normal filesystem) so a crash mid-write
        cannot leave a half-written ``.dwk`` at the real path — **and**,
        since P1.2 box 3's hardening, the temp file is ``flush``ed and
        ``fsync``ed BEFORE that replace, so a crash or power loss right
        after ``os.replace`` returns finds the new bytes durable on disk
        rather than whatever the filesystem's delayed allocation had
        buffered. Not guaranteed: durability of the containing directory's
        own metadata beyond a best-effort directory ``fsync`` (POSIX-only,
        swallowed on failure — see ``quantized.portable.publish``'s
        ``_fsync_directory_best_effort``), which
        only narrows that window further; it is never load-bearing for the
        prior file's survival, which the temp-file-only failure mode above
        already covers. ``content`` must pass ``parse_workspace_payload``
        or the write is refused before a temp file is even opened.

        **R1 lock-held write (I2 hardening, P1-1):** when `lock_token` is
        non-empty, the token is verified AND the temp-write-plus-`os.replace`
        below runs while STILL HOLDING the SAME exclusive OS lock every
        other lock mutation uses — see
        `quantized.desktop_project_lock_write.write_holding_token`. This
        closes the save TOCTOU a verify-then-release shape left open: a
        session that lost the lock between its last heartbeat and this save
        can no longer land its write in the gap, because there is no gap —
        another process's takeover/refresh/release on the same lock file
        blocks until this save has completed and released it. A verification
        failure (a token mismatch, an ABSENT lock file, or an unverifiable
        one) refuses with a DISTINCT error string (`"error": "lock lost"`)
        the frontend recognizes and surfaces as exactly that, rather than a
        generic write failure — an absent lock is refused here, not treated
        as "nothing to check, proceed" (that was the prior defect: a lock
        that had been released or replaced by someone else must never read
        as "still yours"). An EMPTY token skips verification and the lock
        entirely — the pre-I2, no lock-provider-wired legacy behavior — so a
        caller that never acquired a lock (or the browser/in-memory-only
        path) writes exactly as before, unlocked.

        ``content`` is page-authored: recorded so (``desktop_consent_sources``)."""
        try:
            resolved = os.path.realpath(path)
        except (OSError, ValueError) as exc:
            return {"ok": False, "error": str(exc)}
        if is_declared_source(resolved):
            # Box 4: refuse BEFORE any temp file exists, and before even
            # checking write consent — a path can hold write consent (a
            # user can pick their own raw source in the Save As dialog) and
            # still never be a legal write target while it is the open
            # project's own declared source. See `save_file_dialog`'s
            # matching refusal on the other bridge method that can reach
            # this same path.
            return {
                "ok": False,
                "error": "refusing to write — that path is a data source of the open project",
            }
        granted = consented_write_path(resolved)
        if granted is None:
            return {"ok": False, "error": "path not consented for writing"}
        payload, invalid = parse_workspace_payload(content)
        if payload is None:
            return {"ok": False, "error": f"refusing to write — {invalid}"}
        # The cached set above only knows natively OPENED projects; the payload's
        # own sources are refused too (`payload_declares_source`, #291 review).
        # `base_dir` (P1.7 PR 3) makes a packed project's `kind: "bundle"`
        # sources declared too, not just `kind: "path"` ones.
        if payload_declares_source(payload, resolved, base_dir=os.path.dirname(resolved)):
            return {
                "ok": False,
                "error": "refusing to write — that path is a data source of this workspace",
            }
        directory = os.path.dirname(granted) or "."

        def _replace() -> None:
            # R1 round-3 fix (F3): the cleanup is INSIDE `_replace` so that,
            # when `lock_token` is supplied, it runs WHILE `write_holding_token` holds the OS lock — a
            # second concurrent LOCKED save's own `_replace` cannot start
            # until this one has fully finished, so it can never sweep up THIS
            # save's still-open temp file. `cleanup_stray_write_temps`'s own age floor is the
            # belt-and-braces protection for the unlocked, no-token legacy
            # path directly below, which has no such serialization at all.
            #
            # The actual atomic write sequence (mkstemp/write/fsync/replace/
            # directory-fsync) is `quantized.portable.publish.
            # atomic_replace_file` (P1.7 PR 3) — extracted there once the
            # bundle publisher needed the exact same sequence for its own
            # project-file and manifest writes, so neither module duplicates
            # it and this one stays under the 500-line ceiling.
            identity.check_write(granted)  # under the lock: no gap before the replace
            cleanup_stray_write_temps(directory)
            record_page_project(granted, content, payload)
            data = atomic_replace_file(directory, granted, content, temp_prefix=WRITE_TEMP_PREFIX)
            identity.note_written(granted, data)

        try:
            if lock_token:
                result = lockwrite.write_holding_token(granted, lock_token, _replace)
                if isinstance(result, lockwrite.LockLost):
                    return {"ok": False, "error": "lock lost"}
            else:
                _replace()
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        return {"ok": True, "path": granted}

    # -- PR I2: filesystem project lock --------------------------------------

    def project_lock_acquire(self, path: str) -> dict[str, Any]:
        """Acquire (or observe) the cross-process lock for `path`. Requires
        write consent for `path` — locking a path this process could not
        even write to would let the lock bridge answer "does this arbitrary
        path exist" for anything, which is exactly the oracle
        `write_project_file` itself refuses to be."""
        granted = self._consented_write_or_none(path)
        if granted is None:
            return {"acquired": False, "error": "path not consented for writing"}
        ok, record = lockmod.acquire(granted, self._instance_id, now=time.time())
        self._remember(granted, ok, record)  # cache ONLY on an ok:True win — see `_remember`
        if not ok:
            identity.dialog_unused(granted)
        return _lock_result(record, outcome_key="acquired", outcome_value=ok)

    def project_lock_read(self, path: str) -> dict[str, Any]:
        """The lock record for `path`, with no side effect. Never feeds `_remember`:
        it may be another instance's. `writable: False` with a `reason` means ask
        before saving. An opened project may look too, without the token."""
        granted = self._consented_write_or_none(path)
        target = granted or consented_path(normalize_path(path) or "")
        if target is None:
            return {"record": None, "error": "path not consented for writing"}
        out = _lock_result(lockmod.read(target), outcome_key="acquired", outcome_value=None)
        if granted is None and out["record"]:
            out["record"]["token"] = ""
        reason = identity.save_state(target, quick=True) if granted else identity.NOT_SAVED_HERE
        return out if reason is None else {**out, "writable": False, "reason": reason}

    def project_lock_refresh(self, path: str, token: str) -> dict[str, Any]:
        """Heartbeat bump for a lock this instance believes it holds. A
        token mismatch (including "no lock file" / "unverifiable") reports
        `refreshed: False` — the caller must drop to read-only, never keep
        assuming it still writes.

        A `Contended` result (the lock is merely BUSY right now — see
        `desktop_project_lock.refresh`'s doc) is mapped to a "soft success"
        instead, ONLY when the cached record actually belongs to `token`
        AND the per-path consecutive-soft-success streak has budget left —
        see this module's "round-3 hardening" doc section for the full
        rationale; both are genuine single-writer safety gates, not just
        defensive style. `write_project_file`'s own re-verification at
        actual write time is what stays authoritative regardless."""
        granted = self._consented_write_or_none(path)
        if granted is None:
            return {"refreshed": False, "error": "path not consented for writing"}
        ok, record = lockmod.refresh(granted, token, now=time.time())
        if isinstance(record, lockmod.Contended):
            cached = self._last_known_lock_record.get(granted)
            streak = self._contended_streak.get(granted, 0)
            if (
                cached is not None
                and cached.token == token  # F1/F4: never echo a DIFFERENT token's record
                and streak < _MAX_CONSECUTIVE_CONTENDED_SOFT_SUCCESSES
            ):
                self._contended_streak[granted] = streak + 1
                result = _lock_result(cached, outcome_key="refreshed", outcome_value=True)
                result["contended"] = True  # additive diagnostic only — safe to ignore
                return result
            # No matching cached record, or the streak budget is spent —
            # fall through to the honest refusal (the frontend demotes).
            self._contended_streak.pop(granted, None)
            return _lock_result(record, outcome_key="refreshed", outcome_value=False)
        self._contended_streak.pop(granted, None)  # any non-contended outcome resets the streak
        self._remember(granted, ok, record)
        return _lock_result(record, outcome_key="refreshed", outcome_value=ok)

    def project_lock_takeover(self, path: str, expected_token: str) -> dict[str, Any]:
        """CAS takeover of a STALE lock. Refuses (rather than clobbering)
        when `expected_token` no longer matches what's on disk — someone
        else (the original holder's own heartbeat, or a third instance)
        already moved."""
        granted = self._consented_write_or_none(path)
        if granted is None:
            return {"acquired": False, "error": "path not consented for writing"}
        ok, record = lockmod.take_over(granted, expected_token, self._instance_id, now=time.time())
        self._remember(granted, ok, record)
        return _lock_result(record, outcome_key="acquired", outcome_value=ok)

    def project_lock_release(self, path: str, token: str) -> dict[str, Any]:
        """Release this instance's own lock. Never raises — a Windows
        delete-while-open failure (see `desktop_project_lock.release`'s doc)
        reports `released: False` with a reason instead."""
        granted = self._consented_write_or_none(path)
        if granted is None:
            return {"released": False, "error": "path not consented for writing"}
        released, reason = lockmod.release(granted, token)
        if released:
            self._last_known_lock_record.pop(granted, None)
            self._contended_streak.pop(granted, None)
            identity.dialog_unused(granted)
        out: dict[str, Any] = {"released": released}
        if reason is not None:
            out["error"] = reason
        return out

    def _consented_write_or_none(self, path: str) -> str | None:
        return consented_write_path(normalize_path(path) or "")

    def _remember(self, granted: str, ok: bool, record: object) -> None:
        """Cache `record` for `granted` ONLY when `ok` is `True` — i.e.
        ONLY when THIS call was a genuine SUCCESS FOR THIS INSTANCE
        (acquired/refreshed/took-over its OWN lock). Round-3 fix: the
        prior version cached on ANY `LockRecord`, including a REFUSAL's
        record (which belongs to whoever currently holds the lock — not
        necessarily this instance) — see this module's "round-3
        hardening" doc section for the token-laundering path that opened.
        A no-op for a refusal, `UnverifiableLock`, or `Contended`."""
        if ok and isinstance(record, lockmod.LockRecord):
            self._last_known_lock_record[granted] = record


def _lock_result(record: object, *, outcome_key: str, outcome_value: bool | None) -> dict[str, Any]:
    """Shared JSON shape for every lock bridge method above: the outcome
    under `outcome_key` (`None` for `project_lock_read`, which has no
    success/failure of its own — it only reports what's on disk), plus
    whatever record/reason is known. A `LockRecord` serializes to its
    fields; an `UnverifiableLock` OR a `Contended` (the OS lock is busy
    RIGHT NOW — see that class's doc) both serialize to
    `{"unverifiable": True, "error": ...}` — the SAME wire flag, since the
    frontend already treats it identically and conservatively either way
    ("cannot verify right now — read-only, never assume free"); the two
    are kept as DISTINCT Python types purely so this module and
    `desktop_project_lock.py` can reason about them precisely (e.g.
    `project_lock_refresh`'s bespoke "soft success" mapping for
    `Contended`, which intercepts it BEFORE it ever reaches this shared
    helper). Anything else serializes to `"record": None`."""
    out: dict[str, Any] = {outcome_key: outcome_value}
    if isinstance(record, lockmod.LockRecord):
        out["record"] = {
            "version": record.version,
            "token": record.token,
            "instanceId": record.instance_id,
            "hostname": record.hostname,
            "pid": record.pid,
            # The page reads these as epoch ms (lib/lockState.ts); the file holds seconds.
            "acquiredAt": record.acquired_at * 1000,
            "heartbeatAt": record.heartbeat_at * 1000,
        }
    elif isinstance(record, (lockmod.UnverifiableLock, lockmod.Contended)):
        out["record"] = None
        out["unverifiable"] = True
        out["error"] = record.reason
    else:
        out["record"] = None
    return out
