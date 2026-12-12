/*! ShakeFix widget: let users report a bug from the screen they are on, straight into Jira.
 *  <script src="shakefix.js"></script>
 *  <script>ShakeFix.init({ url: "<ShakeFix web trigger URL>", project: "SHOP", key: "<report key>", build: "1.4.2" })</script>
 *
 *  How a user reports: shake the phone, press Ctrl+Shift+K, or tap the "Report a problem" button. Then tap the thing
 *  that looks wrong, say what is wrong, and (optionally) attach a screenshot. ShakeFix files a Jira issue with the
 *  page, the React components under their finger, the build, and their words.
 *  Privacy: nothing is sent until the user presses Send. The screenshot is optional and uses the browser's own
 *  screen-capture prompt, so the user sees and approves it. No cookies, no tracking, no third-party requests.
 *  No dependencies. MIT licence. */
(function () {
  "use strict";
  var cfg = null, picking = false, ui = null;

  // React component names from the element up to the root (DOM -> React fiber, read-only).
  function componentStack(el) {
    var key = el && Object.keys(el).find(function (k) { return k.indexOf("__reactFiber$") === 0 || k.indexOf("__reactInternalInstance$") === 0; });
    var f = key ? el[key] : null, names = [];
    while (f && names.length < 12) {
      var t = f.type;
      var n = t && (t.displayName || t.name);
      if (n && typeof t === "function" && /^[A-Z]/.test(n) && names[names.length - 1] !== n) names.push(n);
      f = f.return;
    }
    return names;
  }
  function elementId(el) {
    for (var e = el; e && e !== document.body; e = e.parentElement) {
      var v = e.getAttribute && (e.getAttribute("data-cy") || e.getAttribute("data-testid") || e.id);
      if (v) return v;
    }
    return "(not given)";
  }
  function session() {
    try {
      var s = sessionStorage.getItem("shakefix-session");
      if (!s) { s = "w" + Math.random().toString(36).slice(2, 10); sessionStorage.setItem("shakefix-session", s); }
      return s;
    } catch (e) { return "?"; }
  }

  function css() {
    var s = document.createElement("style");
    s.textContent = [
      ".sfx-btn{position:fixed;right:16px;bottom:16px;z-index:2147483000;background:#0C66E4;color:#fff;border:0;border-radius:20px;padding:10px 14px;font:600 13px system-ui,sans-serif;box-shadow:0 2px 8px rgba(9,30,66,.3);cursor:pointer}",
      ".sfx-pick *{cursor:crosshair!important}",
      ".sfx-hl{outline:3px solid #E2B203!important;outline-offset:2px!important}",
      ".sfx-tip{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483001;background:#172B4D;color:#fff;padding:8px 14px;border-radius:6px;font:13px system-ui,sans-serif}",
      ".sfx-sheet{position:fixed;left:0;right:0;bottom:0;z-index:2147483002;background:#fff;color:#172B4D;border-radius:14px 14px 0 0;box-shadow:0 -4px 16px rgba(9,30,66,.25);padding:16px;font:14px system-ui,sans-serif;max-width:560px;margin:0 auto}",
      ".sfx-sheet h3{margin:0 0 6px;font-size:15px}.sfx-sheet small{color:#626F86}",
      ".sfx-sheet textarea{width:100%;box-sizing:border-box;min-height:72px;margin:8px 0;border:1px solid #8590A2;border-radius:6px;padding:8px;font:14px system-ui,sans-serif}",
      ".sfx-row{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}",
      ".sfx-sheet button{border:0;border-radius:6px;padding:8px 12px;font:600 13px system-ui,sans-serif;cursor:pointer}",
      ".sfx-send{background:#0C66E4;color:#fff}.sfx-alt{background:#F1F2F4;color:#172B4D}"
    ].join("");
    document.head.appendChild(s);
  }

  function tip(text) {
    var t = document.createElement("div"); t.className = "sfx-tip"; t.textContent = text; document.body.appendChild(t); return t;
  }

  function startReport() {
    if (picking || ui) return;
    picking = true;
    document.documentElement.classList.add("sfx-pick");
    var t = tip("Tap the thing that looks wrong (Esc to cancel)"), last = null;
    function over(e) { if (last) last.classList.remove("sfx-hl"); last = e.target; last.classList.add("sfx-hl"); }
    function done() {
      picking = false; document.documentElement.classList.remove("sfx-pick"); if (last) last.classList.remove("sfx-hl");
      t.remove(); document.removeEventListener("mouseover", over, true); document.removeEventListener("click", pick, true); document.removeEventListener("keydown", esc, true);
    }
    function pick(e) { e.preventDefault(); e.stopPropagation(); var el = e.target; done(); sheet(el); }
    function esc(e) { if (e.key === "Escape") done(); }
    document.addEventListener("mouseover", over, true);
    document.addEventListener("click", pick, true);
    document.addEventListener("keydown", esc, true);
  }

  function capture() {
    // One frame of the screen, with the browser's own permission prompt. Scaled down to keep the upload small.
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return Promise.resolve(null);
    return navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "browser" }, preferCurrentTab: true }).then(function (stream) {
      var v = document.createElement("video"); v.srcObject = stream; v.muted = true;
      return v.play().then(function () {
        var w = Math.min(1280, v.videoWidth), h = Math.round(v.videoHeight * (w / v.videoWidth));
        var c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(v, 0, 0, w, h);
        stream.getTracks().forEach(function (tr) { tr.stop(); });
        return c.toDataURL("image/jpeg", 0.7);
      });
    }).catch(function () { return null; });
  }

  function sheet(el) {
    var stack = componentStack(el), shot = null;
    ui = document.createElement("div"); ui.className = "sfx-sheet";
    ui.innerHTML = '<h3>Report a problem</h3><small></small><textarea placeholder="What looks wrong? e.g. My list says 3 mg. My doctor said 2.5 mg."></textarea>' +
      '<div class="sfx-row"><button class="sfx-alt" data-a="shot">Add a screenshot</button><span><button class="sfx-alt" data-a="cancel">Cancel</button> <button class="sfx-send" data-a="send">Send</button></span></div>';
    ui.querySelector("small").textContent = "On " + location.pathname + (stack.length ? " · " + stack[0] : "");
    document.body.appendChild(ui);
    ui.querySelector("textarea").focus();
    ui.addEventListener("click", function (e) {
      var a = e.target.getAttribute("data-a");
      if (a === "cancel") { ui.remove(); ui = null; }
      if (a === "shot") { ui.style.display = "none"; capture().then(function (d) { shot = d; ui.style.display = ""; e.target.textContent = d ? "Screenshot added" : "No screenshot"; }); }
      if (a === "send") {
        var said = ui.querySelector("textarea").value.trim();
        if (!said) { ui.querySelector("textarea").focus(); return; }
        e.target.disabled = true; e.target.textContent = "Sending…";
        send({ path: location.pathname, componentStack: stack, element: elementId(el), said: said, build: cfg.build || "?", session: session(), user: cfg.user || "", screenshot: shot })
          .then(function (r) { ui.querySelector("h3").textContent = r.ok ? "Sent. Thank you." : "Could not send: " + (r.error || "error"); setTimeout(function () { if (ui) { ui.remove(); ui = null; } }, 1800); });
      }
    });
  }

  function send(report) {
    var u = new URL(cfg.url); u.searchParams.set("project", cfg.project);
    return fetch(u.toString(), { method: "POST", headers: { "Content-Type": "application/json", "X-ShakeFix-Report": cfg.key || "" }, body: JSON.stringify(report) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, error: j.error, issueKey: j.issueKey }; }); })
      .catch(function (e) { return { ok: false, error: e.message }; });
  }

  // Shake detection: a strong change in acceleration, twice within a second.
  function listenForShake() {
    var lastT = 0, hits = 0;
    window.addEventListener("devicemotion", function (e) {
      var a = e.accelerationIncludingGravity; if (!a) return;
      var m = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z), now = Date.now();
      if (m > 24) { hits = now - lastT < 1000 ? hits + 1 : 1; lastT = now; if (hits >= 2) { hits = 0; startReport(); } }
    });
  }

  window.ShakeFix = {
    init: function (options) {
      cfg = options || {};
      if (!cfg.url || !cfg.project) throw new Error("ShakeFix.init needs url and project");
      css();
      if (cfg.button !== false) { var b = document.createElement("button"); b.className = "sfx-btn"; b.textContent = "Report a problem"; b.onclick = startReport; document.body.appendChild(b); }
      document.addEventListener("keydown", function (e) { if (e.ctrlKey && e.shiftKey && (e.key === "K" || e.key === "k")) startReport(); });
      listenForShake();
    },
    report: startReport,
  };
})();
