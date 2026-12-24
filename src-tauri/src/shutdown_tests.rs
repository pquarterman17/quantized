use super::*;

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Arc;
use std::time::Duration;

const LONG: Duration = Duration::from_secs(5);

/// A server whose stop blocks until the test lets it go, and says when.
struct Held {
    started: Sender<()>,
    release: Receiver<()>,
    stopped: Arc<AtomicUsize>,
}

impl Held {
    fn stop(self) {
        let _ = self.started.send(());
        let _ = self.release.recv_timeout(LONG);
        self.stopped.fetch_add(1, Ordering::SeqCst);
    }
}

type Handles = (
    Arc<Shutdown<Held>>,
    Receiver<()>,
    Sender<()>,
    Arc<AtomicUsize>,
);

fn held() -> Handles {
    let (started, on_started) = channel();
    let (release, on_release) = channel();
    let stopped = Arc::new(AtomicUsize::new(0));
    let server = Held {
        started,
        release: on_release,
        stopped: stopped.clone(),
    };
    (
        Arc::new(Shutdown::new(server)),
        on_started,
        release,
        stopped,
    )
}

#[test]
fn begin_returns_while_the_server_is_still_stopping_and_done_comes_after() {
    let (shutdown, started, release, stopped) = held();
    let (done, on_done) = channel();
    let seen = stopped.clone();
    assert_eq!(
        shutdown.begin(Held::stop, move || {
            let _ = done.send(seen.load(Ordering::SeqCst));
        }),
        Begin::Started
    );
    // The stop is running and has not been released: the caller is not held.
    started.recv_timeout(LONG).unwrap();
    assert_eq!(stopped.load(Ordering::SeqCst), 0);
    assert!(on_done.try_recv().is_err());
    release.send(()).unwrap();
    assert_eq!(on_done.recv_timeout(LONG), Ok(1));
}

#[test]
fn an_exit_during_a_stop_waits_for_it() {
    let (shutdown, started, release, stopped) = held();
    shutdown.begin(Held::stop, || {});
    started.recv_timeout(LONG).unwrap();
    let (returned, on_returned) = channel();
    let exiting = shutdown.clone();
    let seen = stopped.clone();
    std::thread::spawn(move || {
        exiting.finish(|_| panic!("the server was already being stopped"));
        let _ = returned.send(seen.load(Ordering::SeqCst));
    });
    assert!(on_returned
        .recv_timeout(Duration::from_millis(200))
        .is_err());
    release.send(()).unwrap();
    assert_eq!(on_returned.recv_timeout(LONG), Ok(1));
}

#[test]
fn an_exit_with_the_server_running_stops_it_before_returning_and_only_once() {
    let (shutdown, _started, release, stopped) = held();
    release.send(()).unwrap();
    shutdown.finish(Held::stop);
    assert_eq!(stopped.load(Ordering::SeqCst), 1);
    shutdown.finish(|_| panic!("stopped twice"));
    assert_eq!(
        shutdown.begin(
            |_| panic!("stopped twice"),
            || panic!("nothing was started")
        ),
        Begin::Stopped
    );
}

#[test]
fn a_second_quit_does_not_stop_or_exit_again() {
    let (shutdown, started, release, stopped) = held();
    let (done, on_done) = channel();
    shutdown.begin(Held::stop, move || {
        let _ = done.send(());
    });
    started.recv_timeout(LONG).unwrap();
    assert_eq!(
        shutdown.begin(|_| panic!("stopped twice"), || panic!("exited twice")),
        Begin::AlreadyStopping
    );
    release.send(()).unwrap();
    on_done.recv_timeout(LONG).unwrap();
    shutdown.finish(|_| panic!("stopped twice"));
    assert_eq!(stopped.load(Ordering::SeqCst), 1);
}

#[test]
fn the_app_still_exits_if_stopping_panics() {
    let shutdown = Shutdown::new(());
    let (done, on_done) = channel();
    shutdown.begin(
        |()| panic!("stop failed"),
        move || {
            let _ = done.send(());
        },
    );
    assert_eq!(on_done.recv_timeout(LONG), Ok(()));
}

#[test]
fn it_reads_as_running_only_until_a_stop_begins() {
    let (shutdown, started, release, _stopped) = held();
    assert!(shutdown.is_running());
    shutdown.begin(Held::stop, || {});
    assert!(!shutdown.is_running());
    started.recv_timeout(LONG).unwrap();
    release.send(()).unwrap();
    shutdown.finish(|_| panic!("stopped twice"));
    assert!(!shutdown.is_running());
}

#[test]
fn asking_during_an_exit_stop_answers_without_waiting() {
    let (shutdown, started, release, _stopped) = held();
    let exiting = shutdown.clone();
    let thread = std::thread::spawn(move || exiting.finish(Held::stop));
    // `finish` holds the lock here: the answer must not wait for it.
    started.recv_timeout(LONG).unwrap();
    assert!(!shutdown.is_running());
    release.send(()).unwrap();
    thread.join().unwrap();
    assert!(!shutdown.is_running());
}
