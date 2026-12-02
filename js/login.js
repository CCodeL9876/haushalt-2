// Anmeldung wie bei Mallorca:
//  1. Link öffnen (…/#haushalt=<geheimer Schlüssel>) – ohne Link kommt man nicht hinein
//  2. Zugangscode eingeben (einmal pro Gerät, wird gemerkt)
//  3. „Wer bist du?“ – sich aus der Liste wählen oder neu eintragen (einmal pro Gerät)
// Danach zeigen die Initialen oben rechts, wer an diesem Gerät angemeldet ist; antippen = wechseln oder abmelden.
// Ohne eingerichtetes Supabase (js/config.js) entfällt das alles: Die App läuft lokal mit Beispieldaten.

import { AccessError, Remote, sharingConfigured, validCodeChars } from './remote.js';
import { cachedName, hasCache, MEMBER_COLORS, session, startLocal, startShared, state, uid, update } from './store.js';
import { keyFromText, loadSession, logout, myMemberId, saveSession, setMyMemberId, takeKeyFromUrl } from './session.js';
import { AVATARS, avatar, avatarFile, avatarSrc, closeSheet, esc, icon, initials, openSheet, safeColor, toast } from './ui.js';
import { disablePush, refreshPush } from './push.js';
import { endIntro } from './intro.js';

const gate = document.getElementById('gate');
const appParts = ['.topbar', '#view', '#tabbar'].map((sel) => document.querySelector(sel));
let onReady = null;
let started = false;

export const currentMember = () =>
  (session.mode === 'shared' && state.members.find((m) => m.id === myMemberId(session.key))) || null;

// ---------- Ablauf ----------

export async function boot(ready) {
  onReady = ready;
  if (!sharingConfigured()) {
    startLocal();
    return finish();
  }
  const fromUrl = takeKeyFromUrl();
  // Link zu einem anderen Haushalt als bisher: dessen Code ist noch nicht bekannt
  if (fromUrl && fromUrl !== loadSession().key) saveSession(fromUrl, '');
  const { key, code } = loadSession();
  if (!key) return showNoLink();
  if (!code) return showCode(key);
  return connect(key, code);
}

async function connect(key, code) {
  showGate(`<p class="gate-text">Verbinde …</p>`, { keepIntro: true });
  const remote = new Remote(key, code);
  try {
    const name = await remote.login();
    saveSession(key, code);
    await startShared(remote, name);
  } catch (err) {
    if (err instanceof AccessError && err.status === 'unknown') {
      saveSession(null, '');
      return showNoLink('Zu diesem Link gibt es keinen Haushalt. Bitte den aktuellen Link öffnen.');
    }
    if (err instanceof AccessError) return showCode(key, loadSession().code ? 'Der gespeicherte Code stimmt nicht mehr. Bitte den aktuellen Code eingeben.' : 'Dieser Code stimmt nicht.', true);
    // Keine Verbindung: mit dem letzten Stand dieses Geräts weiter, sofern man hier schon angemeldet war
    if (hasCache(key) && code === loadSession().code) {
      await startShared(remote, cachedName(key), { offline: true });
      toast('Offline – du siehst den letzten Stand');
    } else {
      return showCode(key, `Keine Verbindung (${err.message}). Bitte später nochmals versuchen.`);
    }
  }
  return finish();
}

function finish() {
  if (session.mode === 'shared' && !currentMember()) return showWho();
  hideGate();
  renderMe();
  if (!started) {
    started = true;
    onReady();
  }
}

// Läuft bei jedem Neuzeichnen: Wurde die eigene Person (auf einem anderen Gerät) entfernt, gleich neu wählen.
export function ensureMe() {
  renderMe();
  if (started && gate.hidden && session.mode === 'shared' && !currentMember()) showWho();
}

// ---------- Vollbild vor der App ----------

// Das App-Symbol dieses Geräts (Standard «Hüsli», gesetzt in js/palette-boot.js) statt eines gezeichneten Hauses
const appIconSrc = () => document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') || 'assets/icon-huesli-180.png';

// keepIntro: «Verbinde …» bei jedem Start im gemeinsamen Haushalt – der Auftakt (js/intro.js) läuft darüber weiter.
// Nur wenn man etwas eingeben muss (Code, «Wer bist du?», kein Link), endet er sofort.
function showGate(html, { keepIntro = false } = {}) {
  if (!keepIntro) endIntro();
  gate.innerHTML = `<div class="gate-inner">
      <img class="gate-logo" src="${appIconSrc()}" alt="" width="80" height="80">
      ${html}
    </div>`;
  gate.hidden = false;
  appParts.forEach((el) => { el.inert = true; });
  closeSheet();
}

function hideGate() {
  gate.hidden = true;
  gate.innerHTML = '';
  appParts.forEach((el) => { el.inert = false; });
}

function showNoLink(error = '') {
  showGate(`
    <h1 class="gate-title">Haushalt</h1>
    <p class="gate-text">Öffne den Link, den du für euren Haushalt bekommen hast – oder füge ihn hier ein.</p>
    <form class="gate-form" id="gate-form">
      <input class="input" name="link" placeholder="Link einfügen" autocomplete="off" autocapitalize="off" spellcheck="false" required>
      <p class="gate-error" role="alert">${esc(error)}</p>
      <button type="submit" class="btn btn-primary btn-block">Weiter</button>
    </form>`);
  gate.querySelector('#gate-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const key = keyFromText(e.target.elements.link.value);
    if (!key) {
      gate.querySelector('.gate-error').textContent = 'Das ist kein gültiger Haushalt-Link.';
      return;
    }
    saveSession(key, '');
    showCode(key);
  });
}

function showCode(key, error = '', shake = false) {
  showGate(`
    <h1 class="gate-title">Zugangscode</h1>
    <p class="gate-text">Dieser Haushalt ist geschützt. Den Code musst du auf diesem Gerät nur einmal eingeben.</p>
    <form class="gate-form ${shake ? 'is-shaking' : ''}" id="gate-form">
      <input class="input" type="password" name="code" placeholder="Code" autocomplete="current-password" autocapitalize="off" spellcheck="false" required>
      <label class="check-field small"><input type="checkbox" name="show"> Code anzeigen</label>
      <p class="gate-error" role="alert">${esc(error)}</p>
      <button type="submit" class="btn btn-primary btn-block">Öffnen</button>
    </form>`);
  const form = gate.querySelector('#gate-form');
  const input = form.elements.code;
  form.elements.show.addEventListener('change', (e) => { input.type = e.target.checked ? 'text' : 'password'; });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = input.value.trim();
    if (!code) return;
    if (!validCodeChars(code)) {
      form.querySelector('.gate-error').textContent = 'Der Code enthält Zeichen, die hier nicht gehen (z. B. Umlaute).';
      return;
    }
    connect(key, code);
  });
  if (shake) navigator.vibrate?.(120);
  setTimeout(() => input.focus(), 50);
}

const memberButtons = (currentId) => state.members.map((m) => `
  <button type="button" class="who-btn" data-who="${esc(m.id)}" aria-pressed="${m.id === currentId}">
    ${avatar(m)}
    <span>${esc(m.name)}</span>
  </button>`).join('');

function showWho() {
  showGate(`
    <h1 class="gate-title">Wer bist du?</h1>
    <p class="gate-text">Einmal pro Gerät: Wähle dich aus${state.members.length ? '' : ' – oder trage dich ein'}. Danach bist du z. B. bei „Bezahlt von“ schon vorausgewählt.</p>
    ${state.members.length ? `<div class="who-list">${memberButtons(null)}</div>` : ''}
    <form class="gate-form" id="gate-form">
      <label class="field"><span>${state.members.length ? 'Neu dabei? Dein Name' : 'Dein Name'}</span>
        <input class="input" name="name" maxlength="30" autocomplete="given-name" required>
      </label>
      <p class="gate-error" role="alert"></p>
      <button type="submit" class="btn btn-primary btn-block">Das bin ich</button>
    </form>`);
  gate.querySelector('.who-list')?.addEventListener('click', (e) => {
    const id = e.target.closest('[data-who]')?.dataset.who;
    if (id) chooseMe(id);
  });
  gate.querySelector('#gate-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim();
    if (name) chooseMe(addMember(name).id);
  });
}

// Gibt es den Namen schon (z. B. auf einem anderen Gerät angelegt), diese Person nehmen – kein Doppeleintrag
export function addMember(name) {
  const existing = state.members.find((m) => m.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const member = { id: uid(), name: name.slice(0, 30), color: MEMBER_COLORS[state.members.length % MEMBER_COLORS.length], createdAt: Date.now() };
  update((s) => { s.members.push(member); });
  return member;
}

function chooseMe(id) {
  setMyMemberId(session.key, id);
  const wasStarted = started;
  finish();
  if (wasStarted) {
    toast(`Hallo ${currentMember()?.name}!`);
    refreshPush(id); // Mitteilungen dieses Geräts gehören jetzt zu dieser Person (z. B. „ToDo zugewiesen“)
  }
}

// Auswahl im Profil-Fenster: Initialen oder eines der Bilder
const picOptions = (me) => [
  `<button type="button" class="pic-opt" data-sheet-action="pic" data-pic="" aria-pressed="${!avatarSrc(me)}" aria-label="Initialen"><span class="avatar" style="background:${safeColor(me.color)}">${esc(initials(me.name))}</span></button>`,
  ...AVATARS.map((id, n) => `<button type="button" class="pic-opt" data-sheet-action="pic" data-pic="${id}" aria-pressed="${me.pic === id}" aria-label="Bild ${n + 1}"><img src="${avatarFile(id)}" alt=""></button>`),
].join('');

// ---------- Initialen oben rechts ----------

const meBtn = document.getElementById('btn-me');

// Im gemeinsamen Haushalt gibt es oben nur einen Knopf: die Initialen. Die App-Einstellungen sind im Fenster
// dahinter (zuoberst). Ohne gemeinsamen Haushalt bleibt das Zahnrad.
const settingsBtn = document.getElementById('btn-settings');

function renderMe() {
  meBtn.hidden = session.mode !== 'shared';
  settingsBtn.hidden = !meBtn.hidden;
  if (meBtn.hidden) return;
  const me = currentMember();
  const pic = avatarSrc(me);
  if (pic) meBtn.innerHTML = `<img src="${pic}" alt="">`;
  else meBtn.textContent = me ? initials(me.name) : '?';
  meBtn.classList.toggle('has-pic', !!pic);
  meBtn.style.background = me && !pic ? safeColor(me.color) : '';
  meBtn.title = me ? `${me.name}${session.offline ? ' (offline)' : ''}: Profil und Einstellungen` : 'Wer bist du? Profil und Einstellungen';
  meBtn.setAttribute('aria-label', meBtn.title);
  meBtn.classList.toggle('is-offline', session.offline);
}

function addAndChoose(form) {
  const name = form.elements.name.value.trim();
  if (!name) return form.elements.name.focus();
  closeSheet();
  chooseMe(addMember(name).id);
}

meBtn.addEventListener('click', () => {
  const me = currentMember();
  openSheet({
    title: me ? me.name : 'Wer bist du?',
    body: `
      <button type="button" class="btn btn-block me-settings" data-sheet-action="settings">${icon('settings', 'icon-sm')} App-Einstellungen</button>
      ${me ? `<div class="field"><span>Dein Profilbild</span><div class="pic-pick">${picOptions(me)}</div></div>` : ''}
      <p class="muted small">Haushalt „${esc(session.name)}“${session.offline ? ' · offline, Änderungen werden nachgeholt' : ''} · antippen zum Wechseln</p>
      <div class="who-list">${memberButtons(me?.id)}</div>
      <div class="add-row" style="margin-top:14px">
        <input class="input" name="name" placeholder="Neu dabei? Name" maxlength="30" autocomplete="off">
        <button type="button" class="btn btn-primary" data-sheet-action="add" aria-label="Person hinzufügen">${icon('plus')}</button>
      </div>`,
    footer: `<button type="button" class="btn btn-danger btn-block" data-sheet-action="logout">Auf diesem Gerät abmelden</button>`,
    // Enter im Namensfeld
    onSubmit(_, form) {
      addAndChoose(form);
      return false;
    },
    actions: {
      settings() { closeSheet(); settingsBtn.click(); },
      // Profilbild wählen: gilt für alle im Haushalt (Initialen in Listen, Zuweisungen, Abrechnung …)
      pic(btn) {
        const pic = btn.dataset.pic;
        update((s) => { const m = s.members.find((x) => x.id === me.id); if (!m) return; if (pic) m.pic = pic; else delete m.pic; });
        renderMe();
        document.querySelector('#sheet .pic-pick').innerHTML = picOptions(currentMember());
        document.querySelector('#sheet .who-list').innerHTML = memberButtons(me.id);
      },
      add(_, form) { addAndChoose(form); },
      async logout() {
        if (!confirm('Auf diesem Gerät abmelden? Für die nächste Anmeldung braucht es wieder den Zugangscode.')) return;
        await disablePush().catch(() => {}); // sonst kämen weiter Mitteilungen dieses Haushalts
        logout();
        location.reload();
      },
    },
  });
  // Person antippen = wechseln
  document.querySelector('#sheet .who-list').addEventListener('click', (e) => {
    const id = e.target.closest('[data-who]')?.dataset.who;
    if (!id) return;
    closeSheet();
    chooseMe(id);
  });
});
