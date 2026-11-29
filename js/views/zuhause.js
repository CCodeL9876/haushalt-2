// Zuhause: Geräte (smarte Stecker, Kaffeemaschine, Saugroboter), Abfuhr und Dokumente.
// Die Geräte sind noch eine Vorschau: Schalten ändert nur die Anzeige auf diesem Gerät (localStorage). Für echtes
// Schalten braucht es eine Brücke im Heimnetz (myStrom lokal, Hombli über Tuya), die über Supabase mit der App redet.
// Dokumente: Platzhalter für die geteilten iCloud-Ordner.

import { refresh } from '../store.js';
import { esc, icon, toast } from '../ui.js';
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

const inRoom = (d) => room === 'Alle' || d.room === room;

function deviceHtml(d) {
  const on = !!devState[d.id];
  const pic = d.img ? `<img class="dev-img" src="${d.img}" alt="">` : icon(d.icon);
  return `
    <button type="button" class="dev k-${d.kind}${on ? ' is-on' : ''}" data-action="toggleDevice" data-id="${d.id}" aria-pressed="${on}">
      <span class="dev-top">${pic}<span class="sw" aria-hidden="true"></span></span>
      <span><b>${esc(d.name)}</b><small>${esc(d.room)} · ${esc(on ? d.on : d.off)}</small></span>
    </button>`;
}

function vacuumHtml() {
  if (!inRoom(VACUUM)) return '';
  return `
    <button type="button" class="dev k-vacuum" data-action="startVacuum">
      <span class="dev-top"><img class="dev-img" src="${VACUUM.img}" alt=""><span class="dev-meta">${VACUUM.battery} %</span></span>
      <span><b>${VACUUM.name}</b><small>In der Station · tippen zum Starten</small>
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
      <h2 class="section-title">Geräte <span class="muted small" style="font-weight:600">${onCount} an</span></h2>
      <p class="home-preview">${icon('bolt', 'icon-sm')}<span>Vorschau: Die Geräte sind noch nicht verbunden. Schalten ändert vorerst nur die Anzeige auf diesem Gerät.</span></p>
      <div class="dev-grid">${devices.map(deviceHtml).join('')}${vacuumHtml()}</div>
      <h2 class="section-title">Abfall</h2>
      ${wasteHtml()}
      <h2 class="section-title">Dokumente</h2>
      <div class="docs-ph">${icon('folder')}<span><b>iCloud-Ordner</b><small>Platzhalter – hier kommen eure geteilten Ordner hin (Versicherungen, Mietvertrag, Garantien, Steuern).</small></span></div>`;
  },

  actions: {
    room(el) { room = el.dataset.room; refresh(); },
    toggleDevice(el) {
      devState = { ...devState, [el.dataset.id]: !devState[el.dataset.id] };
      try { localStorage.setItem(STATE_KEY, JSON.stringify(devState)); } catch { /* privates Fenster */ }
      refresh();
    },
    startVacuum() { toast('Vorschau: Der Saugroboter ist noch nicht verbunden'); },
    waste() { openWaste(); },
  },
};
