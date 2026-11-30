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
    "hero.title": "Pedala sui rulli,<br />\n              <span class=\"text-gradient\">poi studia ogni uscita.</span>",
    "hero.lead": "Una webapp per il computer e un'app per Android e iPhone. Allenamenti strutturati con controllo ERG automatico su una strada 3D leggera, poi potenza, zone, mappe e recupero da Intervals.icu, Strava e file Garmin.",
    "hero.demo": "Apri la webapp &rarr;",
    "hero.apk": "App per Android e iPhone",
    "studio.kicker": "Grafica 3D e HUD",
    "studio.title": "Pensato per chiarezza, velocità e GPU leggere",
    "studio.desc": "Niente download da 10 GB né riquadri che coprono la vista. Veloberg genera mondi low-poly stilizzati in Three.js, con testi senza cornici ancorati ai bordi dello schermo.",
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
    "row4.p": "Ogni sessione include nel file <code>.fit</code> un vero giro GPS panoramico, resta salvata in Veloberg con la protezione dai doppioni tra fonti diverse e si carica su Intervals.icu con un clic.",
    "maps.kicker": "Mappe interattive e telemetria",
    "maps.title": "Ogni attività con la sua mappa e la telemetria",
    "maps.p": "Apri qualsiasi attività, registrata in Veloberg o sincronizzata da Intervals.icu, Strava e file Garmin <code>.fit</code>, per esplorare mappe GPS Leaflet interattive insieme ad altitudine, potenza, velocità, frequenza cardiaca e cadenza.",
    "maps.dt1": "Livelli mappa",
    "maps.dd1": "Stradale, satellite e OSM",
    "maps.dt2": "Archivio",
    "maps.dd2": "Offline e nel database",
    "maps.dt3": "Sincronizzazione",
    "zones.kicker": "Zone, W'bal e forma a 180 giorni",
    "zones.title": "Zone, W'bal e forma senza fogli di calcolo",
    "zones.p": "Segui il tempo nelle 7 zone di potenza di Coggan, la riserva anaerobica <strong>W'bal</strong> stimata dalla tua curva di potenza critica e l'andamento a 180 giorni di CTL/ATL, HRV, sonno e disaccoppiamento aerobico.",
    "zones.dt1": "Finestra fitness",
    "zones.dd1": "CTL / ATL su 180 giorni",
    "zones.dt2": "Anaerobico",
    "zones.dd2": "W'bal live e a fine uscita",
    "zones.dt3": "Doppioni",
    "zones.dd3": "Nessun caricamento doppio",
    "str.kicker": "Tratti salvati",
    "str.title": "Scegli un tratto, rivedi ogni volta che l'hai fatto",
    "str.p": "Trascina su un qualsiasi grafico di un'attività: il tratto diventa arancione sulla mappa e sui grafici, con potenza, frequenza cardiaca e velocità. Salvalo con un nome e Veloberg lo cerca in tutte le tue uscite, con il grafico del tempo di ogni passaggio per vedere se stai andando più forte.",
    "str.dt1": "Selezione",
    "str.dd1": "Trascina sui grafici",
    "str.dt2": "Ricerca",
    "str.dd2": "Tutte le uscite con GPS",
    "str.dt3": "Risultato",
    "str.dd3": "Tempo di ogni passaggio",
    "hist.kicker": "Progressi sulle tue strade",
    "hist.title": "Tutti i passaggi in un grafico",
    "hist.p": "I tratti salvati sono in fondo a Fitness, sul web e sul telefono. Aprine uno per vedere il tempo di ogni passaggio per data, zoomare su un periodo e trovare il tuo tempo migliore evidenziato.",
    "lib.kicker": "Allenamenti e piani",
    "lib.title": "Una libreria di allenamenti e piani di allenamento",
    "lib.p": "24 allenamenti strutturati, dal recupero al VO2 max e ai test FTP, e 4 piani da 3 a 8 settimane. Aggiungi un allenamento a un giorno o un piano intero da un lunedì: finisce nel calendario e con un tocco lo pedali nello studio in ERG.",
    "lib.dt1": "Allenamenti",
    "lib.dd1": "24 in 7 categorie",
    "lib.dt2": "Piani",
    "lib.dd2": "Base, Sweet Spot, FTP, VO2",
    "lib.dt3": "Pedalare",
    "lib.dd3": "Direttamente nello studio",
    "mob.kicker": "App",
    "mob.title": "Webapp sul computer, app sul telefono",
    "mob.desc": "La webapp è lo studio completo: strada 3D, analisi e piano di allenamento in Chrome o Edge, senza installare nulla. L'app per Android e iPhone è più semplice: la prontezza di oggi, le tue uscite e una schermata solo dati per collegare i rulli via Bluetooth e pedalare. Accedi una volta e vedi lo stesso account ovunque; Strava e l'accesso con Google funzionano dappertutto.",
    "dl.apk.meta": "~5 MB &middot; BLE nativo",
    "dl.apk.link": "Scarica &darr;",
    "dl.web": "Webapp",
    "dl.web.link": "Apri &#8599;",
    "mob.foot": "L'app per iPhone non è sull'App Store: Sideloadly installa il file <code>.ipa</code> con il tuo Apple ID (con un ID gratuito va reinstallata ogni 7 giorni). Open source con licenza MIT su <a href=\"https://github.com/frr0/Veloberg\">GitHub</a>.",
    "foot.studio": "Studio 3D",
    "foot.analytics": "Analisi",
    "foot.download": "Scarica",
    "foot.terms": "Termini",
    "title": "Veloberg | Ciclismo indoor e analisi dell’allenamento",
    "description": "Veloberg: una webapp e un'app per Android e iPhone per pedalare sui rulli con lo smart trainer e studiare potenza, zone, mappe e recupero.",
    "dl.ipa.meta": "~2 MB &middot; Si installa con Sideloadly",
    "dl.apk.link2": "Scarica &darr;"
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
    document.querySelectorAll('a[href*="app.veloberg.cc"]').forEach(function (link) {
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
