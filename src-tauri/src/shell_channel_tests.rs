use std::io::Cursor;

use serde_json::Value;

use super::*;

/// Shared with tests/test_shell_channel_protocol.py.
const FIXTURE: &str = include_str!("../../tests/fixtures/shell_channel_protocol.jsonl");
const HERE: &str = if cfg!(windows) { "windows" } else { "posix" };

fn cases(kind: &str) -> Vec<Value> {
    let found: Vec<Value> = FIXTURE
        .lines()
        .map(|l| serde_json::from_str::<Value>(l).expect("fixture line is JSON"))
        .filter(|c| c["case"] == kind)
        .collect();
    assert!(!found.is_empty(), "no {kind} case in the fixture");
    found
}

fn line_of(case: &Value) -> &[u8] {
    case["line"].as_str().expect("a line").as_bytes()
}

#[test]
fn the_line_limit_and_shutdown_match_the_server() {
    assert_eq!(cases("limit")[0]["max_line_bytes"], MAX_LINE_BYTES);
    let shutdown = &cases("shutdown")[0];
    assert_eq!(SHUTDOWN_LINE, [line_of(shutdown), b"\n"].concat());
}

#[test]
fn server_requests_parse() {
    for case in cases("request") {
        let Some(Incoming::Dialog(got)) = parse_line(line_of(&case)) else {
            panic!("not a dialog: {case}");
        };
        let mut want = case["want"].clone();
        want["id"] = 1.into();
        assert_eq!(got, serde_json::from_value(want).unwrap());
    }
}

#[test]
fn replies_encode_to_the_servers_lines() {
    for case in cases("reply") {
        if case["platform"].as_str().is_some_and(|p| p != HERE) {
            continue;
        }
        let reply = match case["error"].as_str() {
            Some(error) => Reply::Failed {
                id: 7,
                error: error.into(),
            },
            None => {
                let paths: Option<Vec<PathBuf>> =
                    serde_json::from_value(case["paths"].clone()).unwrap();
                reply_for(7, paths)
            }
        };
        assert_eq!(encode_reply(&reply), [line_of(&case), b"\n"].concat());
    }
}

#[test]
fn junk_and_unknown_ops_are_ignored() {
    for case in cases("shell_ignores") {
        assert_eq!(parse_line(line_of(&case)), None, "{case}");
    }
    assert_eq!(parse_line(b"\xff\xfe"), None);
    assert_eq!(parse_line(&b"[".repeat(100_000)), None);
}

#[test]
fn a_dialog_request_it_cannot_read_is_still_answered() {
    let line = br#"{"id": 3, "op": "dialog", "kind": "colour"}"#;
    assert_eq!(parse_line(line), Some(Incoming::Invalid { id: 3 }));
}

#[test]
fn over_long_lines_are_dropped_and_reading_goes_on() {
    let input = b"ok\n0123456789\n12345678\n123456789\nlast\npartial";
    // A tiny buffer, so lines arrive in pieces.
    let reader = BufReader::with_capacity(3, Cursor::new(input));
    let mut lines = Vec::new();
    read_lines(reader, 8, |l| lines.push(l.to_vec()));
    assert_eq!(lines, [&b"ok"[..], b"12345678", b"last"]);
}

#[test]
fn a_reply_the_server_would_drop_becomes_an_error() {
    let reply = Reply::Chosen {
        id: 4,
        paths: Some(vec!["x".repeat(MAX_LINE_BYTES)]),
    };
    let line = encode_reply(&reply);
    let value: Value = serde_json::from_slice(&line).unwrap();
    assert_eq!(value["id"], 4);
    assert!(value["error"].is_string());
}

fn absolute(name: &str) -> PathBuf {
    PathBuf::from(if cfg!(windows) { "C:\\" } else { "/" }).join(name)
}

#[cfg(unix)]
fn not_unicode() -> PathBuf {
    use std::os::unix::ffi::OsStringExt;
    absolute("").join(std::ffi::OsString::from_vec(vec![b'a', 0xff]))
}

#[cfg(windows)]
fn not_unicode() -> PathBuf {
    use std::os::windows::ffi::OsStringExt;
    absolute("").join(std::ffi::OsString::from_wide(&[0x61, 0xd800]))
}

#[test]
fn a_path_that_is_not_unicode_or_absolute_fails_the_reply() {
    for bad in [not_unicode(), PathBuf::from("relative.csv")] {
        let reply = reply_for(1, Some(vec![absolute("good.csv"), bad]));
        assert!(matches!(reply, Reply::Failed { id: 1, .. }), "{reply:?}");
    }
    assert_eq!(
        reply_for(1, Some(Vec::new())),
        Reply::Chosen { id: 1, paths: None }
    );
}

fn filter(name: &str, extensions: &[&str]) -> Filter {
    Filter {
        name: name.into(),
        extensions: extensions.iter().map(|e| e.to_string()).collect(),
    }
}

#[test]
fn filters_keep_any_file_reachable_on_every_os() {
    let typed = filter("Workspaces", &["dwk", "json"]);
    let any = filter("All files", &["*"]);
    let both = [typed.clone(), any.clone()];
    for os in [Os::Linux, Os::Windows] {
        assert_eq!(dialog_filters(Kind::Open, &both, os), both);
        assert_eq!(dialog_filters(Kind::Save, &both, os), both);
        // A catch-all is never first (Windows takes a default extension).
        let reversed = [any.clone(), typed.clone()];
        assert_eq!(dialog_filters(Kind::Open, &reversed, os), both);
        let mixed = [filter("Data", &["csv", "*"])];
        let want: Vec<Filter> = if os == Os::Windows {
            vec![]
        } else {
            vec![filter("Data", &["*"])]
        };
        assert_eq!(dialog_filters(Kind::Open, &mixed, os), want);
    }
    assert_eq!(dialog_filters(Kind::Open, &both, Os::Mac), []);
    assert_eq!(
        dialog_filters(Kind::Save, &both, Os::Mac),
        std::slice::from_ref(&typed)
    );
    let typed_only = std::slice::from_ref(&typed);
    assert_eq!(dialog_filters(Kind::Open, typed_only, Os::Mac), typed_only);
    assert_eq!(dialog_filters(Kind::Folder, &both, Os::Linux), []);
}

#[test]
fn requests_are_answered_in_turn_through_failures() {
    let (requests, queue) = channel();
    let mut input = Vec::new();
    for case in cases("request") {
        input.extend_from_slice(line_of(&case));
        input.extend_from_slice(b"\nnoise\n");
    }
    input.extend_from_slice(b"{\"id\": 9, \"op\": \"dialog\"}\n");
    pump(Cursor::new(input), requests, |_| {});
    let mut sent = Vec::new();
    serve(
        queue,
        |request| match request.kind {
            Kind::Open => Ok(None),
            Kind::Save => Err("no".into()),
            Kind::Folder => panic!("the app is exiting"),
        },
        |line| sent.extend_from_slice(line),
    );
    assert_eq!(
        String::from_utf8(sent).unwrap(),
        "{\"id\":1,\"paths\":null}\n\
         {\"id\":1,\"error\":\"no\"}\n\
         {\"id\":1,\"error\":\"the file dialog failed\"}\n\
         {\"id\":9,\"error\":\"the shell did not understand the dialog request\"}\n"
    );
}

#[test]
fn stopping_asks_then_waits_then_kills() {
    let grace = SHUTDOWN_GRACE;
    let late = grace + Duration::from_millis(1);
    let short = Duration::from_secs(1);
    assert_eq!(
        stop_step(false, false, Duration::ZERO, grace),
        StopStep::Ask
    );
    assert_eq!(stop_step(true, false, short, grace), StopStep::Wait);
    assert_eq!(stop_step(true, false, grace, grace), StopStep::Kill);
    assert_eq!(stop_step(true, false, late, grace), StopStep::Kill);
    assert_eq!(stop_step(true, true, short, grace), StopStep::Done);
    // Already gone: nothing is written and nothing is killed.
    assert_eq!(stop_step(false, true, late, grace), StopStep::Done);
}

/// A real child that never reads its stdin is killed after the grace period.
#[cfg(unix)]
#[test]
fn a_server_that_ignores_the_request_is_killed() {
    let mut child = std::process::Command::new("sleep")
        .arg("60")
        .stdin(std::process::Stdio::piped())
        .spawn()
        .expect("sleep");
    let stdin: Pipe = Arc::new(Mutex::new(child.stdin.take()));
    let started = Instant::now();
    Sidecar { child, stdin }.stop(Duration::from_millis(200));
    assert!(started.elapsed() >= Duration::from_millis(200));
    assert!(started.elapsed() < Duration::from_secs(30));
}

#[test]
fn close_guard_notices_parse() {
    for case in cases("notice") {
        let want: Notice = serde_json::from_value(case["want"].clone()).unwrap();
        assert_eq!(
            parse_line(line_of(&case)),
            Some(Incoming::Notice(want)),
            "{case}"
        );
    }
}

#[test]
fn notices_are_delivered_past_the_dialog_queue_and_eof_is_reported() {
    let (requests, queue) = channel();
    let mut input = Vec::new();
    for case in cases("notice") {
        input.extend_from_slice(line_of(&case));
        input.push(b'\n');
    }
    let seen = std::cell::RefCell::new(Vec::new());
    pump(Cursor::new(input), requests, |n| seen.borrow_mut().push(n));
    assert_eq!(
        seen.into_inner(),
        [
            Notice::Guard { armed: true },
            Notice::Guard { armed: false },
            Notice::Ack,
            Notice::Decision {
                close: true,
                seq: Some(2),
            },
            Notice::Decision {
                close: false,
                seq: Some(1),
            },
            Notice::Gone,
        ]
    );
    assert!(queue.try_recv().is_err());
}

#[test]
fn a_decision_without_a_number_parses_as_unnumbered() {
    // The guard refuses it (close_guard.rs); it is not junk on the wire.
    assert_eq!(
        parse_line(br#"{"op": "close_decision", "close": true}"#),
        Some(Incoming::Notice(Notice::Decision {
            close: true,
            seq: None,
        }))
    );
}
