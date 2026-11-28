(function () {
  "use strict";

  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("nav-menu");

  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var isOpen = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
    });

    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  var yearEls = document.querySelectorAll("[data-year]");
  var year = new Date().getFullYear();
  yearEls.forEach(function (el) {
    el.textContent = String(year);
  });

  // --- Language switch (IT / EN). The HTML is English; Italian replaces it on request. ---
  var IT = {
    "skip": "Vai al contenuto",
    "menu": "Menu",
    "nav.studio": "Studio 3D",
    "nav.analytics": "Analisi",
    "nav.mobile": "Web e telefono",
    "nav.login": "Accedi",
    "nav.signup": "Registrati",
    "hero.kicker": "Studio indoor 3D &middot; Analisi atletica",
    "hero.title": "Strade 3D leggere.<br />\n              <span class=\"text-gradient\">Analisi da professionisti.</span>",
    "hero.lead": "Pedala tra New York, Roma, Parigi o una valle alpina con un HUD senza cornici e il controllo ERG FTMS automatico, poi analizza ogni watt, zona e traccia GPS in un unico studio.",
    "hero.demo": "Prova la demo &rarr;",
    "hero.apk": "Scarica l'APK Android",
    "studio.kicker": "Grafica 3D e HUD",
    "studio.title": "Pensato per chiarezza, velocità e GPU leggere",
    "studio.desc": "Niente download da 10 GB né riquadri che coprono la vista. VeloLab genera mondi low-poly stilizzati in Three.js, con testi senza cornici ancorati ai bordi dello schermo.",
    "world.valley": "Valle",
    "world.rome": "Roma",
    "world.paris": "Parigi",
    "mood.day": "Giorno",
    "mood.golden": "Tramonto",
    "mood.mist": "Nebbia",
    "mood.night": "Notte",
    "row1.h": "Quattro città con monumenti iconici",
    "row1.p": "Pedala davanti all'Empire State Building, alla Statua della Libertà, al Colosseo, alla cupola di San Pietro, alla Tour Eiffel e all'Arco di Trionfo, con le finestre illuminate di notte.",
    "row2.h": "Ciclista animato e partenza a pedalate",
    "row2.p": "Un ciclista animato pedala a tempo con la tua velocità mentre supera altri corridori. Inizia a pedalare sul trainer FTMS e la sessione parte da sola, senza toccare lo schermo.",
    "row3.h": "HUD senza cornici e 12 allenamenti strutturati",
    "row3.p": "Potenza e watt obiettivo ad alto contrasto, leggibili su qualunque cielo. Scegli tra 12 allenamenti inclusi o carica un file Zwift <code>.zwo</code>, premi <code>H</code> per liberare la strada o passa alla modalità Classica quando vuoi.",
    "row4.h": ".FIT con GPS virtuale e archivio permanente",
    "row4.p": "Ogni sessione include nel file <code>.fit</code> un vero giro GPS panoramico, resta salvata in VeloLab con la protezione dai doppioni tra fonti diverse e si carica su Intervals.icu con un clic.",
    "maps.kicker": "Mappe interattive e telemetria",
    "maps.title": "Ogni salita, watt e percorso sincronizzati in tempo reale",
    "maps.p": "Apri qualsiasi attività, registrata in VeloLab o sincronizzata da Intervals.icu, Strava e file Garmin <code>.fit</code>, per esplorare mappe GPS Leaflet interattive insieme ad altitudine, potenza, velocità, frequenza cardiaca e cadenza.",
    "maps.dt1": "Livelli mappa",
    "maps.dd1": "Stradale, satellite e OSM",
    "maps.dt2": "Archivio",
    "maps.dd2": "Offline e nel database",
    "maps.dt3": "Sincronizzazione",
    "zones.kicker": "Zone, W'bal e forma a 180 giorni",
    "zones.title": "Fisiologia approfondita senza fogli di calcolo",
    "zones.p": "Segui il tempo nelle 7 zone di potenza di Coggan, la riserva anaerobica <strong>W'bal</strong> stimata dalla tua curva di potenza critica e l'andamento a 180 giorni di CTL/ATL, HRV, sonno e disaccoppiamento aerobico.",
    "zones.dt1": "Finestra fitness",
    "zones.dd1": "CTL / ATL su 180 giorni",
    "zones.dt2": "Anaerobico",
    "zones.dd2": "W'bal live e a fine uscita",
    "zones.dt3": "Doppioni",
    "zones.dd3": "Nessun caricamento doppio",
    "mob.kicker": "Webapp e app per telefono",
    "mob.title": "Lo studio completo sul computer, un allenamento veloce sul telefono",
    "mob.desc": "Sul computer apri la webapp in Chrome o Edge: strada 3D, analisi e piano di allenamento senza installare nulla. Sul telefono l'app Android resta semplice: la prontezza di oggi, le tue uscite e una schermata solo dati per collegare i rulli via Bluetooth LE e partire subito. Strava e l'accesso con Google funzionano in entrambe.",
    "dl.apk.meta": "~5 MB &middot; BLE nativo",
    "dl.apk.link": "Scarica &darr;",
    "dl.web": "Webapp",
    "dl.web.link": "Apri &#8599;",
    "mob.foot": "Open source con licenza MIT su <a href=\"https://github.com/frr0/VeloPulse\">GitHub</a>. Il progetto Xcode per iOS è allegato a ogni release.",
    "foot.studio": "Studio 3D",
    "foot.analytics": "Analisi",
    "foot.download": "Scarica",
    "foot.terms": "Termini",
    "title": "VeloLab | Studio di ciclismo indoor 3D e analisi atletica",
    "description": "VeloLab unisce una strada 3D leggera a schermo intero e un HUD senza cornici a telemetria dettagliata, mappe GPS interattive e un’app Android nativa."
  };
  var STORAGE_KEY = "velopulse_lang";
  var english = {};
  var englishTitle = document.title;
  var descMeta = document.querySelector('meta[name="description"]');
  var englishDesc = descMeta ? descMeta.getAttribute("content") : "";

  document.querySelectorAll("[data-i18n]").forEach(function (el) {
    english[el.getAttribute("data-i18n")] = el.innerHTML;
  });

  function savedLang() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "it" || saved === "en") return saved;
    } catch (e) {
      /* storage unavailable */
    }
    var nav = (navigator.language || "").toLowerCase();
    return nav.indexOf("it") === 0 ? "it" : "en";
  }

  function applyLang(lang) {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var key = el.getAttribute("data-i18n");
      el.innerHTML = lang === "it" && IT[key] ? IT[key] : english[key];
    });
    document.title = lang === "it" ? IT.title : englishTitle;
    if (descMeta) descMeta.setAttribute("content", lang === "it" ? IT.description : englishDesc);
    document.querySelectorAll(".lang-toggle [data-lang]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-lang") === lang ? "true" : "false");
    });
    // The web app opens in the same language.
    document.querySelectorAll('a[href*="workers.dev"]').forEach(function (link) {
      var url = new URL(link.href);
      url.searchParams.set("lang", lang);
      link.href = url.toString();
    });
  }

  document.querySelectorAll(".lang-toggle [data-lang]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var lang = btn.getAttribute("data-lang");
      try {
        localStorage.setItem(STORAGE_KEY, lang);
      } catch (e) {
        /* storage unavailable */
      }
      applyLang(lang);
    });
  });

  applyLang(savedLang());
})();
