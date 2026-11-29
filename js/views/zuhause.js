// Zuhause: Geräte (smarte Stecker, Kaffeemaschine, Saugroboter), Abfuhr und Dokumente.
// Schalten über Apple-Kurzbefehle: pro Gerät lässt sich ein Kurzbefehl hinterlegen (nur auf diesem iPhone, die Namen
// können je Handy anders sein). Antippen startet ihn über shortcuts://run-shortcut. Den echten Zustand kennt die App
// so nicht – sie merkt sich, was zuletzt getippt wurde. Geräte ohne Kurzbefehl sind Vorschau. Echter Zustand/Verbrauch
// bräuchte eine Brücke im Heimnetz (myStrom lokal, Hombli über Tuya), die über Supabase mit der App redet.
// Dokumente: Platzhalter für die geteilten iCloud-Ordner.

import { refresh } from '../store.js';
import { esc, icon, openSheet, toast } from '../ui.js';
import { dayLabel, nextPickups, openWaste } from '../waste.js';

const DEVICES = [
  { id: 'kaffee', kind: 'coffee', name: 'Kaffeemaschine', room: 'Küche', img: 'assets/devices/kaffee.png', on: 'an · aus in 30 Min', off: 'aus' },
  { id: 'lampe', kind: 'lamp', name: 'Stehlampe', room: 'Wohnzimmer', img: 'assets/devices/lampe.png', on: 'an · 12 W', off: 'aus' },
  { id: 'kette', kind: 'lamp', name: 'Lichterkette', room: 'Balkon', icon: 'bulb', on: 'an · bis 23 Uhr', off: 'aus · ab 17 Uhr' },
];
const VACUUM = { id: 'sauger', name: 'Saugroboter', room: 'Wohnzimmer', img: 'assets/devices/sauger.png', battery: 82 };
const ROOMS = ['Alle', 'Küche', 'Wohnzimmer', 'Balkon'];

const STATE_KEY = 'haushalt.devices';
let devState = (() => { try { return JSON.parse(localStorage.getItem(STATE_KEY)) || { kaffee: false, lampe: true, kette: false }; } catch { return { lampe: true }; } })();
let room = 'Alle';

// Kurzbefehl pro Gerät: { lampe: 'Rubio' }
const SHORTCUT_KEY = 'haushalt.shortcuts';
let shortcuts = (() => { try { return JSON.parse(localStorage.getItem(SHORTCUT_KEY)) || {}; } catch { return {}; } })();
const saveJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* privates Fenster */ } };

// Kurzbefehle-App öffnen und den Befehl ausführen; iOS zeigt danach oben links «‹ Haushalt» zum Zurückkehren
function runShortcut(name) {
  setTimeout(() => { location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}`; }, 60);
}

function openSetup() {
  const all = [...DEVICES, VACUUM];
  openSheet({
    title: 'Geräte einrichten',
    body: `
      <p class="muted small" style="margin-top:0">Name des Apple-Kurzbefehls, der das Gerät schaltet (genau wie in der Kurzbefehle-App). Gilt nur auf diesem iPhone. Leer lassen = Vorschau.</p>
      ${all.map((d) => `<label class="field"><span>${esc(d.name)}</span>
        <input class="input" name="${d.id}" value="${esc(shortcuts[d.id] || '')}" placeholder="z. B. Rubino" autocomplete="off" autocapitalize="off"></label>`).join('')}`,
    submitLabel: 'Speichern',
    onSubmit(data) {
      shortcuts = Object.fromEntries(all.map((d) => [d.id, String(data.get(d.id) || '').trim()]).filter(([, v]) => v));
      saveJson(SHORTCUT_KEY, shortcuts);
      refresh();
      toast('Gespeichert');
    },
  });
}

const inRoom = (d) => room === 'Alle' || d.room === room;

function deviceHtml(d) {
  const on = !!devState[d.id];
  const pic = d.img ? `<img class="dev-img" src="${d.img}" alt="">` : icon(d.icon);
  const sc = shortcuts[d.id];
  const info = sc ? `${on ? 'an' : 'aus'} · Kurzbefehl «${sc}»` : (on ? d.on : d.off);
  return `
    <button type="button" class="dev k-${d.kind}${on ? ' is-on' : ''}" data-action="toggleDevice" data-id="${d.id}" aria-pressed="${on}">
      <span class="dev-top">${pic}<span class="sw" aria-hidden="true"></span></span>
      <span><b>${esc(d.name)}</b><small>${esc(d.room)} · ${esc(info)}</small></span>
    </button>`;
}

function vacuumHtml() {
  if (!inRoom(VACUUM)) return '';
  return `
    <button type="button" class="dev k-vacuum" data-action="startVacuum">
      <span class="dev-top"><img class="dev-img" src="${VACUUM.img}" alt=""><span class="dev-meta">${VACUUM.battery} %</span></span>
      <span><b>${VACUUM.name}</b><small>${shortcuts.sauger ? `Kurzbefehl «${esc(shortcuts.sauger)}»` : 'In der Station · tippen zum Starten'}</small>
        <span class="dev-bar" aria-hidden="true"><i style="width:${VACUUM.battery}%"></i></span></span>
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
    const devices = DEVICES.filter(inRoom);
    const onCount = DEVICES.filter((d) => devState[d.id]).length;
    return `
      <div class="home-chips" role="group" aria-label="Raum">
        ${ROOMS.map((r) => `<button type="button" class="home-chip" data-action="room" data-room="${r}" aria-pressed="${r === room}">${r}</button>`).join('')}
      </div>
      <h2 class="section-title">Geräte <span class="muted small" style="font-weight:600">${onCount} an</span><button type="button" class="btn btn-sm" data-action="setupDevices">Einrichten</button></h2>
      ${[...DEVICES, VACUUM].every((d) => shortcuts[d.id]) ? '' : `<p class="home-preview">${icon('bolt', 'icon-sm')}<span>${Object.keys(shortcuts).length ? 'Geräte mit Kurzbefehl schalten wirklich, die übrigen sind Vorschau.' : 'Vorschau: Über «Einrichten» einen Apple-Kurzbefehl pro Gerät hinterlegen, dann schaltet Antippen wirklich.'} Den echten Zustand kennt die App nicht, sie zeigt, was zuletzt getippt wurde.</span></p>`}
      <div class="dev-grid">${devices.map(deviceHtml).join('')}${vacuumHtml()}</div>
      <h2 class="section-title">Abfall</h2>
      ${wasteHtml()}
      <h2 class="section-title">Dokumente</h2>
      <div class="docs-ph">${icon('folder')}<span><b>iCloud-Ordner</b><small>Platzhalter – hier kommen eure geteilten Ordner hin (Versicherungen, Mietvertrag, Garantien, Steuern).</small></span></div>`;
  },

  actions: {
    room(el) { room = el.dataset.room; refresh(); },
    toggleDevice(el) {
      const id = el.dataset.id;
      devState = { ...devState, [id]: !devState[id] };
      saveJson(STATE_KEY, devState);
      refresh();
      if (shortcuts[id]) runShortcut(shortcuts[id]);
    },
    startVacuum() {
      if (shortcuts.sauger) runShortcut(shortcuts.sauger);
      else toast('Vorschau: Unter «Einrichten» einen Kurzbefehl für den Saugroboter hinterlegen');
    },
    setupDevices() { openSetup(); },
    waste() { openWaste(); },
  },
};
