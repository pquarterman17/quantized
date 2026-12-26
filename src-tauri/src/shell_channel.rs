// The shell's end of the sidecar's private pipes (`--shell-channel stdio`):
// the server asks for a native file dialog on its stdout, a person answers it,
// and the reply goes back on its stdin. The server also forwards the page's
// close-guard notices (close_guard.rs), which get no reply. The wire protocol is defined by the
// docstring of src/quantized/desktop_shell_channel.py; both sides are tested
// against tests/fixtures/shell_channel_protocol.jsonl. The page never sees any
// of this and gets no Tauri IPC (plans/TAURI_NATIVE_BRIDGE_PLAN.md).
//
// Nothing here logs a line read from the sidecar: they carry file paths.

use std::io::{BufRead, BufReader, Write};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::PathBuf;
use std::process::{Child, ChildStdin};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::popout::MAIN_LABEL;

/// Same as `MAX_LINE_BYTES` in the Python module (newline not counted).
pub const MAX_LINE_BYTES: usize = 8 * 1024 * 1024;
pub const SHUTDOWN_LINE: &[u8] = b"{\"op\":\"shutdown\"}\n";
/// The server cancels a running pack and drains requests; its own watchdog
/// ends it after 5 s.
pub const SHUTDOWN_GRACE: Duration = Duration::from_secs(6);

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Open,
    Save,
    Folder,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub struct Filter {
    pub name: String,
    pub extensions: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub struct DialogRequest {
    pub id: u64,
    pub kind: Kind,
    pub title: String,
    pub directory: String,
    pub multiple: bool,
    pub filename: String,
    pub filters: Vec<Filter>,
}

/// What the server tells the shell about the page's close guard. No reply.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(tag = "op")]
pub enum Notice {
    #[serde(rename = "close_guard")]
    Guard { armed: bool },
    #[serde(rename = "close_ack")]
    Ack,
    /// `seq`: the close request the page is answering. One that is not a
    /// number makes the line junk; one that is absent is refused by the guard.
    #[serde(rename = "close_decision")]
    Decision {
        close: bool,
        #[serde(default)]
        seq: Option<u64>,
    },
    /// Not on the wire: the pipe ended, so there is no page to ask.
    #[serde(skip)]
    Gone,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Incoming {
    Notice(Notice),
    Dialog(DialogRequest),
    /// A dialog request with a usable id that is otherwise not understood: it
    /// gets an error reply, because the server waits for one without limit.
    Invalid {
        id: u64,
    },
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum Reply {
    /// `paths: None` is a cancelled dialog.
    Chosen {
        id: u64,
        paths: Option<Vec<String>>,
    },
    Failed {
        id: u64,
        error: String,
    },
}

/// One line (without its newline) from the sidecar. Junk, unknown ops and
/// over-long lines are `None`.
pub fn parse_line(line: &[u8]) -> Option<Incoming> {
    if line.len() > MAX_LINE_BYTES {
        return None;
    }
    let value: serde_json::Value = serde_json::from_slice(line).ok()?;
    if value.get("op")?.as_str()? != "dialog" {
        return serde_json::from_value(value).ok().map(Incoming::Notice);
    }
    let id = value.get("id")?.as_u64()?;
    Some(match serde_json::from_value(value) {
        Ok(request) => Incoming::Dialog(request),
        Err(_) => Incoming::Invalid { id },
    })
}

/// The reply as one newline-terminated line. A reply too long for the server
/// (which would drop it and wait for ever) becomes an error reply.
pub fn encode_reply(reply: &Reply) -> Vec<u8> {
    let encode = |r: &Reply| serde_json::to_vec(r).expect("strings and integers serialize");
    let mut line = encode(reply);
    if line.len() > MAX_LINE_BYTES {
        let (Reply::Chosen { id, .. } | Reply::Failed { id, .. }) = *reply;
        line = encode(&Reply::Failed {
            id,
            error: "the selection is too large to return".into(),
        });
    }
    line.push(b'\n');
    line
}

/// The reply for what a dialog returned (`None` = cancelled). A path that is
/// not valid Unicode, or not absolute, fails the whole reply: a lossy string
/// could name a different file.
pub fn reply_for(id: u64, chosen: Option<Vec<PathBuf>>) -> Reply {
    let failed = |error: &str| Reply::Failed {
        id,
        error: error.into(),
    };
    let chosen = chosen.unwrap_or_default();
    let mut paths = Vec::with_capacity(chosen.len());
    for path in &chosen {
        if !path.is_absolute() {
            return failed("the dialog returned a path that is not absolute");
        }
        let Some(text) = path.to_str() else {
            return failed("the chosen file name is not valid Unicode");
        };
        paths.push(text.to_string());
    }
    Reply::Chosen {
        id,
        paths: (!paths.is_empty()).then_some(paths),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Os {
    Windows,
    Mac,
    Linux,
}

impl Os {
    pub fn current() -> Self {
        if cfg!(target_os = "windows") {
            Os::Windows
        } else if cfg!(target_os = "macos") {
            Os::Mac
        } else {
            Os::Linux
        }
    }
}

/// The protocol's filters as what to hand `tauri-plugin-dialog` (rfd 0.18) so
/// that `"*"` really means any file, extensionless ones included:
///
/// - Linux (GTK3): `"*"` becomes the glob `*`, which matches every name.
/// - Windows: `"*"` becomes `*.*`, which matches every name. rfd also makes
///   the first extension of the first filter the dialog's default extension,
///   so a catch-all never goes first; with no filters rfd shows "All Files".
/// - macOS: there is no wildcard type. The open panel merges all filters into
///   one allow list, so a catch-all means passing no filters at all. The save
///   panel drops the catch-all and keeps the typed formats.
///
/// A filter that mixes `"*"` with extensions is just the catch-all.
pub fn dialog_filters(kind: Kind, filters: &[Filter], os: Os) -> Vec<Filter> {
    if kind == Kind::Folder {
        return Vec::new();
    }
    let is_any = |f: &Filter| f.extensions.iter().any(|e| e == "*");
    if os == Os::Mac && kind == Kind::Open && filters.iter().any(is_any) {
        return Vec::new();
    }
    let (any, mut typed): (Vec<Filter>, Vec<Filter>) = filters
        .iter()
        .filter(|f| !f.extensions.is_empty())
        .cloned()
        .partition(is_any);
    if os != Os::Mac && !(os == Os::Windows && typed.is_empty()) {
        typed.extend(any.into_iter().map(|f| Filter {
            extensions: vec!["*".into()],
            ..f
        }));
    }
    typed
}

/// Shows the dialog and blocks until it is answered. Call off the UI thread
/// only: the plugin runs the dialog on it.
fn show_dialog(app: &AppHandle, request: &DialogRequest) -> Result<Option<Vec<PathBuf>>, String> {
    let mut dialog = app.dialog().file().set_title(&request.title);
    if let Some(window) = app.get_webview_window(MAIN_LABEL) {
        dialog = dialog.set_parent(&window);
    }
    if !request.directory.is_empty() {
        dialog = dialog.set_directory(&request.directory);
    }
    if request.kind == Kind::Save && !request.filename.is_empty() {
        dialog = dialog.set_file_name(&request.filename);
    }
    for filter in dialog_filters(request.kind, &request.filters, Os::current()) {
        let extensions: Vec<&str> = filter.extensions.iter().map(String::as_str).collect();
        dialog = dialog.add_filter(&filter.name, &extensions);
    }
    let chosen: Option<Vec<FilePath>> = match request.kind {
        Kind::Folder => dialog.blocking_pick_folder().map(|p| vec![p]),
        Kind::Save => dialog.blocking_save_file().map(|p| vec![p]),
        Kind::Open if request.multiple => dialog.blocking_pick_files(),
        Kind::Open => dialog.blocking_pick_file().map(|p| vec![p]),
    };
    chosen
        .map(|paths| {
            paths
                .into_iter()
                .map(|p| p.into_path().map_err(|e| e.to_string()))
                .collect()
        })
        .transpose()
}

/// Read newline-terminated lines until end of file or a read error, dropping
/// any longer than `max` without ever holding more than that.
fn read_lines(mut reader: impl BufRead, max: usize, mut on_line: impl FnMut(&[u8])) {
    let mut line = Vec::new();
    let mut oversized = false;
    loop {
        let chunk = match reader.fill_buf() {
            Ok([]) => return,
            Ok(chunk) => chunk,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => return,
        };
        let newline = chunk.iter().position(|&b| b == b'\n');
        let part = &chunk[..newline.unwrap_or(chunk.len())];
        if !oversized && line.len() + part.len() <= max {
            line.extend_from_slice(part);
        } else {
            oversized = true;
            line.clear();
        }
        let used = newline.map_or(chunk.len(), |i| i + 1);
        reader.consume(used);
        if newline.is_some() {
            if !oversized {
                on_line(&line);
            }
            line.clear();
            oversized = false;
        }
    }
}

/// Answer requests one at a time until the queue closes. A dialog that panics
/// (the plugin does when the app is already exiting) is an error reply.
fn serve(
    requests: Receiver<Incoming>,
    show: impl Fn(&DialogRequest) -> Result<Option<Vec<PathBuf>>, String>,
    mut send: impl FnMut(&[u8]),
) {
    for incoming in requests {
        let reply = match incoming {
            Incoming::Notice(_) => continue, // `pump` keeps these
            Incoming::Invalid { id } => Reply::Failed {
                id,
                error: "the shell did not understand the dialog request".into(),
            },
            Incoming::Dialog(request) => {
                let id = request.id;
                match catch_unwind(AssertUnwindSafe(|| show(&request))) {
                    Ok(Ok(chosen)) => reply_for(id, chosen),
                    Ok(Err(error)) => Reply::Failed { id, error },
                    Err(_) => Reply::Failed {
                        id,
                        error: "the file dialog failed".into(),
                    },
                }
            }
        };
        send(&encode_reply(&reply));
    }
}

/// Drain the server's stdout. Notices are delivered here, not queued behind a
/// dialog that may be on screen (the close question's own Save As).
fn pump(reader: impl BufRead, requests: Sender<Incoming>, on_notice: impl Fn(Notice)) {
    read_lines(reader, MAX_LINE_BYTES, |line| match parse_line(line) {
        Some(Incoming::Notice(notice)) => on_notice(notice),
        // A dead dialog thread must not stop the draining.
        Some(incoming) => {
            let _ = requests.send(incoming);
        }
        None => {}
    });
    on_notice(Notice::Gone);
}

type Pipe = Arc<Mutex<Option<ChildStdin>>>;

/// Write to the sidecar; a no-op once the pipe has been closed.
fn write_pipe(pipe: &Pipe, line: &[u8]) {
    if let Ok(mut guard) = pipe.lock() {
        if let Some(stdin) = guard.as_mut() {
            let _ = stdin.write_all(line).and_then(|()| stdin.flush());
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum StopStep {
    Ask,
    Wait,
    Kill,
    Done,
}

/// What to do next while stopping the sidecar.
pub fn stop_step(asked: bool, exited: bool, waited: Duration, grace: Duration) -> StopStep {
    match (exited, asked) {
        (true, _) => StopStep::Done,
        (false, false) => StopStep::Ask,
        (false, true) if waited < grace => StopStep::Wait,
        (false, true) => StopStep::Kill,
    }
}

/// The running server and the pipe to it.
pub struct Sidecar {
    child: Child,
    stdin: Pipe,
}

impl Sidecar {
    /// Take over a child spawned with stdin and stdout piped: one thread
    /// drains stdout for as long as the child lives (a full pipe would block
    /// it), another shows the dialogs.
    pub fn attach(
        app: AppHandle,
        mut child: Child,
        on_notice: impl Fn(Notice) + Send + 'static,
    ) -> Self {
        let stdin: Pipe = Arc::new(Mutex::new(child.stdin.take()));
        let (requests, queue) = channel();
        if let Some(stdout) = child.stdout.take() {
            std::thread::spawn(move || pump(BufReader::new(stdout), requests, on_notice));
        }
        let replies = stdin.clone();
        std::thread::spawn(move || {
            serve(
                queue,
                |request| show_dialog(&app, request),
                |line| write_pipe(&replies, line),
            )
        });
        Sidecar { child, stdin }
    }

    /// Ask the server to shut down, wait up to `grace`, then kill it.
    pub fn stop(mut self, grace: Duration) {
        let started = Instant::now();
        let mut asked = false;
        loop {
            let exited = matches!(self.child.try_wait(), Ok(Some(_)));
            match stop_step(asked, exited, started.elapsed(), grace) {
                StopStep::Ask => {
                    // Off this thread: a server that stopped reading must not
                    // block the wait. Dropping stdin is the EOF backstop.
                    let pipe = self.stdin.clone();
                    std::thread::spawn(move || {
                        write_pipe(&pipe, SHUTDOWN_LINE);
                        if let Ok(mut guard) = pipe.lock() {
                            guard.take();
                        }
                    });
                    asked = true;
                }
                StopStep::Wait => std::thread::sleep(Duration::from_millis(50)),
                StopStep::Kill => {
                    let _ = self.child.kill();
                    let _ = self.child.wait();
                    return;
                }
                StopStep::Done => return,
            }
        }
    }
}

#[cfg(test)]
#[path = "shell_channel_tests.rs"]
mod tests;
