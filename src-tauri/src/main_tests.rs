use super::*;

#[test]
fn shell_mode_defaults_to_normal() {
    assert_eq!(shell_mode(&["Quantized.exe".to_string()]), Mode::Normal);
    assert_eq!(shell_mode::<String>(&[]), Mode::Normal);
}

#[test]
fn shell_mode_picks_up_calc_flag_anywhere_in_argv() {
    assert_eq!(
        shell_mode(&["Quantized.exe".to_string(), "--calc".to_string()]),
        Mode::Calc
    );
    assert_eq!(
        shell_mode(&["--calc".to_string(), "Quantized.exe".to_string()]),
        Mode::Calc
    );
}

#[test]
fn shell_mode_ignores_unrelated_flags() {
    assert_eq!(
        shell_mode(&["Quantized.exe".to_string(), "--no-browser".to_string()]),
        Mode::Normal
    );
}

#[test]
fn app_url_formats_default_and_fallback_ports() {
    assert_eq!(app_url(DEFAULT_PORT), "http://127.0.0.1:8000");
    assert_eq!(app_url(49321), "http://127.0.0.1:49321");
}

#[test]
fn port_is_free_false_while_a_listener_holds_it() {
    let held = std::net::TcpListener::bind(("127.0.0.1", 0)).expect("bind ephemeral");
    let port = held.local_addr().expect("local addr").port();
    assert!(!port_is_free(port));
    drop(held);
}

#[test]
fn pick_free_port_returns_a_bindable_port() {
    let port = pick_free_port().expect("an ephemeral port");
    // It must be a real free port, not just a number that differs.
    assert!(std::net::TcpListener::bind(("127.0.0.1", port)).is_ok());
}

#[test]
fn webview_url_normal_mode_is_untouched() {
    assert_eq!(
        webview_url(&app_url(DEFAULT_PORT), Mode::Normal),
        "http://127.0.0.1:8000"
    );
}

#[test]
fn webview_url_calc_mode_appends_view_query() {
    assert_eq!(
        webview_url(&app_url(DEFAULT_PORT), Mode::Calc),
        "http://127.0.0.1:8000/?view=calc"
    );
}

#[test]
fn webview_url_calc_mode_respects_trailing_slash() {
    assert_eq!(
        webview_url("http://127.0.0.1:8000/", Mode::Calc),
        "http://127.0.0.1:8000/?view=calc"
    );
}

#[test]
fn webview_url_calc_mode_extends_an_existing_query() {
    assert_eq!(
        webview_url("http://127.0.0.1:8000/?foo=bar", Mode::Calc),
        "http://127.0.0.1:8000/?foo=bar&view=calc"
    );
}

#[test]
fn launch_url_carries_the_token_in_both_modes() {
    let base = app_url(DEFAULT_PORT);
    assert_eq!(
        launch_url(&base, Mode::Normal, "ab12"),
        "http://127.0.0.1:8000/?token=ab12"
    );
    assert_eq!(
        launch_url(&base, Mode::Calc, "ab12"),
        "http://127.0.0.1:8000/?view=calc&token=ab12"
    );
}

#[test]
fn api_tokens_are_long_hex_and_fresh() {
    let a = new_api_token().expect("token");
    let b = new_api_token().expect("token");
    assert_eq!(a.len(), 64);
    assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
    assert_ne!(a, b);
}

#[test]
fn health_body_accepts_our_own_identified_server() {
    assert!(health_body_ok(
        "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\n\r\n\
         {\"status\":\"ok\",\"app\":\"quantized\",\"version\":\"0.16.0\"}"
    ));
}

#[test]
fn health_body_rejects_a_sibling_app_answering_status_ok() {
    // fermiviewer's /api/health on the same default port — the exact
    // payload that used to be adopted as "ours" and navigated the
    // Quantized window into the EM app (owner report 2026-08-05).
    assert!(!health_body_ok(
        "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\n\r\n\
         {\"status\":\"ok\",\"version\":\"1.2.0\"}"
    ));
}

#[test]
fn health_body_rejects_non_200() {
    assert!(!health_body_ok(
        "HTTP/1.1 404 Not Found\r\n\r\n{\"status\":\"ok\",\"app\":\"quantized\"}"
    ));
}
