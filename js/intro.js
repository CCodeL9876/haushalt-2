// Auftakt beim Öffnen (einmal pro Tag): Das Hüsli liegt wie das Startbild von iOS über der App, sein Fenster leuchtet
// kurz auf, es steigt weg, darunter zeichnet sich «Heute» ein (css/styles.css :root[data-intro="play"]). Rund eine
// Sekunde, Antippen überspringt, nie bei «Bewegung reduzieren».
// Ob der Tag schon einen Auftakt hatte, wird erst gemerkt, wenn er wirklich läuft – beim Kaltstart (js/palette-boot.js
// legt das Hüsli sofort hin) und wenn die App aus dem Hintergrund zurückkommt und inzwischen ein neuer Tag ist.

const KEY = 'haushalt.introDay';
const root = document.documentElement;
const el = document.getElementById('intro');
let timer;

const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const seenToday = () => { try { return localStorage.getItem(KEY) === today(); } catch { return true; } };

export function endIntro() {
  clearTimeout(timer);
  root.removeAttribute('data-intro');
}

function run() {
  if (!el) return;
  try { localStorage.setItem(KEY, today()); } catch { /* privates Fenster */ }
  clearTimeout(timer);
  root.setAttribute('data-intro', 'wait');
  void el.offsetWidth; // Layout erzwingen, damit die Animationen sicher von vorne beginnen (auch beim Wiederholen)
  root.setAttribute('data-intro', 'play');
  timer = setTimeout(endIntro, 1700);
}

// Nach dem ersten Zeichnen der App (js/app.js): läuft nur, wenn palette-boot.js das Hüsli hingelegt hat
export function playIntro() {
  if (root.getAttribute('data-intro') === 'wait') run();
}

// App-Einstellungen → «Auftakt ansehen» (ausdrücklich angetippt: läuft auch bei «Bewegung reduzieren»)
export function replayIntro() {
  run();
}

if (el) {
  el.addEventListener('click', endIntro);
  // Falls die App nicht startet (z. B. Anmeldung): das Hüsli nicht ewig liegen lassen
  setTimeout(() => { if (root.getAttribute('data-intro') === 'wait') endIntro(); }, 2500);
}

// Am Morgen aus dem Hintergrund zurück (die App wurde nicht neu geladen): Auftakt, falls heute noch keiner lief
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !reduced() && !seenToday() && !root.hasAttribute('data-intro') && !document.querySelector('#gate:not([hidden])')) run();
});
