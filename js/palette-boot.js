// Hell/Dunkel und App-Symbol dieses Geräts setzen, bevor die Seite gezeichnet wird (kein Aufflackern).
// Gewählt wird unter App-Einstellungen (js/views/einstellungen.js); gilt nur für dieses Gerät.
try {
  // Hell/Dunkel: „light“ oder „dark“ erzwingt es unabhängig vom iPhone; ohne Eintrag folgt die App dem iPhone
  var theme = localStorage.getItem('haushalt.theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
  // App-Symbol (App-Einstellungen → App-Symbol): iOS übernimmt es beim Hinzufügen zum Home-Bildschirm
  var appIcon = localStorage.getItem('haushalt.icon') || 'huesli';
  if (appIcon !== 'huesli') haushaltAppIcon(appIcon);
} catch (e) { /* privates Fenster: Standard-Design */ }

// Symbol für Home-Bildschirm und Browser-Tab setzen ('haus' = früheres Symbol)
function haushaltAppIcon(id) {
  var touch = document.querySelector('link[rel="apple-touch-icon"]');
  var fav = document.querySelector('link[rel="icon"]');
  if (touch) touch.href = id === 'haus' ? 'assets/icon-180.png' : 'assets/icon-' + id + '-180.png';
  if (fav) {
    fav.href = id === 'haus' ? 'assets/favicon.svg' : id === 'huesli' ? 'assets/favicon-huesli.png' : 'assets/favicon-' + id + '.svg';
    fav.type = id === 'huesli' ? 'image/png' : 'image/svg+xml';
  }
}

// Statusleiste (Uhr, Akku) der App vom Home-Bildschirm: Im dunklen Modus durchsichtig, damit der dunkle Hintergrund
// bis ganz oben reicht (Schrift dort weiss). Im hellen Modus wie gehabt – weisse Uhr auf hellem Grund wäre unlesbar.
// iOS liest das beim Start der App; nach einem Wechsel unter App-Einstellungen → Hell/Dunkel gilt es ab dem nächsten Start.
// Auch von js/views/einstellungen.js aufgerufen.
function haushaltStatusBar() {
  var forced = document.documentElement.getAttribute('data-theme');
  var dark = forced ? forced === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  var meta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (meta) meta.content = dark ? 'black-translucent' : 'default';
}
haushaltStatusBar();

// Auftakt (js/intro.js): je nach Einstellung bei jedem Öffnen, einmal pro Tag (Standard) oder aus; nie automatisch bei
// «Bewegung reduzieren». Hier schon vorbereitet, damit das Hüsli von Anfang an über der App liegt (kein Aufblitzen).
try {
  var d = new Date();
  var day = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  var mode = localStorage.getItem('haushalt.introMode') || 'daily';
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && mode !== 'off'
    && (mode === 'always' || localStorage.getItem('haushalt.introDay') !== day)) {
    document.documentElement.setAttribute('data-intro', 'wait'); // gemerkt wird erst, wenn er läuft (js/intro.js)
  }
} catch (e) { /* privates Fenster: kein Auftakt */ }
