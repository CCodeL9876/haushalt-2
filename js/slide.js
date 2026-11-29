// «Zum Starten schieben» (wie «Ausschalten» am iPhone): Knopf [data-slide-knob] in einer Leiste [data-slide] nach
// rechts ziehen. Bis fast ans Ende gezogen → der versteckte Knopf [data-slide-done] wird ausgelöst (dessen data-action
// läuft wie bei jedem anderen Knopf über die Ansicht). Sonst springt der Knopf zurück. Nur Antippen: kurzer Hinweis-
// Schubs. Tastatur/VoiceOver (Klick ohne Zeiger) löst direkt aus.

const PAD = 5; // Innenabstand der Leiste (css/styles.css .slide)

export function setupSlide(root) {
  let s = null;

  const finish = (track) => {
    track.classList.add('is-done');
    setTimeout(() => track.querySelector('[data-slide-done]')?.click(), 140);
  };
  const reset = (track) => {
    track.classList.remove('is-dragging');
    track.style.removeProperty('--dx');
    track.style.removeProperty('--p');
  };

  root.addEventListener('pointerdown', (e) => {
    const knob = e.target.closest('[data-slide-knob]');
    if (!knob) return;
    const track = knob.closest('[data-slide]');
    const max = track.clientWidth - knob.offsetWidth - 2 * PAD;
    s = { knob, track, id: e.pointerId, x: e.clientX, max, dx: 0 };
    try { knob.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ }
    track.classList.add('is-dragging');
    e.preventDefault();
  });

  root.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    s.dx = Math.min(Math.max(e.clientX - s.x, 0), s.max);
    s.track.style.setProperty('--dx', `${s.dx}px`);
    s.track.style.setProperty('--p', String(s.dx / s.max));
  });

  const end = (e) => {
    if (!s || e.pointerId !== s.id) return;
    const { track, dx, max } = s;
    s = null;
    track.classList.remove('is-dragging');
    if (dx >= max * 0.88) {
      track.style.setProperty('--dx', `${max}px`);
      track.style.setProperty('--p', '1');
      finish(track);
    } else {
      reset(track);
      if (dx < 6) { // nur angetippt: zeigen, dass man schieben muss
        track.classList.remove('is-hint');
        void track.offsetWidth;
        track.classList.add('is-hint');
      }
    }
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);

  root.addEventListener('click', (e) => {
    const knob = e.target.closest('[data-slide-knob]');
    if (knob && e.detail === 0) finish(knob.closest('[data-slide]'));
  });
}
