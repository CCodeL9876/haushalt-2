// Fenster „App-Einstellungen“ (Knopf oben rechts): Liste nach Themen (Haushalt, Darstellung, Startseite, Listen, Geld,
// Daten) mit Unterseiten im selben Fenster.

import { changeCode, refresh, replaceAll, resetAll, session, state, update } from '../store.js';
import { personal, updatePersonal } from '../personal.js';
import { decryptBackup, encryptBackup, isEncrypted, saveFile } from '../backup.js';
import { DONE_DAYS, LEDGER_MONTHS } from '../cleanup.js';
import { reloadApp } from '../refresh.js';
import { openTerms } from '../terms.js';
import { cards, showCards } from '../cards.js';
import { openWaste, wasteKinds } from '../waste.js';
import { allCalendars, calendarsAvailable, homeHidden, openCalendars, setHomeHidden } from '../calendars.js';
import { addons, openTemplates, templates } from '../packliste.js';
import { wipePlan } from '../planung.js';
import { avatar, closeSheet, esc, icon, openSheet, toast } from '../ui.js';
import { INTRO_MODES, introMode, replayIntro, setIntroMode } from '../intro.js';
import { todayKey } from '../dates.js';
import { addMember, currentMember } from '../login.js';
import { currentSubscription, disablePush, enablePush, isIos, isStandalone, permission, pushConfigured, pushSupported, testPush } from '../push.js';
import { saveSession, shareLink } from '../session.js';
import { validCodeChars } from '../remote.js';
import { aisleLabel, aisleOrder } from '../aisles.js';
import {
  CELEBRATE_CHOICES, SOUNDS, STYLES, celebrate, celebrateMode, celebrateSound, celebrateStyle, playSound, setCelebrateMode, setCelebrateSound,
  setCelebrateStyle,
} from '../celebrate.js';

// Hell/Dunkel pro Gerät: 'auto' folgt der Einstellung des iPhones, 'light'/'dark' gilt immer (data-theme auf <html>,
// die Farben dafür stehen in css/styles.css)
const THEME_KEY = 'haushalt.theme';
const currentTheme = () => {
  try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; }
};
function applyTheme(mode) {
  try {
    if (mode === 'auto') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, mode);
  } catch { /* privates Fenster: gilt bis zum Neuladen */ }
  if (mode === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', mode);
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = bg;
  window.haushaltStatusBar?.(); // Statusleiste oben (js/palette-boot.js) – am iPhone ab dem nächsten Start der App
}
const themeHtml = () => {
  const cur = currentTheme();
  return [['auto', 'Auto'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([id, label]) => `
    <button type="button" class="seg-btn" data-sheet-action="theme" data-id="${id}" aria-pressed="${id === cur}">${label}</button>`).join('');
};

// App-Symbol pro Gerät (js/palette-boot.js setzt es beim Start): Hüsli (Standard, mit Higgsfield erzeugt), Schlüssel, Einkaufstasche, früheres Haus
const ICON_KEY = 'haushalt.icon';
const APP_ICONS = [['huesli', 'Hüsli', 'assets/icon-huesli-180.png'], ['schluessel', 'Schlüssel', 'assets/favicon-schluessel.svg'], ['tasche', 'Einkaufstasche', 'assets/favicon-tasche.svg'], ['haus', 'Haus (bisher)', 'assets/favicon.svg']];
const appIconHtml = () => {
  let cur = 'huesli';
  try { cur = localStorage.getItem(ICON_KEY) || 'huesli'; } catch { /* privates Fenster */ }
  return APP_ICONS.map(([id, name, src]) => `
    <button type="button" class="icon-btn-pick" data-sheet-action="appIcon" data-id="${id}" aria-pressed="${id === cur}">
      <img src="${src}" alt="" width="52" height="52"><span>${name}</span>
    </button>`).join('');
};

// Reihenfolge der Abteilungen im Laden: Liste mit Pfeilen nach oben/unten
const aisleListHtml = () => {
  const order = aisleOrder(state.settings);
  return order.map((id, i) => `
    <li><span class="list-main">${esc(aisleLabel(id))}</span>
      <button type="button" class="icon-btn" data-sheet-action="moveAisle" data-id="${id}" data-dir="-1" aria-label="${esc(aisleLabel(id))} nach oben"${i === 0 ? ' disabled' : ''}>${icon('up', 'icon-sm')}</button>
      <button type="button" class="icon-btn" data-sheet-action="moveAisle" data-id="${id}" data-dir="1" aria-label="${esc(aisleLabel(id))} nach unten"${i === order.length - 1 ? ' disabled' : ''}>${icon('down', 'icon-sm')}</button>
    </li>`).join('');
};

const CURRENCIES = ['CHF', 'EUR', 'USD', 'GBP'];

// Mitteilungen auf diesem Gerät (js/push.js). Der Stand ist erst nach einer Abfrage bekannt – darum wird der
// Inhalt nach dem Öffnen nachgetragen.
async function fillPush(box) {
  if (!box) return;
  let html;
  if (!pushSupported()) {
    html = isIos() && !isStandalone()
      ? '<p class="muted small push-text">Am iPhone gehen Mitteilungen nur in der App vom Home-Bildschirm: in Safari unten auf Teilen → „Zum Home-Bildschirm“, dann die App von dort öffnen (ab iOS 16.4).</p>'
      : '<p class="muted small push-text">Dieser Browser kann keine Mitteilungen empfangen.</p>';
  } else if (permission() === 'denied') {
    html = '<p class="muted small push-text">Mitteilungen sind für diese App ausgeschaltet. Am iPhone: Einstellungen → Mitteilungen → Haushalt → erlauben, dann hier einschalten.</p>';
  } else if (permission() === 'granted' && (await currentSubscription().catch(() => null))) {
    html = `<p class="small push-text">${icon('check', 'icon-sm')} Auf diesem Gerät eingeschaltet.</p>
      <div class="row">
        <button type="button" class="btn" data-sheet-action="pushTest">Probe senden</button>
        <button type="button" class="btn" data-sheet-action="pushOff">Ausschalten</button>
      </div>`;
  } else {
    html = `<button type="button" class="btn btn-block" data-sheet-action="pushOn">Mitteilungen einschalten</button>`;
  }
  box.innerHTML = html;
}

// ---------- Aufbau: Liste wie in den iPhone-Einstellungen ----------
// Gruppen nach Thema, jede Zeile zeigt rechts den aktuellen Wert. Einfaches (Hell/Dunkel, Startseite) direkt in der
// Liste, alles Weitere als Unterseite im selben Fenster («‹ Einstellungen» führt zurück).
const ONLY_HERE = '<small>· dieses iPhone</small>';
const group = (title, rows, foot = '') => `<section class="set-group"><h3 class="set-gh">${title}</h3><div class="set-grp">${rows}</div>${foot ? `<p class="set-foot">${foot}</p>` : ''}</section>`;
const row = (ic, label, action, value = '', extra = '') => `<button type="button" class="set-row" data-sheet-action="${action}"${extra}>
  <span class="set-ic">${icon(ic, 'icon-sm')}</span><span class="set-lb">${label}</span>${value ? `<span class="set-val">${value}</span>` : ''}${icon('right', 'icon-sm')}</button>`;
const toggleRow = (ic, label, key, note = '') => `<label class="set-row">
  <span class="set-ic">${icon(ic, 'icon-sm')}</span><span class="set-lb">${label}${note ? `<small>${note}</small>` : ''}</span>
  <input type="checkbox" class="set-switch" data-home="${key}" ${homeHidden(key) ? '' : 'checked'}></label>`;
const back = '<button type="button" class="set-back" data-sheet-action="back">' + icon('left', 'icon-sm') + ' Einstellungen</button>';
const label = (list, id) => list.find(([k]) => k === id)?.[1] || '';
const currentIcon = () => { try { return localStorage.getItem(ICON_KEY) || 'huesli'; } catch { return 'huesli'; } };

function mainPage() {
  const shared = session.mode === 'shared';
  const names = state.members.map((m) => m.name).join(', ');
  const kinds = wasteKinds();
  return [
    group('Haushalt', [
      row('users', 'Personen', 'page', esc(names || 'noch niemand'), ' data-page="personen"'),
      shared ? row('link', 'Zugang und Link', 'page', '', ' data-page="zugang"') : '',
      shared && pushConfigured() ? row('bell', 'Mitteilungen', 'page', '', ' data-page="push"') : '',
    ].join('')),
    group(`Darstellung ${ONLY_HERE}`, `
      <div class="set-row set-row-seg"><span class="set-ic">${icon('bulb', 'icon-sm')}</span>
        <div class="seg seg-wide theme-seg" role="group" aria-label="Hell oder dunkel">${themeHtml()}</div></div>
      ${row('home', 'App-Symbol', 'page', esc(label(APP_ICONS, currentIcon())), ' data-page="symbol"')}
      ${row('star', 'Auftakt beim Öffnen', 'page', esc(label(INTRO_MODES, introMode())), ' data-page="auftakt"')}
      ${row('sparkles', 'Beim Abhaken', 'page', esc(celebrateMode() === 'off' ? 'aus' : `${label(STYLES, celebrateStyle())}${celebrateMode() === 'all' ? ` · ${label(SOUNDS, celebrateSound())}` : ''}`), ' data-page="abhaken"')}`,
    `<span class="theme-hint">${currentTheme() === 'auto' ? 'Auto folgt der Einstellung des iPhones.' : 'Gilt immer, unabhängig vom iPhone.'}</span>`),
    group(`Startseite ${ONLY_HERE}`, [
      toggleRow('calendarCheck', '«Dein Tag» zeigen', 'day', 'Termine und ToDos mit Uhrzeit'),
      allCalendars().some((c) => c.small) || homeHidden('sport') ? toggleRow('trophy', '«Sport diese Woche» zeigen', 'sport') : '',
      calendarsAvailable() ? row('calendar', 'Kalender', 'calendars', allCalendars().length ? String(allCalendars().length) : '') : '',
      row('trash', 'Abfuhrkalender', 'waste', esc(kinds.length ? kinds.map((k) => k.short).join(', ') : 'einlesen')),
    ].join('')),
    group('Listen', [
      row('cart', 'Einkaufsbegriffe', 'terms', String(state.terms.length)),
      row('sort', 'Reihenfolge im Laden', 'page', '', ' data-page="laden"'),
      row('card', 'Kundenkarten', 'cards', `${cards().length} ${icon('lock', 'icon-xs')}`),
      row('bag', 'Packlisten-Vorlagen', 'packTemplates', String(templates().length + addons().length)),
    ].join('')),
    group('Geld', row('wallet', 'Währung und Zahlungsarten', 'page', esc([state.settings.currency, (state.settings.methods || []).slice(0, 2).join(', ')].filter(Boolean).join(' · ')), ' data-page="geld"')),
    group('Daten', `
      ${row('lock', 'Sicherung erstellen', 'export')}
      <label class="set-row"><span class="set-ic">${icon('folder', 'icon-sm')}</span><span class="set-lb">Sicherung einspielen</span>${icon('right', 'icon-sm')}<input type="file" name="import" accept="application/json,.json" hidden></label>
      <button type="button" class="set-row" data-sheet-action="reloadApp"><span class="set-ic">${icon('refresh', 'icon-sm')}</span><span class="set-lb">App aktualisieren</span></button>
      ${session.mode === 'local' ? '<button type="button" class="set-row set-danger" data-sheet-action="reset"><span class="set-lb">Alles zurücksetzen</span></button>' : ''}`,
    `${shared ? 'Gemeinsam gespeichert für alle im Haushalt. Einspielen ersetzt die Daten für alle.' : 'Ohne Anmeldung nur auf diesem Gerät gespeichert.'}
      Erledigte ToDos und Einkäufe werden nach ${DONE_DAYS} Tagen gelöscht, Abrechnungs-Einträge nach ${LEDGER_MONTHS} Monaten, wenn ihr danach quitt wart.`),
  ].join('');
}

// Unterseiten: [Titel, Inhalt]
const SUB = {
  personen: () => ['Personen', `${back}
    ${state.members.length ? `<ul class="list set-list">${state.members.map((m) => `
      <li>${avatar(m)}<span class="list-main">${esc(m.name)}</span>
        <button type="button" class="icon-btn" data-sheet-action="removeMember" data-id="${esc(m.id)}" aria-label="${esc(m.name)} entfernen">${icon('trash', 'icon-sm')}</button>
      </li>`).join('')}</ul>` : ''}
    <div class="add-row">
      <input class="input" name="member" placeholder="Name" autocomplete="off" enterkeyhint="done" aria-label="Neue Person">
      <button type="button" class="btn btn-primary" data-sheet-action="addMember" aria-label="Person hinzufügen">${icon('plus')}</button>
    </div>
    <p class="set-foot">Personen gelten für alle im Haushalt, z. B. bei «Bezahlt von» und «Für wen?».</p>`],
  zugang: () => ['Zugang und Link', `${back}
    <p class="set-text">Wer dazukommen soll, braucht den Link und den Zugangscode. Gebt den Code separat weiter.</p>
    <div class="row">
      <button type="button" class="btn" data-sheet-action="share">${icon('link', 'icon-sm')} Link teilen</button>
      <button type="button" class="btn" data-sheet-action="code">${icon('lock', 'icon-sm')} Code ändern</button>
    </div>`],
  push: () => ['Mitteilungen', `${back}
    <p class="set-text">Für Reste im Kühlschrank, ToDo-Erinnerungen und wenn dir jemand ein ToDo zuweist. Gilt nur für dieses iPhone.</p>
    <div class="push-box"></div>`],
  symbol: () => ['App-Symbol', `${back}
    <div class="icon-grid">${appIconHtml()}</div>
    <p class="set-foot">Das iPhone übernimmt ein neues Symbol erst, wenn die App vom Home-Bildschirm entfernt und über «Teilen → Zum Home-Bildschirm» neu hinzugefügt wird. Die Daten bleiben dabei erhalten.</p>`],
  abhaken: () => ['Beim Abhaken', `${back}
    <div class="field"><span>Effekt</span>
      <div class="seg seg-wide celebrate-seg" role="group" aria-label="Beim Abhaken">${CELEBRATE_CHOICES.map(([id, l]) => `
        <button type="button" class="seg-btn" data-sheet-action="celebrate" data-id="${id}" aria-pressed="${id === celebrateMode()}">${l}</button>`).join('')}</div>
      <div class="seg seg-wide style-seg" role="group" aria-label="Bildeffekt">${STYLES.map(([id, l]) => `
        <button type="button" class="seg-btn" data-sheet-action="celebrateStyle" data-id="${id}" aria-pressed="${id === celebrateStyle()}">${l}</button>`).join('')}</div>
    </div>
    <div class="field sound-pick" ${celebrateMode() === 'all' ? '' : 'hidden'}><span>Ton</span>
      <div class="sound-chips" role="group" aria-label="Ton">${SOUNDS.map(([id, l]) => `
        <button type="button" class="chip sound-chip" data-sheet-action="celebrateSound" data-id="${id}" aria-pressed="${id === celebrateSound()}">${l}</button>`).join('')}</div>
    </div>
    <p class="set-foot">Antippen spielt Effekt und Ton vor. Am iPhone bleibt der Ton stumm, solange der Stummschalter an ist.</p>`],
  auftakt: () => ['Auftakt beim Öffnen', `${back}
    <p class="set-text">Das Hüsli leuchtet auf und steigt weg, darunter erscheint «Heute». Rund eine Sekunde, Antippen überspringt.</p>
    <div class="seg seg-wide intro-seg" role="group" aria-label="Wie oft">${INTRO_MODES.map(([id, l]) => `
      <button type="button" class="seg-btn" data-sheet-action="introMode" data-id="${id}" aria-pressed="${id === introMode()}">${l}</button>`).join('')}</div>
    <button type="button" class="btn btn-block" data-sheet-action="intro">${icon('star', 'icon-sm')} Jetzt ansehen</button>
    <p class="set-foot">Gilt für dieses iPhone. Holst du die App nach mehr als 5 Minuten aus dem Hintergrund, zählt das auch als Öffnen. Bei «Bewegung reduzieren» (iPhone-Bedienungshilfen) läuft er nicht von selbst.</p>`],
  laden: () => ['Reihenfolge im Laden', `${back}
    <p class="set-text">So ist die Einkaufsliste bei «Nach Laden» sortiert. Abteilungen nach oben oder unten schieben, passend zu eurem Laden.</p>
    <ul class="list aisle-order">${aisleListHtml()}</ul>
    <button type="button" class="btn btn-ghost btn-sm" data-sheet-action="resetAisles" style="margin-top:6px">Standard-Reihenfolge</button>`],
  geld: () => ['Währung und Zahlungsarten', `${back}
    <label class="field"><span>Währung</span>
      <select class="select" name="currency">${CURRENCIES.map((c) => `<option ${c === state.settings.currency ? 'selected' : ''}>${c}</option>`).join('')}</select>
    </label>
    <label class="field"><span>Zahlungsarten (mit Komma getrennt)</span>
      <input class="input" name="methods" value="${esc((state.settings.methods || []).join(', '))}" autocomplete="off">
    </label>
    <p class="set-foot">Gilt für die Abrechnung. Der Finanzplaner unter Geld → Finanzen hat eine eigene Sicherung und bleibt nur auf diesem Gerät.</p>`],
};

export function openSettings(page = 'main') {
  const sub = SUB[page]?.();
  openSheet({
    title: sub ? sub[0] : 'App-Einstellungen',
    body: sub ? `<div class="set-sub">${sub[1]}</div>` : `<div class="set">${mainPage()}</div>`,
    actions: {
      page(btn) { openSettings(btn.dataset.page); },
      intro() { closeSheet(); setTimeout(replayIntro, 250); },
      introMode(btn) {
        setIntroMode(btn.dataset.id);
        for (const b of document.querySelectorAll('#sheet .intro-seg .seg-btn')) b.setAttribute('aria-pressed', String(b === btn));
      },
      back() { openSettings(); },
      async pushOn(btn) {
        btn.disabled = true;
        try {
          await enablePush(currentMember()?.id);
          toast('Mitteilungen eingeschaltet');
        } catch (err) {
          toast(err.message);
        }
        fillPush(btn.closest('.push-box'));
      },
      async pushOff(btn) {
        btn.disabled = true;
        await disablePush().catch(() => {});
        toast('Mitteilungen ausgeschaltet');
        fillPush(btn.closest('.push-box'));
      },
      async pushTest(btn) {
        btn.disabled = true;
        try {
          await testPush();
          toast('Probe verschickt – kommt in ein paar Sekunden');
        } catch (err) {
          toast(err.message);
        }
        btn.disabled = false;
      },
      theme(btn) {
        applyTheme(btn.dataset.id);
        for (const b of document.querySelectorAll('#sheet .theme-seg .seg-btn')) b.setAttribute('aria-pressed', String(b === btn));
        const hint = document.querySelector('#sheet .theme-hint');
        if (hint) hint.textContent = btn.dataset.id === 'auto' ? 'Auto folgt der Einstellung des iPhones.' : 'Gilt immer, unabhängig vom iPhone.';
        // Die Leiste mit Uhr und Akku übernimmt iOS erst beim nächsten Start (js/palette-boot.js)
        if (hint && isIos() && isStandalone()) hint.textContent += ' Ganz oben (Uhr, Akku) ab dem nächsten Öffnen der App.';
      },
      celebrate(btn) {
        setCelebrateMode(btn.dataset.id);
        for (const b of document.querySelectorAll('#sheet .celebrate-seg .seg-btn')) b.setAttribute('aria-pressed', String(b === btn));
        document.querySelector('#sheet .sound-pick').hidden = btn.dataset.id !== 'all';
        celebrate(btn); // gleich vorführen (bei „Aus“ passiert nichts)
      },
      // Ton wählen und gleich vorspielen
      celebrateSound(btn) {
        setCelebrateSound(btn.dataset.id);
        for (const b of document.querySelectorAll('#sheet .sound-chip')) b.setAttribute('aria-pressed', String(b === btn));
        playSound(btn.dataset.id);
      },
      celebrateStyle(btn) {
        setCelebrateStyle(btn.dataset.id);
        for (const b of document.querySelectorAll('#sheet .style-seg .seg-btn')) b.setAttribute('aria-pressed', String(b === btn));
        celebrate(btn);
      },
      appIcon(btn) {
        const id = btn.dataset.id;
        try { localStorage.setItem(ICON_KEY, id); } catch { /* privates Fenster: gilt bis zum Neuladen */ }
        window.haushaltAppIcon?.(id);
        for (const b of document.querySelectorAll('#sheet .icon-btn-pick')) b.setAttribute('aria-pressed', String(b === btn));
        toast('Symbol gewählt – App vom Home-Bildschirm entfernen und neu hinzufügen, damit es erscheint');
      },
      // Neueste Version und Daten laden – dasselbe wie oben nach unten ziehen (js/refresh.js)
      reloadApp(btn) {
        btn.disabled = true;
        btn.textContent = 'Wird aktualisiert …';
        reloadApp();
      },
      addMember(_, form) {
        const name = form.elements.member.value.trim();
        if (!name) return form.elements.member.focus();
        addMember(name);
        openSettings('personen');
      },
      removeMember(btn) {
        const id = btn.dataset.id;
        if (state.expenses.some((e) => e.payerId === id || e.splitIds.includes(id))) {
          return toast('Person hat Ausgaben – zuerst diese löschen oder ändern');
        }
        update((s) => { s.members = s.members.filter((m) => m.id !== id); });
        openSettings('personen');
      },
      moveAisle(btn) {
        const order = aisleOrder(state.settings);
        const i = order.indexOf(btn.dataset.id);
        const j = i + Number(btn.dataset.dir);
        if (i < 0 || j < 0 || j >= order.length) return;
        [order[i], order[j]] = [order[j], order[i]];
        update((s) => { s.settings.aisleOrder = order; });
        const list = document.querySelector('#sheet .aisle-order');
        list.innerHTML = aisleListHtml();
        // Fokus beim verschobenen Eintrag lassen, damit man mehrmals hintereinander tippen kann
        list.querySelector(`[data-id="${esc(btn.dataset.id)}"][data-dir="${btn.dataset.dir}"]:not([disabled])`)?.focus();
      },
      resetAisles() {
        update((s) => { delete s.settings.aisleOrder; });
        document.querySelector('#sheet .aisle-order').innerHTML = aisleListHtml();
      },
      terms() { openTerms(); },
      // Im Einkaufsmodus gibt es den Knopf „Kundenkarte zeigen“; hier erfassen und verwalten
      cards() { showCards(); },
      waste() { openWaste(); },
      calendars() { openCalendars(); },
      packTemplates() { openTemplates(); },
      export() { openBackup(); },
      async share() {
        const url = shareLink(session.key);
        try {
          if (navigator.share) await navigator.share({ title: session.name, text: 'Unser Haushalt (Zugangscode separat)', url });
          else {
            await navigator.clipboard.writeText(url);
            toast('Link kopiert – Zugangscode separat weitergeben');
          }
        } catch {
          // Teilen abgebrochen
        }
      },
      code() { openCode(); },
      reset() {
        if (!confirm('Wirklich alle Daten auf diesem Gerät löschen?')) return;
        resetAll();
        updatePersonal((d) => { d.lists = []; d.todos = []; }); // persönliche ToDo-Listen gehören auch dazu
        wipePlan(); // und die persönliche Planung (Geld → Planung)
        closeSheet();
        toast('Alles zurückgesetzt');
      },
      async change(el) {
        if (el.dataset.home) {
          setHomeHidden(el.dataset.home, !el.checked);
          refresh();
        }
        if (el.name === 'currency') update((s) => { s.settings.currency = el.value; });
        if (el.name === 'methods') {
          const list = [...new Set(el.value.split(',').map((x) => x.trim().slice(0, 30)).filter(Boolean))];
          if (list.length) update((s) => { s.settings.methods = list; });
        }
        if (el.name === 'import' && el.files[0]) {
          let file;
          try {
            file = JSON.parse(await el.files[0].text());
          } catch {
            el.value = '';
            return toast('Datei konnte nicht gelesen werden');
          }
          if (isEncrypted(file)) askBackupPassword(file);
          else restore({ state: file });
        }
      },
    },
  });
  // Enter im Namensfeld fügt die Person hinzu, statt das Formular abzuschicken
  document.querySelector('#sheet [name="member"]')?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    document.querySelector('#sheet [data-sheet-action="addMember"]').click();
  });
  fillPush(document.querySelector('#sheet .push-box'));
}

// ---------- Zugangscode ändern ----------
// Danach fragen alle anderen Geräte beim nächsten Abgleich nach dem neuen Code. In Supabase werden zugleich alle
// Geräte für Mitteilungen abgemeldet (ausser diesem) – ein Gerät mit dem alten Code bekommt also nichts mehr.
// Die eigenen Geräte melden sich nach der Eingabe des neuen Codes von selbst wieder an (js/app.js).
function openCode() {
  openSheet({
    title: 'Zugangscode ändern',
    body: `
      <p class="muted small" style="margin-top:0">Sinnvoll, wenn der Code an jemanden gegangen ist, der ihn nicht (mehr) haben soll.
        Alle anderen Geräte werden abgemeldet und fragen beim nächsten Öffnen nach dem neuen Code – gebt ihn euch persönlich weiter.</p>
      <label class="field"><span>Neuer Code</span>
        <input class="input" type="password" name="code" minlength="6" maxlength="64" required autocomplete="new-password" autocapitalize="off" spellcheck="false">
      </label>
      <label class="field"><span>Nochmals</span>
        <input class="input" type="password" name="again" required autocomplete="new-password" autocapitalize="off" spellcheck="false">
      </label>
      <label class="check-field small"><input type="checkbox" name="show"> Code anzeigen</label>`,
    submitLabel: 'Code ändern',
    actions: {
      change(el, f) {
        if (el.name === 'show') for (const n of ['code', 'again']) f.elements[n].type = el.checked ? 'text' : 'password';
      },
    },
    onSubmit(data, f) {
      const code = String(data.get('code') || '').trim();
      if (code.length < 6) { toast('Mindestens 6 Zeichen'); return false; }
      if (!validCodeChars(code)) { toast('Bitte ohne Umlaute und Sonderzeichen'); return false; }
      if (code !== String(data.get('again') || '').trim()) { toast('Die beiden Codes sind nicht gleich'); return false; }
      const btn = f.querySelector('button[type="submit"]');
      btn.disabled = true;
      currentSubscription().catch(() => null)
        .then((sub) => changeCode(code, sub?.endpoint || ''))
        .then(() => {
          saveSession(session.key, code);
          closeSheet();
          toast('Zugangscode geändert – andere Geräte brauchen den neuen Code');
        })
        .catch((err) => toast(`Nicht geändert: ${err.message}`))
        .finally(() => { btn.disabled = false; });
      return false;
    },
  });
}

// ---------- Sicherung ----------

function openBackup() {
  const mine = personal();
  const form = openSheet({
    title: 'Sicherung erstellen',
    body: `
      <p class="muted small" style="margin-top:0">Alle Daten des Haushalts als Datei, verschlüsselt mit einem Passwort.
        Ohne das Passwort lässt sich die Datei nicht öffnen – gut aufbewahren (z. B. im Passwort-Manager).</p>
      <label class="field"><span>Passwort für die Sicherung</span>
        <input class="input" type="password" name="password" minlength="8" required autocomplete="new-password" autocapitalize="off" spellcheck="false">
      </label>
      <label class="field"><span>Nochmals</span>
        <input class="input" type="password" name="again" required autocomplete="new-password" autocapitalize="off" spellcheck="false">
      </label>
      ${mine.lists.length ? `<label class="check-field"><input type="checkbox" name="personal" checked> Meine persönlichen ToDo-Listen mitsichern (${mine.lists.length})</label>` : ''}`,
    submitLabel: 'Sicherung erstellen',
    onSubmit(data, f) {
      const password = String(data.get('password') || '');
      if (password.length < 8) { toast('Mindestens 8 Zeichen'); return false; }
      if (password !== String(data.get('again') || '')) { toast('Die beiden Passwörter sind nicht gleich'); return false; }
      const btn = f.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Wird verschlüsselt …';
      const content = { state: structuredClone(state), ...(data.get('personal') ? { personal: structuredClone(mine) } : {}) };
      encryptBackup(content, password)
        .then((text) => saveFile(text, `haushalt-sicherung-${todayKey()}.json`))
        .then((done) => {
          if (!done) return;
          closeSheet();
          toast('Sicherung erstellt');
        })
        .catch((err) => toast(`Nicht erstellt: ${err.message}`))
        .finally(() => {
          btn.disabled = false;
          btn.textContent = 'Sicherung erstellen';
        });
      return false;
    },
  });
  form.elements.password.focus();
}

function askBackupPassword(file) {
  const form = openSheet({
    title: 'Sicherung einspielen',
    body: `
      <p class="muted small" style="margin-top:0">Sicherung vom ${esc(new Date(file.created).toLocaleDateString('de-CH'))}. Bitte das Passwort eingeben.</p>
      <label class="field"><span>Passwort</span>
        <input class="input" type="password" name="password" required autocomplete="current-password" autocapitalize="off" spellcheck="false">
      </label>`,
    submitLabel: 'Öffnen',
    onSubmit(data, f) {
      const btn = f.querySelector('button[type="submit"]');
      btn.disabled = true;
      decryptBackup(file, String(data.get('password') || ''))
        .then(restore)
        .catch((err) => toast(err.message))
        .finally(() => { btn.disabled = false; });
      return false;
    },
  });
  form.elements.password.focus();
}

// content: { state, personal? } – ersetzt die Daten des Haushalts (und die eigenen persönlichen Listen, falls dabei)
function restore(content) {
  if (!content?.state || typeof content.state !== 'object') return toast('Datei konnte nicht gelesen werden');
  const question = [
    session.mode === 'shared' ? 'Die Daten des ganzen Haushalts (für alle!) durch die Sicherung ersetzen?' : 'Die aktuellen Daten werden durch die Sicherung ersetzt. Weiter?',
    content.personal ? 'Deine persönlichen ToDo-Listen werden ebenfalls ersetzt.' : '',
  ].filter(Boolean).join(' ');
  if (!confirm(question)) return;
  replaceAll(content.state);
  if (content.personal) {
    updatePersonal((d) => {
      d.lists = Array.isArray(content.personal.lists) ? content.personal.lists : [];
      d.todos = Array.isArray(content.personal.todos) ? content.personal.todos : [];
    });
  }
  closeSheet();
  toast('Sicherung eingespielt');
}
