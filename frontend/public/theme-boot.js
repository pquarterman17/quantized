/* Pre-boot theme (UX-G1): set data-theme BEFORE first paint so a light-OS user
   does not see a dark flash. Same-origin file, not inline, because the CSP is
   script-src 'self'. Mirrors store/prefs.ts loadPrefs: the stored `themeMode`
   (else legacy `theme`) wins; "system" / nothing stored follows the OS. */
(function () {
  try {
    var mode = "system";
    try {
      var p = JSON.parse(localStorage.getItem("qz.prefs") || "{}");
      if (p.themeMode === "dark" || p.themeMode === "light" || p.themeMode === "system") mode = p.themeMode;
      else if (p.theme === "dark" || p.theme === "light") mode = p.theme;
    } catch {}
    var theme = mode;
    if (mode === "system") {
      theme = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    document.documentElement.setAttribute("data-theme", theme);
  } catch {}
})();

/* Early file drop (BUG-049). The window's drop handler is a lazy chunk; until it
   listens, the browser would open a dropped file in place of the app. From first
   paint, cancel that default for drags that carry files, keep a file dropped
   early, and drop it again once a handler answers. Only trusted events are
   acted on: a script-made event has no browser default, so the probe and the
   hand-over below never come back here. Drags without files are left alone. */
(function () {
  var held = [];
  var timer = 0;
  var tries = 0;
  // The /convert page listens only on its drop zone.
  function target() {
    return document.querySelector(".qzk-qc-drop") || document.body;
  }
  function send(type, files) {
    var dt = new DataTransfer();
    files.forEach(function (f) {
      dt.items.add(f);
    });
    return !target().dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }
  // True when something takes a file drag, i.e. a real handler is listening.
  function listening() {
    return send("dragover", [new File([], "probe")]);
  }
  function stop() {
    clearInterval(timer);
    timer = 0;
    held = [];
  }
  function deliver() {
    if (listening()) {
      var files = held;
      stop();
      send("drop", files);
    } else if (++tries > 600) stop(); // a minute: too late to still be expected
  }
  function guard(e) {
    var dt = e.dataTransfer;
    // Already taken by an app handler, or a file input's own drop.
    if (!e.isTrusted || e.defaultPrevented || !dt || e.target.type === "file") return;
    if (Array.prototype.indexOf.call(dt.types, "Files") < 0) return;
    e.preventDefault();
    if (e.type !== "drop") {
      dt.dropEffect = "copy";
      return;
    }
    var files = Array.prototype.slice.call(dt.files); // dt is emptied after the event
    if (!files.length || listening()) return; // a handler is up and this spot is not its own
    held = held.concat(files);
    tries = 0;
    if (!timer) timer = setInterval(deliver, 100);
  }
  // On window, bubbling: every handler in the page has had its turn first.
  ["dragenter", "dragover", "drop"].forEach(function (type) {
    window.addEventListener(type, guard);
  });
})();
