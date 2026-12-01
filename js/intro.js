// Auftakt beim Öffnen (einmal pro Tag, entschieden in js/palette-boot.js): Das Hüsli liegt wie das Startbild von iOS
// über der App, sein Fenster leuchtet kurz auf, es steigt weg, darunter zeichnet sich «Heute» ein (css/styles.css
// :root[data-intro="play"]). Rund eine Sekunde, Antippen überspringt. Die App ist darunter längst fertig geladen.

const root = document.documentElement;
const el = document.getElementById('intro');
let done = false;

// Ende: Hüsli weg, Animationen aus (sie laufen nur unter data-intro)
export function endIntro() {
  if (done) return;
  done = true;
  root.removeAttribute('data-intro');
  el?.remove();
}

export function playIntro() {
  if (done || !root.hasAttribute('data-intro')) return endIntro();
  requestAnimationFrame(() => root.setAttribute('data-intro', 'play'));
  setTimeout(endIntro, 1700);
}

if (el) {
  el.addEventListener('click', endIntro);
  // Sicherheitsnetz: falls die App nicht startet (z. B. Anmeldung), nicht ewig verdecken
  if (root.hasAttribute('data-intro')) setTimeout(() => { if (root.getAttribute('data-intro') === 'wait') endIntro(); }, 2500);
}
