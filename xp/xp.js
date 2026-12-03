/* Joymen Rebello's portfolio, desktop edition.
   One state machine drives the intro (boot -> sign-in -> welcome -> desktop), the Career.pps
   dialog and slideshow; a small window manager runs the desktop. html[data-state] tells the CSS
   which overlay to show. Every delay goes through after(), which honours pause reasons (a hidden
   tab, a phone held upright) and window.XP_TIME_SCALE (used by the checks in site-tools/). */
(function () {
  "use strict";

  var doc = document, root = doc.documentElement;
  var SCALE = typeof window.XP_TIME_SCALE === "number" ? window.XP_TIME_SCALE : 1;
  var REDUCED = window.XP_REDUCED_MOTION === true ||
    (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (REDUCED) root.classList.add("reduce-motion");

  function $(sel, el) { return (el || doc).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(sel)); }
  function emit(name, detail) { doc.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); }

  var XP = window.XP = {};
  XP.navigate = function (url) { window.location.href = url; };

  /* ---------- pausable timers ---------- */
  var pauses = {}, pauseCount = 0, seq = 0, timers = {};

  function arm(t) {
    t.t0 = performance.now();
    t.h = setTimeout(function () { delete timers[t.id]; t.fn(); }, Math.max(0, t.left));
  }
  function freeze(t) {
    if (!t.h) return;
    clearTimeout(t.h);
    t.h = 0;
    t.left -= performance.now() - t.t0;
  }
  // after(ms, fn, tag): ms is scaled by XP_TIME_SCALE unless raw is true.
  function after(ms, fn, tag, raw) {
    var t = { id: ++seq, left: raw ? ms : ms * SCALE, fn: fn, tag: tag || "", h: 0, t0: 0 };
    timers[t.id] = t;
    if (!pauseCount) arm(t);
    return {
      cancel: function () { cancelTimer(t.id); },
      remaining: function () { return t.h ? t.left - (performance.now() - t.t0) : t.left; }
    };
  }
  function cancelTimer(id) {
    var t = timers[id];
    if (!t) return;
    clearTimeout(t.h);
    delete timers[id];
  }
  function cancelTag(tag) {
    Object.keys(timers).forEach(function (id) { if (timers[id].tag === tag) cancelTimer(id); });
  }
  XP.pause = function (reason) {
    if (pauses[reason]) return;
    pauses[reason] = true;
    pauseCount += 1;
    if (pauseCount === 1) {
      Object.keys(timers).forEach(function (id) { freeze(timers[id]); });
      root.classList.add("is-paused");
      emit("xp:pause", { reason: reason });
    }
  };
  XP.resume = function (reason) {
    if (!pauses[reason]) return;
    delete pauses[reason];
    pauseCount -= 1;
    if (pauseCount === 0) {
      Object.keys(timers).forEach(function (id) { arm(timers[id]); });
      root.classList.remove("is-paused");
      emit("xp:resume", { reason: reason });
    }
  };
  XP.isPaused = function () { return pauseCount > 0; };

  doc.addEventListener("visibilitychange", function () {
    if (doc.visibilityState === "hidden") XP.pause("hidden"); else XP.resume("hidden");
  });

  /* ---------- state ---------- */
  var state = root.getAttribute("data-state") || "boot";
  XP.state = state;
  // phones held upright see the rotate prompt; everything behind it waits
  var uprightMq = window.matchMedia ? matchMedia("(orientation: portrait) and (max-width: 600px) and (pointer: coarse)") : null;
  function upright() { return !!(uprightMq && uprightMq.matches); }
  var dialogOpen = false; // the centred Career.pps dialog is modal while it's up
  function syncInert() {
    var up = upright(), covered = state !== "desktop" || up;
    ["desktop", "taskbar", "start-menu"].forEach(function (id) {
      var el = doc.getElementById(id);
      if (el) el.inert = covered || dialogOpen;
    });
    var dlg = doc.getElementById("balloon");
    if (dlg) dlg.inert = covered;
    ["boot", "login", "welcome", "show", "show-end"].forEach(function (id) {
      var el = doc.getElementById(id);
      if (el) el.inert = up;
    });
  }
  function setState(s) {
    if (state === s) return;
    state = s;
    XP.state = s;
    root.setAttribute("data-state", s);
    syncInert();
    emit("xp:state", { state: s });
  }

  /* ---------- windows ---------- */
  var layer = $("#windows"), tasks = $("#tasks"), zTop = 10, openers = {};

  function small() { return window.innerWidth < 900 || window.innerHeight < 520; }
  function isOpen(w) { return w.classList.contains("is-open"); }
  function title(w) { var t = $(".win-title", w); return t ? t.textContent.trim() : w.id; }

  function rectOf(w) {
    return { left: w.offsetLeft, top: w.offsetTop, width: w.offsetWidth, height: w.offsetHeight };
  }
  function setRect(w, r) {
    w.style.left = Math.round(r.left) + "px";
    w.style.top = Math.round(r.top) + "px";
    w.style.width = Math.round(r.width) + "px";
    w.style.height = Math.round(r.height) + "px";
  }
  function placeWindow(w) {
    var W = layer.clientWidth, H = layer.clientHeight;
    var n = $$(".win.is-open", layer).length - 1;
    var width = Math.min(+w.getAttribute("data-w") || 640, W - 130);
    var height = Math.min(Math.max(260, Math.round((+w.getAttribute("data-h") || 0.7) * H)), H - 16);
    var left = Math.round((W - width) / 2) + 40 + n * 26;
    var top = Math.round((H - height) / 2) - 8 + n * 24;
    left = Math.max(110, Math.min(left, W - width - 10));
    top = Math.max(8, Math.min(top, H - height - 8));
    setRect(w, { left: left, top: top, width: width, height: height });
    if (small()) setMax(w, true);
  }
  function setMax(w, on) {
    if (on && !w.classList.contains("is-max")) {
      if (!small() || w.style.width) w.setAttribute("data-rect", JSON.stringify(rectOf(w)));
      w.classList.add("is-max");
    } else if (!on && w.classList.contains("is-max")) {
      w.classList.remove("is-max");
      var saved = w.getAttribute("data-rect");
      if (saved) setRect(w, JSON.parse(saved));
    }
    var btn = $(".win-max", w);
    if (btn) btn.setAttribute("aria-label", on ? "Restore" : "Maximise");
  }

  function addTask(w) {
    var li = doc.createElement("li");
    var b = doc.createElement("button");
    b.type = "button";
    b.className = "task";
    b.setAttribute("data-win", w.id);
    b.innerHTML = '<svg aria-hidden="true"><use href="#' + (w.getAttribute("data-icon") || "i-app") + '"/></svg><span></span>';
    b.lastChild.textContent = title(w);
    li.appendChild(b);
    tasks.appendChild(li);
  }
  function taskFor(id) { return $('.task[data-win="' + id + '"]'); }
  function syncTasks() {
    $$(".task", tasks).forEach(function (b) {
      var w = doc.getElementById(b.getAttribute("data-win"));
      var on = !!w && w.classList.contains("is-active") && !w.classList.contains("is-min");
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function focusWindow(id, moveFocus) {
    var w = doc.getElementById(id);
    if (!w || !isOpen(w)) return;
    $$(".win.is-active", layer).forEach(function (x) { if (x !== w) x.classList.remove("is-active"); });
    w.classList.add("is-active");
    w.classList.remove("is-min");
    w.style.zIndex = String(++zTop);
    syncTasks();
    if (moveFocus && !w.contains(doc.activeElement)) {
      if (!w.hasAttribute("tabindex")) w.setAttribute("tabindex", "-1");
      w.focus({ preventScroll: true });
    }
  }
  function topWindow(except) {
    var best = null;
    $$(".win.is-open", layer).forEach(function (w) {
      if (w === except || w.classList.contains("is-min")) return;
      if (!best || (+w.style.zIndex || 0) > (+best.style.zIndex || 0)) best = w;
    });
    return best;
  }

  function openWindow(id, opener) {
    var w = doc.getElementById(id);
    if (!w) return;
    if (opener) openers[id] = opener;
    if (!isOpen(w)) {
      w.classList.add("is-open");
      w.classList.remove("is-min");
      placeWindow(w);
      addTask(w);
      if (!REDUCED) {
        w.classList.add("is-opening");
        var done = function () { w.classList.remove("is-opening"); w.removeEventListener("animationend", done); };
        w.addEventListener("animationend", done);
        setTimeout(done, 260);
      }
      emit("xp:open", { id: id, auto: !opener }); // auto: the desktop opened it itself, no visitor did
    }
    focusWindow(id, true);
  }
  function closeWindow(id) {
    var w = doc.getElementById(id);
    if (!w || !isOpen(w)) return;
    var hadFocus = w.contains(doc.activeElement) || doc.activeElement === doc.body;
    w.classList.remove("is-open", "is-active", "is-min", "is-max");
    w.removeAttribute("data-rect");
    var t = taskFor(id);
    if (t) t.parentNode.remove();
    var next = topWindow(w);
    if (next) focusWindow(next.id, false);
    syncTasks();
    if (hadFocus) {
      var back = openers[id];
      if (back && doc.contains(back) && back.offsetParent !== null) back.focus({ preventScroll: true });
      else if (next) focusWindow(next.id, true);
      else { var first = $(".icon"); if (first) first.focus({ preventScroll: true }); }
    }
    delete openers[id];
    emit("xp:close", { id: id });
  }
  function minimize(id) {
    var w = doc.getElementById(id);
    if (!w || !isOpen(w)) return;
    var hadFocus = w.contains(doc.activeElement);
    w.classList.remove("is-opening");
    w.classList.add("is-min");
    w.classList.remove("is-active");
    var next = topWindow(w);
    if (next) focusWindow(next.id, false);
    syncTasks();
    var t = taskFor(id);
    if (t && (hadFocus || doc.activeElement === doc.body)) t.focus({ preventScroll: true });
  }
  function toggleMax(id) {
    var w = doc.getElementById(id);
    if (!w || !isOpen(w)) return;
    setMax(w, !w.classList.contains("is-max"));
    focusWindow(id, false);
  }
  function closeAll() { $$(".win.is-open", layer).forEach(function (w) { closeWindow(w.id); }); }

  XP.openWindow = function (id) { openWindow(id); };
  XP.closeWindow = closeWindow;
  XP.minimize = minimize;
  XP.focusWindow = function (id) { focusWindow(id, true); };
  XP.toggleMax = toggleMax;

  // pressing anywhere on a window brings it to the front
  layer.addEventListener("pointerdown", function (e) {
    var w = e.target.closest && e.target.closest(".win");
    if (w) focusWindow(w.id, false);
  });

  // drag by the title bar; double-click it to maximise
  var drag = null;
  layer.addEventListener("pointerdown", function (e) {
    var bar = e.target.closest && e.target.closest(".win-bar");
    if (!bar || e.target.closest("button") || (e.button !== undefined && e.button > 0)) return;
    var w = bar.closest(".win");
    if (w.classList.contains("is-max")) return;
    drag = { w: w, id: e.pointerId, x: e.clientX, y: e.clientY, left: w.offsetLeft, top: w.offsetTop };
    try { bar.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events have no capture */ }
    e.preventDefault();
  });
  window.addEventListener("pointermove", function (e) {
    if (!drag || (drag.id !== undefined && e.pointerId !== drag.id)) return;
    var W = layer.clientWidth, H = layer.clientHeight, w = drag.w;
    var left = drag.left + (e.clientX - drag.x), top = drag.top + (e.clientY - drag.y);
    left = Math.max(80 - w.offsetWidth, Math.min(left, W - 80));
    top = Math.max(0, Math.min(top, H - 30));
    w.style.left = Math.round(left) + "px";
    w.style.top = Math.round(top) + "px";
  });
  function endDrag(e) { if (drag && (drag.id === undefined || e.pointerId === drag.id)) drag = null; }
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  layer.addEventListener("dblclick", function (e) {
    var bar = e.target.closest && e.target.closest(".win-bar");
    if (!bar || e.target.closest("button")) return;
    toggleMax(bar.closest(".win").id);
  });

  // keep floating windows inside the desktop when the screen changes size
  window.addEventListener("resize", function () {
    var W = layer.clientWidth, H = layer.clientHeight;
    $$(".win.is-open", layer).forEach(function (w) {
      if (small() && !w.classList.contains("is-max")) { setMax(w, true); return; }
      if (w.classList.contains("is-max")) return;
      var r = rectOf(w);
      r.width = Math.min(r.width, W);
      r.height = Math.min(r.height, H);
      r.left = Math.max(0, Math.min(r.left, W - r.width));
      r.top = Math.max(0, Math.min(r.top, H - r.height));
      setRect(w, r);
    });
  });

  /* ---------- Start menu ---------- */
  var startBtn = $("#start-btn"), startMenu = $("#start-menu");
  function openStart() {
    startMenu.hidden = false;
    startBtn.setAttribute("aria-expanded", "true");
    var first = $("button, a", startMenu);
    if (first) first.focus({ preventScroll: true });
  }
  function closeStart(focusButton) {
    if (startMenu.hidden) return;
    startMenu.hidden = true;
    startBtn.setAttribute("aria-expanded", "false");
    if (focusButton) startBtn.focus({ preventScroll: true });
  }
  XP.openStart = openStart;
  XP.closeStart = closeStart;
  startBtn.addEventListener("click", function () { if (startMenu.hidden) openStart(); else closeStart(true); });
  doc.addEventListener("pointerdown", function (e) {
    if (!startMenu.hidden && !startMenu.contains(e.target) && !startBtn.contains(e.target)) closeStart(false);
  });

  /* ---------- actions (icons, menus, tiles, buttons) ---------- */
  var actions = {};
  doc.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest("[data-open], [data-action], .task, .win-btn, [data-doc], [data-mail]");
    var inStart = e.target.closest && e.target.closest("#start-menu");
    if (inStart && e.target.closest("a, button")) closeStart(false);
    if (!el) return;
    if (el.hasAttribute("data-open")) { openWindow(el.getAttribute("data-open"), inStart ? startBtn : el); return; }
    if (el.hasAttribute("data-action")) {
      var fn = actions[el.getAttribute("data-action")];
      if (fn) fn(el);
      return;
    }
    if (el.classList.contains("task")) {
      var id = el.getAttribute("data-win"), w = doc.getElementById(id);
      if (w.classList.contains("is-min")) focusWindow(id, true);
      else if (w.classList.contains("is-active")) minimize(id);
      else focusWindow(id, true);
      return;
    }
    if (el.classList.contains("win-btn")) {
      var win = el.closest(".win");
      if (!win) return; // e.g. the Career.pps dialog's close button, handled by the dialog
      if (performance.now() - arrivedAt < 450) return; // the second tap of a double-tap on Skip
      if (el.classList.contains("win-close")) closeWindow(win.id);
      else if (el.classList.contains("win-min")) minimize(win.id);
      else toggleMax(win.id);
      return;
    }
    if (el.getAttribute("data-doc") === "print") { printResume(); return; }
    if (el.getAttribute("data-mail") === "send") sendMail();
  });

  /* ---------- keyboard: Esc closes the innermost thing ---------- */
  var escapers = []; // each returns true when it handled Esc (intro skip, slideshow end)
  doc.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (!startMenu.hidden) { closeStart(true); e.preventDefault(); return; }
    for (var i = 0; i < escapers.length; i++) {
      if (escapers[i](e)) { e.preventDefault(); return; }
    }
    var w = e.target.closest && e.target.closest(".win.is-open");
    if (w) { closeWindow(w.id); e.preventDefault(); }
  });

  /* ---------- résumé document ---------- */
  var frame = $(".doc-frame"), docError = $(".doc-error");
  function frameLoaded() {
    try {
      var d = frame.contentDocument;
      return !!(d && d.body && /Joymen Rebello/.test(d.body.textContent));
    } catch (err) { return true; } // a cross-origin document still rendered something
  }
  function checkFrame() { docError.hidden = frameLoaded(); }
  // the résumé page is same-origin: a press inside it raises its window and closes the Start menu, Esc works there too
  function wireFrame() {
    var fd;
    try { fd = frame.contentDocument; } catch (err) { return; }
    if (!fd || fd.URL === "about:blank" || fd.xpWired) return;
    fd.xpWired = true;
    fd.addEventListener("pointerdown", function () { closeStart(false); focusWindow("win-resume", false); });
    fd.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!startMenu.hidden) closeStart(true); else closeWindow("win-resume");
    });
    // its link clicks never reach this page: pass them on as xp:link (analytics.js counts them)
    function linkOut(e) {
      if (e.type === "auxclick" && e.button !== 1) return;
      var a = e.target.closest && e.target.closest("a[href]");
      if (a) emit("xp:link", { href: a.href, text: a.textContent, from: title(frame.closest(".win")) });
    }
    fd.addEventListener("click", linkOut);
    fd.addEventListener("auxclick", linkOut);
  }
  if (frame) {
    frame.addEventListener("load", function () { checkFrame(); wireFrame(); });
    if (frame.contentDocument && frame.contentDocument.URL !== "about:blank" && frame.contentDocument.readyState === "complete") { checkFrame(); wireFrame(); }
    setTimeout(function () { if (!frameLoaded()) docError.hidden = false; }, 8000);
    var zoom = $('[data-doc="zoom"]');
    if (zoom) zoom.addEventListener("change", function () {
      try { frame.contentWindow.postMessage({ xpZoom: zoom.value }, window.location.origin); } catch (err) { /* ignore */ }
    });
  }
  function printResume() {
    emit("xp:print");
    try { frame.contentWindow.focus(); frame.contentWindow.print(); }
    catch (err) { XP.navigate("Joymen_Rebello_Resume.pdf"); }
  }

  /* ---------- contact ---------- */
  function sendMail() {
    var subject = $("#mail-subject").value.trim() || "Hello from your portfolio";
    var body = $("#mail-body").value;
    emit("xp:mail");
    XP.navigate("mailto:rjoymen@gmail.com?subject=" + encodeURIComponent(subject) +
      (body ? "&body=" + encodeURIComponent(body) : ""));
  }
  var mailForm = $('[data-mail="form"]');
  if (mailForm) mailForm.addEventListener("submit", function (e) { e.preventDefault(); sendMail(); });

  /* ---------- clock ---------- */
  var clock = $("#clock");
  function tickClock() {
    clock.textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  tickClock();
  setInterval(tickClock, 15000);

  /* ---------- startup chime: an original tune, synthesised here (no audio files) ---------- */
  var soundBtn = $("#sound-btn"), soundUse = $("use", soundBtn), audioCtx = null, soundOn = true;
  try { soundOn = localStorage.getItem("xp-sound") !== "off"; } catch (err) { /* private mode */ }
  XP.sound = { attempted: false };
  function syncSoundBtn() {
    soundBtn.setAttribute("aria-pressed", soundOn ? "true" : "false");
    soundBtn.title = soundOn ? "Startup sound on" : "Startup sound off";
    soundUse.setAttribute("href", soundOn ? "#i-sound" : "#i-mute");
  }
  syncSoundBtn();
  soundBtn.addEventListener("click", function () {
    soundOn = !soundOn;
    try { localStorage.setItem("xp-sound", soundOn ? "on" : "off"); } catch (err) { /* private mode */ }
    syncSoundBtn();
  });
  function unlockAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !soundOn) return;
    try {
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(function () {});
    } catch (err) { audioCtx = null; }
  }
  function playChime() {
    if (!soundOn || !audioCtx) return;
    XP.sound.attempted = true;
    var ctx = audioCtx;
    var go = function () { if (ctx.state === "running") chime(ctx); };
    if (ctx.state === "running") go(); else ctx.resume().then(go, function () {});
  }
  // A warm C major 9 bloom: a low pad, the chord climbing in, a soft high sparkle, a little echo.
  function chime(ctx) {
    var t0 = ctx.currentTime + 0.04;
    var out = ctx.createGain(), lp = ctx.createBiquadFilter(), echo = ctx.createDelay(1), fb = ctx.createGain();
    out.gain.value = 0.55;
    lp.type = "lowpass";
    lp.frequency.value = 3200;
    echo.delayTime.value = 0.27;
    fb.gain.value = 0.26;
    out.connect(lp);
    lp.connect(ctx.destination);
    lp.connect(echo);
    echo.connect(fb);
    fb.connect(echo);
    echo.connect(ctx.destination);
    [[130.81, 0.00, 3.8, "triangle", 0.20], [196.00, 0.02, 3.6, "sine", 0.12], [329.63, 0.10, 3.2, "sine", 0.12],
     [392.00, 0.32, 3.0, "sine", 0.11], [493.88, 0.54, 2.8, "sine", 0.10], [587.33, 0.76, 2.6, "sine", 0.09],
     [783.99, 1.10, 2.2, "sine", 0.06], [1174.66, 1.30, 1.8, "sine", 0.03]].forEach(function (n) {
      var o = ctx.createOscillator(), g = ctx.createGain(), at = t0 + n[1];
      o.type = n[3];
      o.frequency.value = n[0];
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(n[4], at + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, at + n[2]);
      o.connect(g);
      g.connect(out);
      o.start(at);
      o.stop(at + n[2] + 0.05);
    });
    setTimeout(function () { out.disconnect(); echo.disconnect(); fb.disconnect(); }, 7000);
  }

  /* ---------- intro: boot -> sign-in -> welcome -> desktop ---------- */
  var INTRO_KEY = "xp-intro-done";
  function seen() { try { return sessionStorage.getItem(INTRO_KEY) === "1"; } catch (err) { return false; } }
  function markSeen() { try { sessionStorage.setItem(INTRO_KEY, "1"); } catch (err) { /* private mode */ } }

  var arrivedAt = 0;
  function arriveDesktop(quiet) {
    cancelTag("intro");
    arrivedAt = performance.now();
    var already = state === "desktop";
    setState("desktop");
    markSeen();
    openWindow("win-resume");
    if (!quiet && !already) scheduleBalloon();
  }
  function startIntro() {
    cancelTag("intro");
    hideBalloon();
    XP.sound.attempted = false;
    setState("boot");
    after(REDUCED ? 1000 : 3200, function () {
      setState("login");
      var tile = $("#login .login-user");
      if (tile && doc.hasFocus()) tile.focus({ preventScroll: true });
      after(5000, function () { toWelcome(false); }, "intro"); // nobody clicked: carry on, silently
    }, "intro");
  }
  function toWelcome(clicked) {
    cancelTag("intro");
    setState("welcome");
    if (clicked) playChime();
    after(REDUCED ? 600 : 1600, function () { arriveDesktop(false); }, "intro");
  }
  actions.login = function () {
    if (state !== "login") return;
    unlockAudio(); // a click is what lets the browser play sound
    toWelcome(true);
  };
  function skipIntro() {
    if (state !== "boot" && state !== "login" && state !== "welcome") return false;
    emit("xp:skip", { step: state });
    arriveDesktop(false);
    return true;
  }
  XP.startIntro = startIntro;
  XP.restartIntro = function () {
    closeStart(false);
    if (XP.show && (state === "show" || state === "end")) XP.show.end(true);
    closeAll();
    startIntro();
  };
  actions.skip = skipIntro;
  actions.restart = function () { XP.restartIntro(); };
  escapers.push(function () { return skipIntro(); });

  /* ---------- Career.pps dialog: centred, modal, "starts in 5 seconds" ---------- */
  var balloon = $("#balloon"), balloonCount = $(".balloon-count", balloon), balloonUnit = $(".balloon-unit", balloon);
  var progress = $(".xp-progress", balloon);
  function setCount(n) {
    balloonCount.textContent = String(n);
    balloonUnit.textContent = n === 1 ? "second" : "seconds";
  }
  var count = 0, dialogReturn = null;
  function scheduleBalloon() {
    cancelTag("balloon");
    after(7000, showBalloon, "balloon");
  }
  function showBalloon() {
    if (state !== "desktop") return;
    closeStart(false);
    count = 5;
    setCount(count);
    dialogReturn = doc.activeElement;
    balloon.hidden = false;
    dialogOpen = true;
    syncInert();
    progress.classList.remove("is-running");
    progress.style.setProperty("--count-ms", Math.round(5000 * SCALE) + "ms");
    void progress.offsetWidth;
    progress.classList.add("is-running");
    $(".xp-default", balloon).focus({ preventScroll: true });
    after(1000, countDown, "balloon");
  }
  function countDown() {
    count -= 1;
    if (count <= 0) {
      hideBalloon();
      if (XP.startShow) XP.startShow("countdown");
      return;
    }
    setCount(count);
    after(1000, countDown, "balloon");
  }
  function hideBalloon() {
    cancelTag("balloon");
    if (balloon.hidden) return;
    var hadFocus = balloon.contains(doc.activeElement);
    balloon.hidden = true;
    dialogOpen = false;
    progress.classList.remove("is-running");
    syncInert();
    if (hadFocus && state === "desktop") {
      var back = dialogReturn;
      if (back && back !== doc.body && doc.contains(back) && back.offsetParent !== null && !back.closest("[inert]")) back.focus({ preventScroll: true });
      else { var w = topWindow(); if (w) focusWindow(w.id, true); else { var first = $(".icon"); if (first) first.focus({ preventScroll: true }); } }
    }
    dialogReturn = null;
  }
  XP.scheduleBalloon = scheduleBalloon;
  XP.hideBalloon = hideBalloon;
  balloon.addEventListener("click", function (e) {
    var b = e.target.closest("[data-balloon]");
    if (!b) return;
    var now = b.getAttribute("data-balloon") === "now";
    hideBalloon();
    if (now && XP.startShow) XP.startShow("dialog");
  });
  escapers.push(function () {
    if (balloon.hidden) return false;
    hideBalloon();
    return true;
  });

  /* ---------- Career.pps slideshow ---------- */
  var show = $("#show"), stage = $(".stage", show), slides = $$(".slide", show), endScreen = $("#show-end");
  var live = $("#show-live"), counter = $(".stage-count", show), timerBar = $(".show-timer", show);
  var toggleBtn = $('[data-show="toggle"]', show), fullBtn = $('[data-show="full"]', show);
  var TRANSITIONS = { wipe: "tr-wipe", box: "tr-box", dissolve: "tr-dissolve", push: "tr-push" };
  var TR_CLASSES = ["tr-wipe", "tr-box", "tr-dissolve", "tr-push"];
  var cur = -1, advance = null, held = null, userPaused = false, uiTimer = 0, leaveTimer = 0;
  var showStartedAt = 0, showFullscreen = false;

  function words(el) { return (el.textContent.match(/\S+/g) || []).length; }
  function slideMs(slide) { return Math.max(6000, Math.min(12000, words(slide) * 230 + 2500)); }
  // Short screens (phones in landscape) get a compact stage: a smaller canvas with larger type, so body
  // text stays at least 16px on screen and captions at least 12px.
  function fitStage() {
    show.classList.toggle("is-compact", window.innerHeight < 450);
    if (!stage.offsetWidth) return;
    var sc = Math.min(window.innerWidth / stage.offsetWidth, window.innerHeight / stage.offsetHeight);
    stage.style.setProperty("--stage-scale", sc.toFixed(4));
  }
  window.addEventListener("resize", fitStage);

  function restartTimerBar(ms) {
    timerBar.classList.remove("is-running");
    timerBar.style.setProperty("--slide-ms", Math.round(ms) + "ms");
    void timerBar.offsetWidth;
    timerBar.classList.add("is-running");
  }
  function schedule() {
    if (advance) advance.cancel();
    advance = null;
    held = null;
    var ms = slideMs(slides[cur]);
    restartTimerBar(ms * SCALE);
    if (userPaused) { held = ms * SCALE; return; }
    advance = after(ms, function () { go(cur + 1); }, "show");
  }
  function go(n) {
    if (n >= slides.length) { finish(); return; }
    n = Math.max(0, n);
    if (n === cur) return;
    var prev = cur >= 0 ? slides[cur] : null, next = slides[n];
    clearTimeout(leaveTimer);
    slides.forEach(function (sl) {
      sl.classList.remove("is-leaving", "is-building");
      TR_CLASSES.forEach(function (c) { sl.classList.remove(c); });
      if (sl !== next) sl.classList.remove("is-current");
    });
    next.classList.add("is-current");
    if (!REDUCED) {
      if (prev) {
        prev.classList.add("is-leaving");
        next.classList.add(TRANSITIONS[next.getAttribute("data-tr")] || "tr-dissolve");
        leaveTimer = setTimeout(function () { prev.classList.remove("is-leaving"); }, 750);
      }
      $$(".s-points li, .s-metrics li, .s-role, .s-skills dl > div, .s-contact li", next).forEach(function (el, i) {
        el.style.setProperty("--i", i);
      });
      void next.offsetWidth;
      next.classList.add("is-building");
    }
    slides.forEach(function (sl, i) { sl.setAttribute("aria-hidden", i === n ? "false" : "true"); });
    cur = n;
    XP.show.index = n;
    counter.textContent = (n + 1) + " / " + slides.length;
    live.textContent = "Slide " + (n + 1) + " of " + slides.length + ": " + $("h2", next).textContent.trim();
    schedule();
  }
  function setUserPaused(on) {
    if (on === userPaused) return;
    userPaused = on;
    show.classList.toggle("is-paused", on);
    toggleBtn.setAttribute("aria-label", on ? "Play" : "Pause");
    toggleBtn.firstElementChild.textContent = on ? "▶" : "❚❚";
    if (on) {
      if (advance) { held = advance.remaining(); advance.cancel(); advance = null; }
    } else if (cur >= 0) {
      var ms = held != null ? held : slideMs(slides[cur]) * SCALE;
      held = null;
      advance = after(ms, function () { go(cur + 1); }, "show", true);
    }
  }
  function flashUi() {
    show.classList.add("show-ui");
    clearTimeout(uiTimer);
    uiTimer = setTimeout(function () { show.classList.remove("show-ui"); }, 2600);
  }
  // trigger: what started it (desktop, start_menu, window, dialog or countdown), reported in xp:show
  function startShow(from, trigger) {
    if (state === "boot" || state === "welcome") cancelTag("intro");
    hideBalloon();
    closeStart(false);
    setUserPaused(false);
    cur = -1;
    showStartedAt = performance.now();
    setState("show");
    fitStage();
    go(from || 0);
    show.focus({ preventScroll: true });
    flashUi();
    emit("xp:show", { action: "start", trigger: trigger || "other" });
  }
  function finish() {
    if (advance) advance.cancel();
    advance = null;
    cancelTag("show");
    setState("end");
    endScreen.focus({ preventScroll: true });
    emit("xp:show", { action: "complete", of: slides.length });
  }
  function endShow(silent) {
    var leftOn = state === "show" && cur >= 0 ? cur + 1 : 0; // closed before the end screen: on which slide
    if (advance) advance.cancel();
    advance = null;
    held = null;
    cancelTag("show");
    clearTimeout(leaveTimer);
    slides.forEach(function (sl) {
      sl.classList.remove("is-current", "is-leaving", "is-building");
      TR_CLASSES.forEach(function (c) { sl.classList.remove(c); });
    });
    cur = -1;
    timerBar.classList.remove("is-running");
    if (showFullscreen && doc.fullscreenElement && doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
    showFullscreen = false;
    setState("desktop");
    if (leftOn) emit("xp:show", { action: "exit", slide: leftOn, of: slides.length });
    if (!silent) {
      var w = topWindow();
      if (w) focusWindow(w.id, true); else { var first = $(".icon"); if (first) first.focus({ preventScroll: true }); }
    }
  }
  XP.startShow = function (trigger) { startShow(0, trigger); };
  XP.show = {
    index: -1,
    go: function (n) { go(n); },
    next: function () { go(cur + 1); },
    prev: function () { go(cur - 1); },
    toggle: function () { setUserPaused(!userPaused); },
    end: endShow
  };
  actions.show = function (el) {
    startShow(0, el.closest("#start-menu") ? "start_menu" : el.closest(".win") ? "window" : "desktop");
  };

  // controls, clicks and keys
  show.addEventListener("click", function (e) {
    var b = e.target.closest("[data-show]");
    flashUi();
    if (b) {
      var what = b.getAttribute("data-show");
      if (what === "prev") go(cur - 1);
      else if (what === "next") go(cur + 1);
      else if (what === "toggle") setUserPaused(!userPaused);
      else if (what === "end") endShow();
      else if (what === "full") toggleFullscreen();
      return;
    }
    if (e.target.closest("a, button")) return;
    if (performance.now() - showStartedAt < 450) return; // the second click of a double-click on Career.pps
    if (e.target.closest(".stage")) go(cur + 1);
  });
  show.addEventListener("pointermove", flashUi);
  show.addEventListener("touchstart", flashUi, { passive: true });
  endScreen.addEventListener("click", function () { endShow(); });
  doc.addEventListener("keydown", function (e) {
    if (state === "end" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); endShow(); return; }
    if (state !== "show" || e.altKey || e.ctrlKey || e.metaKey) return;
    var onControl = e.target.closest && e.target.closest("a, button");
    var k = e.key;
    if (k === "ArrowRight" || k === "PageDown" || k === "n" || ((k === " " || k === "Enter") && !onControl)) { e.preventDefault(); go(cur + 1); }
    else if (k === "ArrowLeft" || k === "PageUp" || k === "p" || k === "Backspace") { e.preventDefault(); go(cur - 1); }
    else if (k === "Home") { e.preventDefault(); go(0); }
    else if (k === "End") { e.preventDefault(); go(slides.length - 1); }
    else if (k === "s" || k === "S") { e.preventDefault(); setUserPaused(!userPaused); }
    else return;
    flashUi();
  });
  escapers.push(function () {
    if (state === "show" || state === "end") { endShow(); return true; }
    return false;
  });

  function toggleFullscreen() {
    if (doc.fullscreenElement) {
      showFullscreen = false;
      if (doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
      return;
    }
    if (root.requestFullscreen) root.requestFullscreen().then(function () { showFullscreen = true; }, function () {});
  }
  if (!root.requestFullscreen && fullBtn) fullBtn.hidden = true;

  /* ---------- phones: turn sideways to start ---------- */
  var rotateMe = $("#rotate-me"), rotateErr = $("#rotate-error");
  function syncRotate() {
    if (upright()) XP.pause("rotate"); else XP.resume("rotate");
    syncInert();
    if (state === "show") fitStage();
  }
  if (uprightMq) {
    if (uprightMq.addEventListener) uprightMq.addEventListener("change", syncRotate);
    else if (uprightMq.addListener) uprightMq.addListener(syncRotate);
  }
  window.addEventListener("resize", syncRotate);
  window.addEventListener("orientationchange", syncRotate);
  var canLock = !!(root.requestFullscreen && window.screen && screen.orientation && typeof screen.orientation.lock === "function");
  if (rotateMe && canLock) {
    rotateMe.hidden = false;
    rotateMe.addEventListener("click", function () {
      rotateErr.hidden = true;
      root.requestFullscreen({ navigationUI: "hide" })
        .then(function () { return screen.orientation.lock("landscape"); })
        .catch(function () {
          rotateErr.textContent = "Your browser can't turn the screen for you. Turn your phone sideways instead.";
          rotateErr.hidden = false;
        });
    });
  }

  XP._after = after;
  XP._cancelTag = cancelTag;
  XP._setState = setState;

  /* ---------- start ---------- */
  if (doc.visibilityState === "hidden") XP.pause("hidden"); // opened in a background tab: wait to be seen
  syncRotate();
  if (seen()) arriveDesktop(true);
  else startIntro();
})();
