/* WTT – Anmeldung und Mitgliederbereich (nur Browser, WebCrypto).
   Ablauf: Benutzername -> salted SHA-256 findet den Eintrag; Passwort -> PBKDF2-SHA256 -> AES-GCM-Schlüssel
   entschlüsselt den privaten RSA-Schlüssel des Benutzers; damit wird der Inhaltsschlüssel (RSA-OAEP)
   entpackt; mit ihm werden alle Seiten (AES-GCM) entschlüsselt. Das Passwort wird nie gespeichert. */
(function () {
  "use strict";
  var SS = "wtt_sitzung";
  var enc = new TextEncoder(), dec = new TextDecoder();
  var $ = function (id) { return document.getElementById(id); };

  function b64d(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) { a[i] = b.charCodeAt(i); } return a; }
  function b64e(buf) { var a = new Uint8Array(buf), s = ""; for (var i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return btoa(s); }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function norm(s) { return s.normalize("NFKC"); }
  function cat(a, b) { var r = new Uint8Array(a.length + b.length); r.set(a, 0); r.set(b, a.length); return r; }

  function getJSON(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) { if (!r.ok) { throw new Error("laden"); } return r.json(); });
  }

  function userHash(salt, name) {
    return crypto.subtle.digest("SHA-256", cat(b64d(salt), enc.encode(norm(name.trim()).toLowerCase()))).then(hex);
  }
  function kek(pw, salt, iter) {
    return crypto.subtle.importKey("raw", enc.encode(norm(pw)), "PBKDF2", false, ["deriveKey"]).then(function (m) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64d(salt), iterations: iter }, m,
        { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    });
  }
  function aesDecrypt(key, blob) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(blob.iv) }, key, b64d(blob.ct));
  }

  // Alle Einträge prüfen (Laufzeit unabhängig davon, ob der Name existiert).
  function findUser(db, name) {
    return Promise.all(db.users.map(function (u) { return userHash(u.hs, name).then(function (h) { return h === u.h ? u : null; }); }))
      .then(function (r) { return r.filter(Boolean)[0] || null; });
  }

  function login(name, pw) {
    var db;
    return getJSON("assets/d/zugang.json").then(function (d) {
      db = d; return findUser(db, name);
    }).then(function (u) {
      if (!u) { // Scheinableitung, damit Fehler gleich lange dauern
        return kek(pw, db.users.length ? db.users[0].ks : "AAAAAAAAAAAAAAAAAAAAAA==", db.it || 600000).then(function () { throw new Error("auth"); });
      }
      return kek(pw, u.ks, u.it).then(function (k) { return aesDecrypt(k, u.pk); }).then(function (pk) {
        return crypto.subtle.importKey("pkcs8", pk, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
      }).then(function (priv) {
        return crypto.subtle.decrypt({ name: "RSA-OAEP" }, priv, b64d(u.w));
      });
    }).then(function (raw) {
      return { home: db.home, file: db.file, key: b64e(raw) };
    });
  }

  var areas = {}; // id -> {label, order, html}
  var session = null;

  function loadAreas(sess) {
    return crypto.subtle.importKey("raw", b64d(sess.key), "AES-GCM", false, ["decrypt"]).then(function (k) {
      return getJSON("assets/d/" + sess.file + ".json").then(function (blob) { return aesDecrypt(k, blob); });
    }).then(function (buf) { areas = JSON.parse(dec.decode(buf)); });
  }

  var pendingSec = null;
  function route() {
    var m = /^#\/([0-9a-f]{16})$/.exec(location.hash);
    var id = m && areas[m[1]] ? m[1] : session.home;
    var a = areas[id];
    var main = $("app-main");
    main.innerHTML = a.html;
    document.title = a.label + " | Workflow Tools for Traders";
    document.querySelectorAll("#site-nav a[data-id]").forEach(function (n) {
      if (n.getAttribute("data-id") === id) { n.setAttribute("aria-current", "page"); } else { n.removeAttribute("aria-current"); }
    });
    if (window.wttEnhance) { window.wttEnhance(main); }
    var sec = pendingSec; pendingSec = null;
    var t = sec && document.getElementById(sec);
    if (t) { t.scrollIntoView(); } else { window.scrollTo(0, 0); }
  }

  function show() {
    $("login-view").hidden = true;
    var view = $("app-view"); view.hidden = false;
    view.innerHTML = '<div id="app-main"></div>';
    var nav = $("site-nav"); nav.classList.remove("simple"); nav.innerHTML = "";
    Object.keys(areas).sort(function (x, y) { return areas[x].order - areas[y].order; }).forEach(function (id) {
      var a = document.createElement("a");
      a.href = "#/" + id; a.setAttribute("data-id", id); a.textContent = areas[id].label; nav.appendChild(a);
    });
    var out = document.createElement("button");
    out.type = "button"; out.className = "navbtn"; out.id = "logout"; out.textContent = "Abmelden";
    out.addEventListener("click", logout); nav.appendChild(out);
    var tg = document.querySelector(".nav-toggle"); if (tg) { tg.hidden = false; }
    document.body.addEventListener("click", function (e) {
      var l = e.target.closest && e.target.closest("a[data-sec]");
      if (!l || !$("app-main").contains(l)) { return; }
      pendingSec = l.getAttribute("data-sec");
      var target = (l.getAttribute("href") || "").replace(/^#/, "");
      if ("#" + target === location.hash || (!location.hash && target === "/" + session.home)) { e.preventDefault(); route(); }
    });
    window.addEventListener("hashchange", route);
    route();
  }

  function logout() {
    try { sessionStorage.removeItem(SS); } catch (e) { /* nichts */ }
    areas = {}; session = null;
    location.hash = "";
    location.reload();
  }

  function start(sess) {
    session = sess;
    return loadAreas(sess).then(show);
  }

  function err(msg) { var e = $("lg-err"); e.textContent = msg; e.hidden = false; }

  var form = $("login-form");
  if (!form) { return; }
  if (!window.crypto || !crypto.subtle) {
    err("Dein Browser unterstützt die Verschlüsselung hier nicht. Bitte öffne die Seite über https in einem aktuellen Browser.");
    $("lg-btn").disabled = true;
    return;
  }
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    $("lg-err").hidden = true;
    var n = $("lg-user").value, p = $("lg-pass").value;
    if (!n.trim() || !p) { err("Bitte Benutzername und Passwort eingeben."); return; }
    var btn = $("lg-btn"); btn.disabled = true; btn.textContent = "Prüfe …";
    login(n, p).then(function (sess) {
      try { sessionStorage.setItem(SS, JSON.stringify(sess)); } catch (e) { /* ohne Speicher: Sitzung nur im Tab */ }
      $("lg-pass").value = "";
      return start(sess);
    }).catch(function () {
      btn.disabled = false; btn.textContent = "Anmelden";
      err("Benutzername oder Passwort falsch.");
    });
  });

  var saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(SS) || "null"); } catch (e) { saved = null; }
  if (saved && saved.key && saved.file && saved.home) {
    start(saved).catch(function () {
      try { sessionStorage.removeItem(SS); } catch (e) { /* nichts */ }
      areas = {}; session = null;
    });
  }
})();
