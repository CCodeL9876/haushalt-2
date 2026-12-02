// Auftakt beim Öffnen: Das Hüsli liegt wie das Startbild von iOS über der App, sein Fenster leuchtet kurz auf, es steigt
// weg, darunter zeichnet sich «Heute» ein (css/styles.css :root[data-intro="play"]). Rund eine Sekunde, Antippen
// überspringt, automatisch nie bei «Bewegung reduzieren».
// Häufigkeit pro Gerät (App-Einstellungen → Darstellung → Auftakt): bei jedem Öffnen, einmal pro Tag (Standard) oder aus.
// «Öffnen» ist der Kaltstart (js/palette-boot.js legt das Hüsli sofort hin, dieses Modul startet ihn gleich) und die Rückkehr aus dem Hintergrund nach
// mehr als 5 Minuten – am iPhone bleibt die App oft im Speicher und wird beim Antippen nur wieder nach vorne geholt.

export const INTRO_MODES = [['always', 'Bei jedem Öffnen'], ['daily', 'Einmal pro Tag'], ['off', 'Aus']];
const MODE_KEY = 'haushalt.introMode';
const DAY_KEY = 'haushalt.introDay';
const AWAY_MS = 5 * 60 * 1000;
const root = document.documentElement;
const el = document.getElementById('intro');
let timer;
let hiddenAt = 0;

const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const introMode = () => (INTRO_MODES.some(([id]) => id === read(MODE_KEY)) ? read(MODE_KEY) : 'daily');
export function setIntroMode(mode) {
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* privates Fenster */ }
}

let waveTimers = [];

export function endIntro() {
  clearTimeout(timer);
  waveTimers.forEach(clearTimeout);
  root.removeAttribute('data-intro');
  root.removeAttribute('data-wave');
}

// mark: als «heute gezeigt» merken (nur beim echten Öffnen, nicht beim Ansehen in den Einstellungen)
function run(mark) {
  if (!el) return;
  if (mark) { try { localStorage.setItem(DAY_KEY, today()); } catch { /* privates Fenster */ } }
  clearTimeout(timer);
  root.setAttribute('data-intro', 'wait');
  void el.offsetWidth; // Layout erzwingen, damit die Animationen sicher von vorne beginnen (auch beim Wiederholen)
  root.setAttribute('data-intro', 'play');
  // Die grüne Welle unter dem Gruss zeichnet sich ein, sobald «Heute» steht (eigenes Signal, damit ein Neuzeichnen
  // während des Auftakts sie höchstens neu startet statt sie zu verschlucken)
  waveTimers.forEach(clearTimeout);
  waveTimers = [setTimeout(() => root.setAttribute('data-wave', ''), 750)];
  timer = setTimeout(endIntro, 1750);
}

// Soll beim Öffnen ein Auftakt laufen?
const due = () => !reduced() && introMode() !== 'off' && (introMode() === 'always' || read(DAY_KEY) !== today());

// Beim Start sofort, unabhängig von Anmeldung und Laden der Daten (die App zeichnet sich darunter fertig).
// Früher wartete der Auftakt auf das erste Zeichnen – kam das spät oder mehrmals, ruckelte oder fehlte er.
export function playIntro() { /* läuft schon beim Laden dieses Moduls, siehe unten */ }

// App-Einstellungen → «Jetzt ansehen» (ausdrücklich angetippt: läuft auch bei «Bewegung reduzieren»)
export function replayIntro() {
  run(false);
}

if (el) {
  el.addEventListener('click', endIntro);
  if (root.getAttribute('data-intro') === 'wait') run(true);
}

// Zurück aus dem Hintergrund: nach mehr als 5 Minuten gilt das als Öffnen
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  const away = hiddenAt && Date.now() - hiddenAt > AWAY_MS;
  hiddenAt = 0;
  if (!away || root.hasAttribute('data-intro') || document.querySelector('#gate:not([hidden])')) return;
  if (due()) run(true);
});
