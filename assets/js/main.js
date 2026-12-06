/* WTT-Webseite – minimales JS, kein Build-Schritt.
   window.wttEnhance(root): Videos (Zwei-Klick-YouTube, erst nach Klick wird der Player von
   youtube-nocookie.com geladen) und Einblenden beim Scrollen für neu eingefügte Inhalte. */
(function () {
  "use strict";

  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  var ID_RE = /^[A-Za-z0-9_-]{11}$/;
  var io = null;
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function videos(root) {
    root.querySelectorAll(".video-embed[data-youtube-id]").forEach(function (box) {
      if (box.getAttribute("data-bound")) { return; }
      box.setAttribute("data-bound", "1");
      var id = (box.getAttribute("data-youtube-id") || "").trim();
      if (!ID_RE.test(id)) { return; }
      var card = box.closest(".video");
      var title = box.getAttribute("data-title") || "Video der Lernreihe";
      if (card) { card.setAttribute("data-ready", "true"); }
      var status = card && card.querySelector(".status");
      if (status) { status.textContent = "verfügbar"; }
      box.textContent = "";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "playbtn";
      btn.setAttribute("aria-label", "Video abspielen: " + title);
      btn.innerHTML = '<span class="tri" aria-hidden="true"></span>' +
        "<span>Video abspielen</span>" +
        "<small>Beim Abspielen wird eine Verbindung zu YouTube (youtube-nocookie.com) aufgebaut.</small>";
      btn.addEventListener("click", function () {
        var f = document.createElement("iframe");
        f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0";
        f.title = title;
        f.allow = "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen";
        f.setAttribute("allowfullscreen", "");
        f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
        box.textContent = "";
        box.appendChild(f);
      });
      box.appendChild(btn);
    });
  }

  function reveal(root) {
    var els = root.querySelectorAll(".reveal:not(.in)");
    if (!("IntersectionObserver" in window) || calm) {
      els.forEach(function (e) { e.classList.add("in"); });
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    }
    els.forEach(function (e) { io.observe(e); });
  }

  window.wttEnhance = function (root) { root = root || document; videos(root); reveal(root); };
  window.wttEnhance(document);
})();
