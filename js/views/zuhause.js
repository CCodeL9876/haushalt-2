// Zuhause: Geräte und Abfuhr (Dokumente folgen).
// Geräte: für den ganzen Haushalt in state.settings.devices = [{ id, name, room, kind }] (eigene Zeile, js/store.js),
// unter «Einrichten» anpassbar. Ohne Eintrag gelten die Beispielgeräte unten.
// Schalten über Apple-Kurzbefehle: pro Gerät ein Kurzbefehl, nur auf diesem iPhone (die Namen können je Handy anders
// sein). Antippen startet ihn über shortcuts://run-shortcut. Den echten Zustand kennt die App so nicht – sie merkt sich,
// was auf diesem iPhone zuletzt getippt wurde.
// myStrom: Ist einem Gerät ein myStrom-Gerät zugeordnet (mystromId), zeigt die Kachel den echten Zustand und die Watt
// aus der myStrom-Cloud und schaltet direkt darüber (js/mystrom.js, Supabase-Funktion „mystrom“).
// Dokumente: die geteilten iCloud-Ordner kommen später (vorher kein Platzhalter).

import { refresh, state, uid, update } from '../store.js';
import { esc, icon, openSheet, toast } from '../ui.js';
import { dayLabel, nextPickups, openWaste } from '../waste.js';
import { loadMystrom, mystrom, mystromAvailable, mystromDevice, setMystrom } from '../mystrom.js';

// Art → Bild oder Symbol; «start» = Saugroboter: Antippen startet, kein Ein/Aus
const KINDS = {
  lamp: { label: 'Lampe', img: 'assets/devices/lampe.png' },
  light: { label: 'Lichterkette / Neonlicht', img: 'assets/devices/neon.png' },
  neon: { label: 'Neonlicht (pink)', img: 'assets/devices/neon.png', hidden: true }, // früher eigene Art, gleiches Bild
  coffee: { label: 'Kaffeemaschine', img: 'assets/devices/kaffee.png' },
  vacuum: { label: 'Saugroboter', img: 'assets/devices/sauger.png', start: true },
  plug: { label: 'Steckdose', icon: 'power' },
};
const DEFAULT_DEVICES = [
  { id: 'kaffee', name: 'Kaffeemaschine', room: 'Küche', kind: 'coffee' },
  { id: 'lampe', name: 'Stehlampe', room: 'Wohnzimmer', kind: 'lamp' },
  { id: 'kette', name: 'Lichterkette', room: 'Balkon', kind: 'light' },
  { id: 'sauger', name: 'Saugroboter', room: 'Wohnzimmer', kind: 'vacuum' },
];
const devices = () => state.settings.devices || DEFAULT_DEVICES;
const kindOf = (d) => KINDS[d.kind] || KINDS.plug;

// Pro iPhone: zuletzt getippter Zustand und Kurzbefehl je Gerät
const STATE_KEY = 'haushalt.devices';
// Kurzbefehl-Hinweis: einmal gelesen und weggetippt, bleibt er auf diesem iPhone weg
const HINT_KEY = 'haushalt.homeHintSeen';
const hintSeen = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; } };
const SHORTCUT_KEY = 'haushalt.shortcuts';
const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } };
const saveJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* privates Fenster */ } };
let devState = readJson(STATE_KEY, {});
let shortcuts = readJson(SHORTCUT_KEY, {});
let room = 'Alle';

// Kurzbefehle-App öffnen und den Befehl ausführen; iOS zeigt danach oben links «‹ Haushalt» zum Zurückkehren
function runShortcut(name) {
  setTimeout(() => { location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}`; }, 60);
}

const kindOptions = (cur) => Object.entries(KINDS).filter(([k, v]) => !v.hidden || k === cur).map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(v.label)}</option>`).join('');

function deviceFields(d) {
  const id = esc(d.id);
  return `
    <fieldset class="dev-edit">
      <label class="field"><span>Name</span><input class="input" name="name_${id}" value="${esc(d.name)}" placeholder="z. B. Leselampe" maxlength="40" autocomplete="off"></label>
      <div class="row">
        <label class="field"><span>Raum</span><input class="input" name="room_${id}" value="${esc(d.room)}" list="dev-rooms" placeholder="z. B. Küche" maxlength="30" autocomplete="off"></label>
        <label class="field"><span>Art</span><select class="select" name="kind_${id}">${kindOptions(d.kind)}</select></label>
      </div>
      ${mystromField(d)}
      <label class="field"><span>Kurzbefehl <small class="muted" style="font-weight:500">· nur auf diesem iPhone</small></span><input class="input" name="sc_${id}" value="${esc(shortcuts[d.id] || '')}" placeholder="z. B. Rubino" autocomplete="off" autocapitalize="off"></label>
      ${d.id === 'new' ? '' : `<label class="check-field"><input type="checkbox" name="del_${id}"> Gerät entfernen</label>`}
    </fieldset>`;
}

// Auswahl des myStrom-Geräts (nur im gemeinsamen Haushalt mit eingerichteter Funktion)
function mystromField(d) {
  if (!mystromAvailable()) return '';
  const id = esc(d.id);
  if (!mystrom.devices?.length) {
    return `<p class="muted small" style="margin:-4px 0 10px">myStrom: ${esc(mystrom.error || 'keine Geräte gefunden')}</p>`;
  }
  const opts = mystrom.devices.map((m) => `<option value="${esc(m.id)}"${m.id === d.mystromId ? ' selected' : ''}>${esc(m.name || m.id)}</option>`).join('');
  return `<label class="field"><span>myStrom-Gerät <small class="muted" style="font-weight:500">· echter Zustand, schaltet direkt</small></span>
    <select class="select" name="ms_${id}"><option value="">keines</option>${opts}</select></label>`;
}

async function openSetup() {
  if (mystromAvailable() && !mystrom.devices) await loadMystrom(true);
  const list = devices();
  const rooms = [...new Set(list.map((d) => d.room).filter(Boolean))];
  openSheet({
    title: 'Geräte einrichten',
    body: `
      <p class="muted small" style="margin-top:0">Name, Raum und Art gelten für alle im Haushalt. Den Kurzbefehl (genau wie in der Kurzbefehle-App geschrieben) trägt jedes iPhone selbst ein – leer lassen = nur Anzeige.</p>
      <datalist id="dev-rooms">${rooms.map((r) => `<option value="${esc(r)}">`).join('')}</datalist>
      ${list.map(deviceFields).join('')}
      <h3 class="settings-sub" style="margin-top:18px">Neues Gerät</h3>
      ${deviceFields({ id: 'new', name: '', room: '', kind: 'plug' })}`,
    submitLabel: 'Speichern',
    onSubmit(data) {
      const get = (k) => String(data.get(k) || '').trim();
      const next = [];
      const sc = {};
      for (const d of list) {
        if (data.get(`del_${d.id}`)) continue;
        const ms = mystromAvailable() && mystrom.devices?.length ? get(`ms_${d.id}`) : d.mystromId || '';
        next.push({ id: d.id, name: get(`name_${d.id}`) || d.name, room: get(`room_${d.id}`), kind: KINDS[get(`kind_${d.id}`)] ? get(`kind_${d.id}`) : d.kind, ...(ms ? { mystromId: ms } : {}) });
        if (get(`sc_${d.id}`)) sc[d.id] = get(`sc_${d.id}`);
      }
      if (get('name_new')) {
        const id = uid();
        next.push({ id, name: get('name_new'), room: get('room_new'), kind: KINDS[get('kind_new')] ? get('kind_new') : 'plug', ...(get('ms_new') ? { mystromId: get('ms_new') } : {}) });
        if (get('sc_new')) sc[id] = get('sc_new');
      }
      shortcuts = sc;
      saveJson(SHORTCUT_KEY, shortcuts);
      update((s) => { s.settings.devices = next; });
      toast('Geräte gespeichert');
    },
  });
}

function deviceHtml(d) {
  const k = kindOf(d);
  const sc = shortcuts[d.id];
  // Name verrät das Bild, auch wenn die Art nicht passt (z. B. «Neonschlange» als Steckdose erfasst)
  const img = /neon/i.test(d.name) ? KINDS.neon.img : k.img;
  const pic = img ? `<img class="dev-img" src="${img}" alt="">` : icon(k.icon);
  if (k.start) {
    return `
      <button type="button" class="dev k-${esc(d.kind)}" data-action="startDevice" data-id="${esc(d.id)}">
        <span class="dev-top">${pic}<span class="dev-meta">${icon('power', 'icon-sm')}</span></span>
        <span><b>${esc(d.name)}</b><small>${esc([d.room, sc ? `Kurzbefehl «${sc}»` : 'tippen zum Starten'].filter(Boolean).join(' · '))}</small></span>
      </button>`;
  }
  const live = d.mystromId && mystromAvailable() ? mystromDevice(d.mystromId) : null;
  const on = live ? live.on : !!devState[d.id];
  const watt = live && on && live.power != null ? `${String(live.power).replace('.', ',')} W` : '';
  const info = live
    ? [d.room, on ? 'an' : 'aus', watt].filter(Boolean).join(' · ')
    : [d.room, on ? 'an' : 'aus', d.mystromId && mystromAvailable() ? (mystrom.loading ? 'myStrom lädt …' : 'myStrom offline') : '', sc ? `Kurzbefehl «${sc}»` : ''].filter(Boolean).join(' · ');
  return `
    <button type="button" class="dev k-${esc(d.kind)}${/neon/i.test(d.name) ? ' is-neon' : ''}${on ? ' is-on' : ''}" data-action="toggleDevice" data-id="${esc(d.id)}" aria-pressed="${on}">
      <span class="dev-top">${pic}<span class="sw" aria-hidden="true"></span></span>
      <span><b>${esc(d.name)}</b><small>${esc(info)}</small></span>
    </button>`;
}

function wasteHtml() {
  const next = nextPickups().slice(0, 3);
  if (!next.length) {
    return `<button type="button" class="home-row" data-action="waste">${icon('trash')}<b>Abfuhrkalender einlesen</b><span class="muted">${icon('right', 'icon-sm')}</span></button>`;
  }
  return next.map((k) => `
    <button type="button" class="home-row" data-action="waste">${icon('trash')}<b>${esc(k.short || k.name)}</b><span class="muted">${esc(dayLabel(k.next))}</span></button>`).join('');
}

export default {
  id: 'zuhause',
  title: 'Zuhause',
  icon: 'sofa',

  render() {
    const all = devices();
    const rooms = ['Alle', ...new Set(all.map((d) => d.room).filter(Boolean))];
    if (!rooms.includes(room)) room = 'Alle';
    const shown = all.filter((d) => room === 'Alle' || d.room === room);
    const onCount = all.filter((d) => !kindOf(d).start && devState[d.id]).length;
    const linked = all.filter((d) => shortcuts[d.id] || (d.mystromId && mystromAvailable())).length;
    if (mystromAvailable() && all.some((d) => d.mystromId)) loadMystrom();
    return `
      ${rooms.length > 2 ? `<div class="home-chips" role="group" aria-label="Raum">
        ${rooms.map((r) => `<button type="button" class="home-chip" data-action="room" data-room="${esc(r)}" aria-pressed="${r === room}">${esc(r)}</button>`).join('')}
      </div>` : ''}
      <h2 class="section-title">Geräte ${onCount ? `<span class="muted small" style="font-weight:600">${onCount} an</span>` : ''}<button type="button" class="btn btn-sm" data-action="setupDevices">${icon('settings', 'icon-sm')} Einrichten</button></h2>
      ${(all.length && linked === all.length) || hintSeen() ? '' : `<p class="home-preview">${icon('bolt', 'icon-sm')}<span>${linked ? 'Geräte mit Kurzbefehl schalten wirklich, die übrigen zeigen nur an.' : 'Unter «Einrichten» Geräte anpassen und pro Gerät einen Apple-Kurzbefehl hinterlegen – dann schaltet Antippen wirklich.'} An/Aus zeigt, was auf diesem iPhone zuletzt getippt wurde.</span><button type="button" class="hint-close" data-action="hideHint" aria-label="Hinweis ausblenden">${icon('x', 'icon-sm')}</button></p>`}
      ${mystrom.error && all.some((d) => d.mystromId) ? `<p class="home-preview">${icon('warning', 'icon-sm')}<span>${esc(mystrom.error)}</span></p>` : ''}
      ${shown.length ? `<div class="dev-grid">${shown.map(deviceHtml).join('')}</div>` : '<p class="empty">Noch keine Geräte – unter «Einrichten» hinzufügen.</p>'}
      <h2 class="section-title">Abfall</h2>
      ${wasteHtml()}`;
      // Dokumente (iCloud-Ordner) erscheinen erst, wenn es die Funktion gibt
  },

  actions: {
    room(el) { room = el.dataset.room; refresh(); },
    hideHint() { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* privates Fenster */ } refresh(); },
    toggleDevice(el) {
      const id = el.dataset.id;
      const conf = devices().find((d) => d.id === id);
      const live = conf?.mystromId && mystromAvailable() ? mystromDevice(conf.mystromId) : null;
      if (live) {
        if (live.pending) return;
        setMystrom(live.id, live.on ? 'off' : 'on').catch((err) => toast(err.message));
        return;
      }
      devState = { ...devState, [id]: !devState[id] };
      saveJson(STATE_KEY, devState);
      refresh();
      if (shortcuts[id]) runShortcut(shortcuts[id]);
    },
    startDevice(el) {
      const sc = shortcuts[el.dataset.id];
      if (sc) runShortcut(sc);
      else toast('Unter «Einrichten» einen Kurzbefehl für dieses Gerät hinterlegen');
    },
    setupDevices() { openSetup(); },
    refreshDevices() { loadMystrom(true); },
    waste() { openWaste(); },
  },
};
