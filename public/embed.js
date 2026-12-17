/* Reviewslip booking embed — put Reviewslip's booking pages on any website.
 *
 *   <div data-reviewslip-booking data-venue="baanponglodge"></div>
 *   <script src="https://reviewslip.com/embed.js" async></script>
 *
 * Options, as data- attributes on the div:
 *   data-venue    a venue's Reviewslip address (slug): that venue only. Leave it
 *                 out for every listed venue, with the search bar.
 *   data-place    every venue, starting with this search ("Chiang Mai").
 *   data-room     one room type's number: that room only, as on a room's own
 *                 page. Needs data-venue.
 *   data-show     rooms (default) or events: the venue's What's On, every
 *                 event on sale with its tickets. Needs data-venue.
 *   data-event    one event's number: that event and its tickets only, as on
 *                 a gig's own page. Needs data-venue.
 *   data-mode     page (default): the booking pages in the page, as tall as
 *                 they are. button: a Book Now button that opens them over the
 *                 page, for a header, a room's page or anywhere short of room.
 *   data-label    the button's words. Default "Book Now" in data-lang.
 *   data-lang     en th zh ja ko es fr de it pt nl. Default: the page's own
 *                 <html lang>, else English.
 *   data-accent   the colour of the main buttons, as hex ("#1f4fa3").
 *   data-theme    light (default), dark, or auto to follow the visitor.
 *   data-height   the height before the page inside reports its own (px).
 *
 * The pages run in an iframe on reviewslip.com, so bookings, prices and
 * availability are Reviewslip's own and land on the venue's calendar, marked
 * as from the venue's website. In the page the frame grows to fit what is
 * inside it, and scrolls back into view when the guest moves to the next page;
 * over the page it fills the window and scrolls inside. Several embeds on one
 * page work independently.
 *
 * The button can be restyled from the host's own CSS: it is
 * button.reviewslip-book.
 */
(function () {
  "use strict";

  var script = document.currentScript;
  var ORIGIN = script ? new URL(script.src).origin : "https://reviewslip.com";
  var LANGS = ["en", "th", "zh", "ja", "ko", "es", "fr", "de", "it", "pt", "nl"];
  var BOOK = {
    en: "Book Now", th: "จองเลย", zh: "立即预订", ja: "予約する", ko: "지금 예약",
    es: "Reservar", fr: "Réserver", de: "Jetzt buchen", it: "Prenota", pt: "Reservar", nl: "Boek nu",
  };
  var CLOSE = {
    en: "Close", th: "ปิด", zh: "关闭", ja: "閉じる", ko: "닫기",
    es: "Cerrar", fr: "Fermer", de: "Schließen", it: "Chiudi", pt: "Fechar", nl: "Sluiten",
  };
  var frames = [];

  function langOf(el) {
    var asked = (el.getAttribute("data-lang") || document.documentElement.lang || "en")
      .toLowerCase()
      .split("-")[0];
    return LANGS.indexOf(asked) >= 0 ? asked : "en";
  }

  function accentOf(el) {
    var accent = (el.getAttribute("data-accent") || "").trim().replace(/^#/, "").toLowerCase();
    return /^([0-9a-f]{3}|[0-9a-f]{6})$/.test(accent) ? accent : "";
  }

  function srcOf(el) {
    var venue = (el.getAttribute("data-venue") || "").trim().toLowerCase();
    var place = (el.getAttribute("data-place") || "").trim();
    var room = (el.getAttribute("data-room") || "").trim();
    var show = (el.getAttribute("data-show") || "").trim().toLowerCase();
    var eventId = (el.getAttribute("data-event") || "").trim();
    var accent = accentOf(el);
    var lang = langOf(el);
    // English pages have no language prefix on reviewslip.com.
    var path = (lang === "en" ? "" : "/" + lang) + (venue ? "/stays/" + encodeURIComponent(venue) : "/stays");
    if (venue && /^\d{1,9}$/.test(eventId)) path += "/events/" + eventId;
    else if (venue && show === "events") path += "/events";
    var query = ["embed=1"];
    if (venue) query.push("venue=" + encodeURIComponent(venue));
    if (venue && /^\d{1,9}$/.test(room)) query.push("onlyroom=" + room);
    if (place && !venue) query.push("q=" + encodeURIComponent(place));
    if (accent) query.push("accent=" + accent);
    var theme = themeOf(el);
    if (theme !== "light") query.push("theme=" + theme);
    return ORIGIN + path + "?" + query.join("&");
  }

  function themeOf(el) {
    var theme = (el.getAttribute("data-theme") || "").toLowerCase();
    return theme === "dark" || theme === "auto" ? theme : "light";
  }

  /** Black or white on the accent, whichever reads. */
  function inkOn(hex) {
    var full = hex.length === 3 ? hex.replace(/./g, function (c) { return c + c; }) : hex;
    var lum = [0, 2, 4].map(function (i) {
      var v = parseInt(full.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2] > 0.179 ? "#111111" : "#ffffff";
  }

  /** The colour scheme the page inside declares for its theme. A frame whose
   *  scheme differs from its page's gets an opaque backdrop from the browser:
   *  a dark band under a light page. Set after any cssText, which resets it. */
  function schemeOf(el) {
    var theme = themeOf(el);
    return theme === "auto" ? "normal" : theme;
  }

  function makeFrame(el) {
    var iframe = document.createElement("iframe");
    iframe.src = srcOf(el);
    iframe.title = el.getAttribute("data-title") || "Book a stay";
    // The softphone's Call button needs the microphone; clipboard for copying
    // a booking reference.
    iframe.allow = "microphone; clipboard-write";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    return iframe;
  }

  /* -------------------------------------------------------------- in the page */

  function mountPage(el) {
    var iframe = makeFrame(el);
    var start = parseInt(el.getAttribute("data-height"), 10) || 720;
    iframe.style.cssText =
      "display:block;width:100%;border:0;background:transparent;height:" + start + "px;" +
      "transition:height .15s ease";
    iframe.style.colorScheme = schemeOf(el);
    el.innerHTML = "";
    el.appendChild(iframe);
    frames.push({ iframe: iframe, loaded: false, fixed: false });
  }

  /* ------------------------------------------------------- a button, then over */

  function mountButton(el) {
    var lang = langOf(el);
    var accent = accentOf(el) || "1f4fa3";
    var button = document.createElement("button");
    button.type = "button";
    button.className = "reviewslip-book";
    button.textContent = el.getAttribute("data-label") || BOOK[lang];
    button.style.cssText =
      "display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 20px;" +
      "border:0;border-radius:4px;background:#" + accent + ";color:" + inkOn(accent) + ";" +
      "font:600 15px/1.2 system-ui,-apple-system,'Segoe UI',sans-serif;cursor:pointer";
    el.innerHTML = "";
    el.appendChild(button);

    var overlay = null;
    var closeButton = null;
    var scrollWas = "";

    function close() {
      if (!overlay || overlay.style.display === "none") return;
      overlay.style.display = "none";
      document.documentElement.style.overflow = scrollWas;
      document.removeEventListener("keydown", onKey, true);
      button.focus();
    }

    function onKey(event) {
      if (event.key === "Escape") close();
    }

    function open() {
      if (!overlay) {
        var dark = themeOf(el) === "dark" ||
          (themeOf(el) === "auto" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
        overlay = document.createElement("div");
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.setAttribute("aria-label", button.textContent);
        overlay.style.cssText =
          "position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;" +
          "background:rgba(0,0,0,.55)";
        var panel = document.createElement("div");
        var wide = window.innerWidth >= 720;
        panel.style.cssText =
          "position:relative;overflow:hidden;background:" + (dark ? "#1c1c1c" : "#ffffff") + ";" +
          (wide
            ? "width:min(960px,calc(100vw - 48px));height:calc(100vh - 48px);border-radius:8px;" +
              "box-shadow:0 24px 64px rgba(0,0,0,.35)"
            : "width:100vw;height:100%");
        var iframe = makeFrame(el);
        iframe.style.cssText = "display:block;width:100%;height:100%;border:0";
        iframe.style.colorScheme = schemeOf(el);
        closeButton = document.createElement("button");
        closeButton.type = "button";
        closeButton.setAttribute("aria-label", CLOSE[langOf(el)]);
        closeButton.textContent = "×";
        closeButton.style.cssText =
          // Clear of the frame's scrollbar.
          "position:absolute;top:8px;right:24px;z-index:1;width:36px;height:36px;border:0;border-radius:50%;" +
          "background:rgba(0,0,0,.6);color:#fff;font:400 24px/36px system-ui,sans-serif;cursor:pointer";
        closeButton.addEventListener("click", close);
        // A click on the dimmed page beside the panel closes it, as people expect.
        overlay.addEventListener("click", function (event) {
          if (event.target === overlay) close();
        });
        panel.appendChild(iframe);
        panel.appendChild(closeButton);
        overlay.appendChild(panel);
        document.body.appendChild(overlay);
        // Height messages are ignored for this one: it fills the panel and
        // scrolls inside.
        frames.push({ iframe: iframe, loaded: false, fixed: true });
      }
      overlay.style.display = "flex";
      scrollWas = document.documentElement.style.overflow;
      document.documentElement.style.overflow = "hidden";
      document.addEventListener("keydown", onKey, true);
      closeButton.focus();
    }

    button.addEventListener("click", open);
  }

  /* ---------------------------------------------------------------- messages */

  window.addEventListener("message", function (event) {
    if (event.origin !== ORIGIN) return;
    var data = event.data || {};
    if (data.source !== "reviewslip") return;
    for (var i = 0; i < frames.length; i++) {
      var frame = frames[i];
      if (frame.iframe.contentWindow !== event.source) continue;
      if (frame.fixed) return;
      if (data.type === "height" && data.height > 0) {
        frame.iframe.style.height = Math.ceil(data.height) + "px";
      } else if (data.type === "navigate") {
        // Every page after the first: bring the frame's top into view, or the
        // guest lands half way down a page they never scrolled.
        if (frame.loaded) {
          var top = frame.iframe.getBoundingClientRect().top;
          if (top < 0 || top > window.innerHeight * 0.6) {
            frame.iframe.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
        frame.loaded = true;
      }
      return;
    }
  });

  function mount(el) {
    if (el.getAttribute("data-reviewslip-mounted")) return;
    el.setAttribute("data-reviewslip-mounted", "1");
    if ((el.getAttribute("data-mode") || "").toLowerCase() === "button") mountButton(el);
    else mountPage(el);
  }

  function mountAll() {
    var els = document.querySelectorAll("[data-reviewslip-booking]");
    for (var i = 0; i < els.length; i++) mount(els[i]);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountAll);
  else mountAll();
})();
