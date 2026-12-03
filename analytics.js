/* Google Analytics 4 for joymenr.github.io. The XP desktop (/) and the classic page (/classic/) both load this file,
   and it is the only place that names the measurement ID.

   What is sent, and when:
   - Google's tag loads only on joymenr.github.io. A local copy still lists its events in window.dataLayer (the
     browser checks in site-tools read them there) but sends nothing.
   - Nothing at all for a browser that asks not to be tracked (Global Privacy Control or Do Not Track), or once the
     owner opts a browser out with ?notrack (undo with ?track). The opt-out is kept in localStorage.
   - Google signals and ad personalisation are off: no cross-device or advertising data.

   Events, on top of GA's own page views and engagement time:
     open_window      a visitor opens a desktop window                    window_name
     intro_skip       skips the start-up screens                          step: boot, login or welcome
     show_start       the career slideshow starts                         trigger: desktop, start_menu, window, dialog, countdown
     show_exit        ...is closed before the end                         slide_number, slide_count
     show_complete    ...is watched to the end                            slide_count
     resume_download  a link to the résumé PDF                            file_name, link_from
     resume_print     the Print button on the résumé window
     contact_click    an email or LinkedIn link, or the mail form         method: email, linkedin or email_form; link_from
     link_click       any other link to another site                      link_url, link_domain, link_text, link_from
   link_from is where the link was: a window's title, Desktop, Start menu or Slideshow, or on the classic page the
   id of its section. The desktop reports its moments as xp:* DOM events (xp/xp.js), links clicked inside the
   résumé frame included, so either file works without the other. */
(function () {
  "use strict";
  var ID = "G-1PHETE25LP", HOST = "joymenr.github.io", OPT_OUT = "ga-notrack";
  var w = window, doc = document, nav = navigator;

  // the owner's switch for a browser: ?notrack opts it out, ?track opts it back in
  var flag = /[?&](notrack|track)(?=[=&#]|$)/.exec(location.search);
  var optedOut = !!flag && flag[1] === "notrack";
  try {
    if (flag && flag[1] === "notrack") localStorage.setItem(OPT_OUT, "1");
    if (flag && flag[1] === "track") localStorage.removeItem(OPT_OUT);
    optedOut = localStorage.getItem(OPT_OUT) === "1";
  } catch (err) { /* storage blocked: the flag counts for this visit only */ }
  var refused = nav.globalPrivacyControl === true || nav.doNotTrack === "1" || w.doNotTrack === "1";
  var on = !optedOut && !refused;

  w.dataLayer = w.dataLayer || [];
  function gtag() { w.dataLayer.push(arguments); }
  function track(name, params) {
    if (on) gtag("event", name, params || {});
    return on;
  }
  w.siteAnalytics = { id: ID, on: on, track: track };
  if (!on) return;

  gtag("js", new Date());
  gtag("config", ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
  if (location.hostname === HOST) {
    var tag = doc.createElement("script");
    tag.async = true;
    tag.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
    doc.head.appendChild(tag);
  }

  /* ---------- links ---------- */
  function clean(text) { return String(text || "").replace(/\s+/g, " ").trim().slice(0, 100); }
  function windowName(win) {
    var t = win && win.querySelector(".win-title");
    return clean(t ? t.textContent : win && win.id);
  }
  function placeOf(a) {
    var win = a.closest(".win");
    if (win) return windowName(win);
    if (a.closest("#show, #show-end")) return "Slideshow";
    if (a.closest("#start-menu")) return "Start menu";
    if (a.closest("#icons")) return "Desktop";
    var section = a.closest("section[id]");
    if (section) return section.id;
    var box = a.closest("header, footer, nav");
    return box ? box.tagName.toLowerCase() : "page";
  }
  function link(href, text, from) {
    var u;
    try { u = new URL(href, location.href); } catch (err) { return; }
    if (u.protocol === "mailto:") { track("contact_click", { method: "email", link_from: from }); return; }
    if (/\.pdf$/i.test(u.pathname)) {
      track("resume_download", { file_name: decodeURIComponent(u.pathname.split("/").pop()), link_from: from });
      return;
    }
    if (!/^https?:$/.test(u.protocol) || u.origin === location.origin) return; // a page of this site gets its own page view
    if (/(^|\.)linkedin\.com$/i.test(u.hostname)) { track("contact_click", { method: "linkedin", link_from: from }); return; }
    track("link_click", { link_url: clean(u.href), link_domain: u.hostname, link_text: clean(text), link_from: from });
  }
  function onClick(e) {
    if (e.type === "auxclick" && e.button !== 1) return; // a middle click opens the link in a new tab
    var a = e.target.closest && e.target.closest("a[href]");
    if (a) link(a.href, a.getAttribute("aria-label") || a.textContent || a.title, placeOf(a));
  }
  doc.addEventListener("click", onClick);
  doc.addEventListener("auxclick", onClick);

  /* ---------- the XP desktop's moments ---------- */
  function listen(name, fn) { doc.addEventListener(name, function (e) { fn(e.detail || {}); }); }
  listen("xp:open", function (d) { if (!d.auto) track("open_window", { window_name: windowName(doc.getElementById(d.id)) }); });
  listen("xp:skip", function (d) { track("intro_skip", { step: d.step }); });
  listen("xp:show", function (d) {
    if (d.action === "start") track("show_start", { trigger: d.trigger });
    else if (d.action === "exit") track("show_exit", { slide_number: d.slide, slide_count: d.of });
    else if (d.action === "complete") track("show_complete", { slide_count: d.of });
  });
  listen("xp:print", function () { track("resume_print"); });
  listen("xp:mail", function () { track("contact_click", { method: "email_form", link_from: windowName(doc.getElementById("win-contact")) }); });
  listen("xp:link", function (d) { link(d.href, d.text, d.from); });
})();
