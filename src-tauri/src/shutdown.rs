// Stopping the server without holding the UI thread while a window is still
// shown. On GTK, hiding a window is only queued until the event loop next
// runs, so a stop on the UI thread leaves the window on screen and frozen for
// as long as it takes. A quit therefore stops the server on another thread and
// exits from there; every other exit path waits here until no server is left.

use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::{Mutex, MutexGuard, TryLockError};
use std::thread::JoinHandle;

enum Slot<S> {
    Running(S),
    Stopping(JoinHandle<()>),
    Stopped,
}

/// What `begin` found.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Begin {
    /// This call started the stop; its `done` will run.
    Started,
    /// An earlier `begin` is stopping it, and that call's `done` will run.
    AlreadyStopping,
    /// There is no server left.
    Stopped,
}

/// The one server this shell started.
pub struct Shutdown<S>(Mutex<Slot<S>>);

impl<S: Send + 'static> Shutdown<S> {
    pub fn new(server: S) -> Self {
        Shutdown(Mutex::new(Slot::Running(server)))
    }

    fn slot(&self) -> MutexGuard<'_, Slot<S>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Whether no stop has begun. Never blocks, so the UI thread may ask
    /// while `finish` holds the lock: a held lock reads as stopping.
    pub fn is_running(&self) -> bool {
        match self.0.try_lock() {
            Ok(slot) => matches!(*slot, Slot::Running(_)),
            Err(TryLockError::Poisoned(e)) => matches!(*e.into_inner(), Slot::Running(_)),
            Err(TryLockError::WouldBlock) => false,
        }
    }

    /// Stop on a new thread, then run `done` there (also if `stop` panics).
    /// Returns at once.
    pub fn begin(
        &self,
        stop: impl FnOnce(S) + Send + 'static,
        done: impl FnOnce() + Send + 'static,
    ) -> Begin {
        let mut slot = self.slot();
        match std::mem::replace(&mut *slot, Slot::Stopped) {
            Slot::Running(server) => {
                *slot = Slot::Stopping(std::thread::spawn(move || {
                    let _ = catch_unwind(AssertUnwindSafe(|| stop(server)));
                    done();
                }));
                Begin::Started
            }
            stopping @ Slot::Stopping(_) => {
                *slot = stopping;
                Begin::AlreadyStopping
            }
            Slot::Stopped => Begin::Stopped,
        }
    }

    /// Return only once the server is gone: stop it here, or wait for the
    /// thread already stopping it. The lock is held throughout, so a second
    /// caller waits too. Never call this from `done`.
    pub fn finish(&self, stop: impl FnOnce(S)) {
        let mut slot = self.slot();
        match std::mem::replace(&mut *slot, Slot::Stopped) {
            Slot::Running(server) => stop(server),
            Slot::Stopping(thread) => {
                let _ = thread.join();
            }
            Slot::Stopped => {}
        }
    }
}

#[cfg(test)]
#[path = "shutdown_tests.rs"]
mod tests;
