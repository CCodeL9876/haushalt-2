// Merken (Teil von Listen): Merklisten als Karussell grosser Bildkarten – Geschenkideen, Filme, Restaurants … Ohne Datum und ohne
// Abhaken; ein Eintrag wird «gebraucht» oder lässt sich als ToDo mit Datum planen. Daten und Umstellen: js/merk.js.
// Geteilte Merklisten liegen bei den ToDo-Listen in state.todolists, persönliche in personal() (js/personal.js).

import { memberById, refresh, uid } from '../store.js';
import { closeSheet, esc, icon, openSheet, toast, undoRemove } from '../ui.js';
import { currentMember } from '../login.js';
import { THEMES, guessTheme, themeImg, isMerk, looksLikeMerk, merkImg, merkTheme, toMerk, toTodo } from '../merk.js';
import { SCOPES } from './todo.js';

const OPEN_KEY = 'haushalt.merkOpen';
let open = (() => {
  try {
    const o = JSON.parse(sessionStorage.getItem(OPEN_KEY) || 'null');
    return o && SCOPES[o.scope] && typeof o.id === 'string' ? o : null;
  } catch {
    return null;
  }
})();
function setOpen(value) {
  open = value;
  try {
    if (value) sessionStorage.setItem(OPEN_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(OPEN_KEY);
  } catch { /* privates Fenster */ }
}
let showUsed = false;

function current() {
  if (!open) return null;
  const d = SCOPES[open.scope].data();
  const list = d.lists.find((l) => l.id === open.id && isMerk(l));
  if (!list) setOpen(null);
  return list ? { scope: open.scope, list, d, change: SCOPES[open.scope].change } : null;
}

const byOrder = (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || (a.createdAt || 0) - (b.createdAt || 0);
const merkLists = (scope) => SCOPES[scope].data().lists.filter(isMerk).sort(byOrder);
const active = (d, list) => d.todos.filter((t) => t.listId === list.id && !t.usedAt);

// ---------- Übersicht ----------

// Alle Merklisten (geteilte zuerst) als grosse Karten zum Durchwischen: Bild, Name, die drei neusten Einträge.
// Darunter alle als kleine Chips zum direkten Springen. Die zuletzt gezeigte Karte bleibt beim Neuzeichnen stehen.
let slide = 0;
const allMerk = () => ['shared', 'personal'].flatMap((scope) => merkLists(scope).map((list) => ({ scope, list, d: SCOPES[scope].data() })));

function slideHtml({ scope, list, d }) {
  const items = active(d, list).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  return `
    <li class="mk-slide">
      <button type="button" data-action="merkOpen" data-scope="${scope}" data-id="${esc(list.id)}" aria-label="${esc(list.name)} öffnen, ${items.length} Einträge">
        <img class="mk-pic" src="${merkImg(list)}" alt="" loading="lazy">
        <span class="mk-in">
          <span class="mk-hd"><strong>${esc(list.name)}</strong><small>${scope === 'personal' ? `${icon('lock', 'icon-xs')} ` : ''}${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}</small></span>
          ${items.length
            ? `<ol class="mk-peek">${items.slice(0, 3).map((t) => `<li>${esc(t.title)}</li>`).join('')}</ol>`
            : '<span class="mk-empty">Noch leer – antippen und den ersten Eintrag notieren</span>'}
        </span>
      </button>
    </li>`;
}

function overview() {
  const all = allMerk();
  const count = all.length + 1; // + «Neue Merkliste»
  slide = Math.min(slide, count - 1);
  setTimeout(() => {
    const car = document.querySelector('.mk-car');
    if (car && slide) car.scrollLeft = slide * (car.firstElementChild.offsetWidth + 10);
  });
  return `
    ${suggestions()}
    <ul class="mk-car" aria-label="Merklisten">
      ${all.map(slideHtml).join('')}
      <li class="mk-slide mk-new"><button type="button" data-action="merkNew">${icon('plus')}<b>Neue Merkliste</b><small>Geschenkideen, Filme, Restaurants, Masse …</small></button></li>
    </ul>
    <div class="mk-dots" aria-hidden="true">${Array.from({ length: count }, (_, i) => `<i${i === slide ? ' class="on"' : ''}></i>`).join('')}</div>
    ${all.length ? `
      <h2 class="section-title">Alle Merklisten</h2>
      <div class="mk-chips">${all.map(({ scope, list, d }) => `
        <button type="button" class="mk-chip" data-action="merkOpen" data-scope="${scope}" data-id="${esc(list.id)}">
          <img src="${merkImg(list)}" alt="" loading="lazy">${scope === 'personal' ? icon('lock', 'icon-xs') : ''}${esc(list.name)}<small>${active(d, list).length}</small>
        </button>`).join('')}
      </div>` : ''}`;
}

// Mitwischen: Punkte unter dem Karussell nachführen (Scroll-Ereignisse steigen nicht auf, darum «capture»)
document.addEventListener('scroll', (e) => {
  const car = e.target;
  if (!car.classList?.contains('mk-car') || !car.firstElementChild) return;
  slide = Math.round(car.scrollLeft / (car.firstElementChild.offsetWidth + 10));
  car.nextElementSibling?.querySelectorAll('i').forEach((dot, i) => dot.classList.toggle('on', i === slide));
}, { capture: true, passive: true });

// ToDo-Listen ohne Daten, in denen lange nichts abgehakt wurde → Vorschlag, sie hierher zu nehmen
function suggestions() {
  const found = ['shared', 'personal'].flatMap((scope) => {
    const d = SCOPES[scope].data();
    return d.lists.filter((l) => looksLikeMerk(l, d.todos)).map((l) => ({ scope, l, n: d.todos.filter((t) => t.listId === l.id && !t.done).length }));
  }).slice(0, 3);
  if (!found.length) return '';
  return `
    <div class="merk-suggest">
      <strong>${icon('bulb', 'icon-sm')} Sieht nach Merkliste aus</strong>
      <p class="small">Diese ToDo-Listen haben keine Daten und es wird kaum etwas abgehakt.</p>
      ${found.map(({ scope, l, n }) => `
        <div class="merk-suggest-row">
          <span><b>${esc(l.name)}</b><small>${n} offen · ${scope === 'personal' ? 'nur für mich' : 'geteilt'}</small></span>
          <button type="button" class="btn btn-sm btn-primary" data-action="merkConvert" data-scope="${scope}" data-id="${esc(l.id)}">Zur Merkliste</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="merkKeep" data-scope="${scope}" data-id="${esc(l.id)}" aria-label="${esc(l.name)} bleibt ToDo-Liste">Bleibt ToDo</button>
        </div>`).join('')}
    </div>`;
}

// ---------- Eine Merkliste ----------

function item(t, scope) {
  const by = scope === 'shared' && t.by ? memberById(t.by) : null;
  return `
    <li class="merk-item${t.usedAt ? ' is-used' : ''}">
      <button type="button" class="merk-main" data-action="merkEdit" data-id="${esc(t.id)}" aria-label="${esc(t.title)} bearbeiten">
        ${by ? `<span class="merk-by">${esc(by.name)}</span>` : ''}
        <b>${esc(t.title)}</b>
        ${t.note ? `<span class="merk-note">${esc(t.note)}</span>` : ''}
      </button>
      ${t.usedAt
        ? `<div class="merk-acts"><button type="button" class="merk-pill" data-action="merkUsed" data-id="${esc(t.id)}">Wieder aktiv</button>
           <button type="button" class="merk-pill" data-action="merkRemove" data-id="${esc(t.id)}">Löschen</button></div>`
        : `<div class="merk-acts"><button type="button" class="merk-pill is-go" data-action="merkPlan" data-id="${esc(t.id)}">${icon('calendar', 'icon-xs')} Als ToDo planen</button>
           <button type="button" class="merk-pill" data-action="merkUsed" data-id="${esc(t.id)}">${icon('check', 'icon-xs')} Gebraucht</button></div>`}
    </li>`;
}

function listView(cur) {
  const { list, d, scope } = cur;
  const items = active(d, list).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  const used = d.todos.filter((t) => t.listId === list.id && t.usedAt).sort((a, b) => b.usedAt - a.usedAt);
  return `
    <div class="todo-head">
      <button type="button" class="icon-btn" data-action="merkBack" aria-label="Zurück zu allen Merklisten">${icon('left')}</button>
      <div class="todo-head-title">
        <strong><img class="mk-head-pic" src="${merkImg(list)}" alt="">${esc(list.name)}</strong>
        <small class="muted">${scope === 'personal' ? `${icon('lock', 'icon-xs')} Nur für mich` : `${icon('users', 'icon-xs')} Geteilt`} · ${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}</small>
      </div>
      <button type="button" class="icon-btn" data-action="merkEditList" aria-label="Merkliste umbenennen, umstellen oder löschen">${icon('settings')}</button>
    </div>
    <form class="add-row" data-form="addMerk">
      <input class="input" id="merk-input" name="title" placeholder="Was willst du dir merken?" autocomplete="off" enterkeyhint="done" required maxlength="120">
      <button type="submit" class="btn btn-primary" aria-label="Hinzufügen">${icon('plus')}</button>
    </form>
    ${items.length
      ? `<ul class="merk-items">${items.map((t) => item(t, scope)).join('')}</ul>`
      : `<div class="empty"><strong>Noch nichts gemerkt</strong>Oben eintragen. Antippen für eine Notiz, zum Beispiel Preis, Laden oder Link.</div>`}
    ${used.length ? `
      <h2 class="section-title">Gebraucht (${used.length})
        <button type="button" class="btn btn-ghost btn-sm" data-action="merkShowUsed">${showUsed ? 'Ausblenden' : 'Anzeigen'}</button>
      </h2>
      ${showUsed ? `<ul class="merk-items">${used.map((t) => item(t, scope)).join('')}</ul>` : ''}` : ''}`;
}

// ---------- Fenster ----------

// Bild wählen: alle Themen als kleine Bilder; vorgewählt ist das gewählte oder das am Namen erratene
const themePicker = (key) => `
  <div class="field"><span>Bild</span>
    <div class="mk-themes" role="radiogroup" aria-label="Bild">
      ${THEMES.map((t) => `<label class="mk-theme"><input type="radio" name="theme" value="${t.key}"${t.key === key ? ' checked' : ''}><img src="${themeImg(t.key)}" alt=""><span>${esc(t.label)}</span></label>`).join('')}
    </div>
  </div>`;

function newMerk() {
  let picked = false; // Bild selbst gewählt: dann nicht mehr dem Namen nachführen
  const form = openSheet({
    title: 'Neue Merkliste',
    body: `
      <label class="field"><span>Name</span>
        <input class="input" name="name" required maxlength="60" autocomplete="off" placeholder="z. B. Geschenkideen, Filme, Restaurants">
      </label>
      <div class="seg seg-wide" role="radiogroup" aria-label="Für wen">
        <label class="seg-btn"><input type="radio" name="scope" value="shared" checked>${icon('users', 'icon-sm')} Geteilt</label>
        <label class="seg-btn"><input type="radio" name="scope" value="personal">${icon('lock', 'icon-sm')} Nur für mich</label>
      </div>
      ${themePicker('allgemein')}`,
    submitLabel: 'Anlegen',
    actions: {
      change(el, f) {
        if (el.name === 'theme') picked = true;
        if (el.name === 'name' && !picked) f.querySelector(`input[name="theme"][value="${guessTheme(el.value).key}"]`).checked = true;
      },
    },
    onSubmit(data) {
      const name = String(data.get('name')).trim();
      if (!name) return false;
      const scope = data.get('scope') === 'personal' ? 'personal' : 'shared';
      const id = uid();
      const theme = THEMES.some((t) => t.key === data.get('theme')) ? String(data.get('theme')) : guessTheme(name).key;
      setOpen({ scope, id });
      SCOPES[scope].change((d) => {
        const max = Math.max(-1, ...d.lists.map((l) => (Number.isFinite(l.order) ? l.order : -1)));
        d.lists.push({ id, name: name.slice(0, 60), kind: 'merk', theme, createdAt: Date.now(), ...(max >= 0 ? { order: max + 1 } : {}) });
      });
      window.scrollTo(0, 0);
      setTimeout(() => document.getElementById('merk-input')?.focus());
    },
  });
  // Name tippen → Bild gleich mitwählen (input feuert bei jedem Buchstaben, change erst beim Verlassen)
  form.elements.name.addEventListener('input', () => {
    if (!picked) form.querySelector(`input[name="theme"][value="${guessTheme(form.elements.name.value).key}"]`).checked = true;
  });
  form.elements.name.focus();
}

function editList(cur) {
  const { list } = cur;
  const count = cur.d.todos.filter((t) => t.listId === list.id).length;
  openSheet({
    title: 'Merkliste',
    body: `
      <label class="field"><span>Name</span>
        <input class="input" name="name" value="${esc(list.name)}" required maxlength="60" autocomplete="off">
      </label>
      ${themePicker(merkTheme(list).key)}
      <div class="field"><span>Art</span>
        <div class="seg seg-wide" role="radiogroup" aria-label="Listenart">
          <label class="seg-btn"><input type="radio" name="kind" value="merk" checked>📌 Merkliste</label>
          <label class="seg-btn"><input type="radio" name="kind" value="todo">${icon('check', 'icon-sm')} ToDo</label>
        </div>
        <p class="muted small" style="margin:-6px 0 0">Als ToDo-Liste steht sie unter ToDo. Gebrauchtes gilt dort als erledigt.</p>
      </div>
      ${cur.scope === 'shared' ? '<p class="muted small">Änderungen gelten für alle im Haushalt.</p>' : ''}`,
    submitLabel: 'Speichern',
    footer: `<button type="button" class="btn btn-danger btn-block" data-sheet-action="delete">Merkliste löschen</button>`,
    onSubmit(data) {
      const name = String(data.get('name')).trim();
      if (!name) return false;
      const theme = THEMES.some((t) => t.key === data.get('theme')) ? String(data.get('theme')) : '';
      const todo = data.get('kind') === 'todo';
      cur.change((d) => {
        const l = d.lists.find((x) => x.id === list.id);
        if (!l) return;
        l.name = name.slice(0, 60);
        delete l.emoji;
        if (theme) l.theme = theme;
        if (todo) toTodo(d, list.id);
      });
      if (todo) {
        setOpen(null);
        toast(`«${name}» ist jetzt eine ToDo-Liste`, { label: 'Öffnen', run() { location.hash = `#todo/${cur.scope}/${list.id}`; } });
      }
    },
    actions: {
      delete() {
        if (!confirm(`„${list.name}“${count ? ` mit ${count} ${count === 1 ? 'Eintrag' : 'Einträgen'}` : ''} löschen?`)) return;
        cur.change((d) => {
          d.lists = d.lists.filter((x) => x.id !== list.id);
          d.todos = d.todos.filter((x) => x.listId !== list.id);
        });
        setOpen(null);
        closeSheet();
      },
    },
  });
}

function editItem(cur, id) {
  const t = cur.d.todos.find((x) => x.id === id);
  if (!t) return;
  const form = openSheet({
    title: 'Eintrag',
    body: `
      <label class="field"><span>Was</span>
        <input class="input" name="title" value="${esc(t.title)}" required maxlength="120" autocomplete="off">
      </label>
      <label class="field"><span>Notiz</span>
        <textarea class="input" name="note" rows="3" maxlength="1000" placeholder="Preis, Laden, Link, wer es empfohlen hat …">${esc(t.note || '')}</textarea>
      </label>`,
    submitLabel: 'Speichern',
    footer: `<button type="button" class="btn btn-danger btn-block" data-sheet-action="remove">Löschen</button>`,
    onSubmit(data) {
      const title = String(data.get('title')).trim();
      if (!title) return false;
      cur.change((d) => {
        const x = d.todos.find((y) => y.id === id);
        if (!x) return;
        x.title = title.slice(0, 120);
        x.note = String(data.get('note') || '').trim().slice(0, 1000);
      });
    },
    actions: {
      remove() { closeSheet(); removeItem(cur, id); },
    },
  });
  if (!t.title) form.elements.title.focus();
}

function removeItem(cur, id) {
  let removed = [];
  cur.change((d) => {
    removed = d.todos.map((x, i) => [i, x]).filter(([, x]) => x.id === id);
    d.todos = d.todos.filter((x) => x.id !== id);
  });
  undoRemove(`«${removed[0]?.[1].title || 'Eintrag'}» gelöscht`, (fn) => cur.change(fn), (d) => d.todos, removed);
}

function setUsed(cur, id) {
  let title = '';
  let nowUsed = false;
  cur.change((d) => {
    const x = d.todos.find((y) => y.id === id);
    if (!x) return;
    title = x.title;
    if (x.usedAt) delete x.usedAt;
    else { x.usedAt = Date.now(); nowUsed = true; }
  });
  if (nowUsed) toast(`«${title}» als gebraucht markiert`, { label: 'Rückgängig', run: () => cur.change((d) => { const x = d.todos.find((y) => y.id === id); if (x) delete x.usedAt; }) });
}

// Aus einer Idee wird eine Aufgabe: neues ToDo (mit Notiz und Datum) in einer ToDo-Liste, die Idee wird «gebraucht»
function plan(cur, id) {
  const t = cur.d.todos.find((x) => x.id === id);
  if (!t) return;
  const targets = ['shared', 'personal'].map((scope) => [scope, SCOPES[scope].data().lists.filter((l) => !l.kind).sort(byOrder)]);
  if (!targets.some(([, lists]) => lists.length)) {
    toast('Zuerst unter ToDo eine Liste anlegen');
    return;
  }
  const first = (targets.find(([s, l]) => s === cur.scope && l.length) || targets.find(([, l]) => l.length));
  openSheet({
    title: 'Als ToDo planen',
    body: `
      <label class="field"><span>Was ist zu tun?</span>
        <input class="input" name="title" value="${esc(t.title)}" required maxlength="120" autocomplete="off">
      </label>
      <label class="field"><span>In die Liste</span>
        <select class="select" name="list">${targets.map(([scope, lists]) => (lists.length ? `<optgroup label="${scope === 'personal' ? 'Nur für mich' : 'Geteilt'}">${lists.map((l) => `<option value="${scope}:${esc(l.id)}" ${scope === first[0] && l.id === first[1][0].id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</optgroup>` : '')).join('')}</select>
      </label>
      <label class="field"><span>Datum (leer = ohne)</span>
        <input class="input" type="date" name="due">
      </label>
      <label class="check-field"><input type="checkbox" name="used" checked> In der Merkliste als gebraucht markieren</label>`,
    submitLabel: 'ToDo anlegen',
    onSubmit(data) {
      const title = String(data.get('title')).trim();
      const [scope, listId] = String(data.get('list') || '').split(':');
      if (!title || !SCOPES[scope]) return false;
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(data.get('due'))) ? String(data.get('due')) : '';
      SCOPES[scope].change((d) => {
        d.todos.push({ id: uid(), listId, title: title.slice(0, 120), note: t.note || '', done: false, due, time: '', addedAt: Date.now() });
      });
      if (data.get('used')) cur.change((d) => { const x = d.todos.find((y) => y.id === id); if (x) x.usedAt = Date.now(); });
      const name = SCOPES[scope].data().lists.find((l) => l.id === listId)?.name || 'ToDo';
      toast(`Als ToDo in «${name}» eingetragen`, { label: 'Öffnen', run() { location.hash = `#todo/${scope}/${listId}`; } });
    },
  });
}

// ToDo-Liste übernehmen (Vorschlag) oder den Vorschlag für diese Liste ausblenden
function convert(scope, id) {
  const name = SCOPES[scope].data().lists.find((l) => l.id === id)?.name;
  SCOPES[scope].change((d) => toMerk(d, id));
  toast(`«${name}» ist jetzt eine Merkliste`);
}

export default {
  id: 'merken',
  title: 'Merken',
  icon: 'star',

  // #merken/shared/<id> öffnet direkt eine Merkliste
  enter(_, [scope, id] = []) {
    if (SCOPES[scope] && id) setOpen({ scope, id });
  },

  render() {
    const cur = current();
    return cur ? listView(cur) : overview();
  },

  actions: {
    merkOpen(el) {
      showUsed = false;
      setOpen({ scope: el.dataset.scope, id: el.dataset.id });
      refresh();
      window.scrollTo(0, 0);
    },
    merkBack() {
      setOpen(null);
      refresh();
      window.scrollTo(0, 0);
    },
    merkNew() { newMerk(); },
    merkEditList() { const cur = current(); if (cur) editList(cur); },
    merkEdit(el) { const cur = current(); if (cur) editItem(cur, el.dataset.id); },
    merkUsed(el) { const cur = current(); if (cur) setUsed(cur, el.dataset.id); },
    merkRemove(el) { const cur = current(); if (cur) removeItem(cur, el.dataset.id); },
    merkPlan(el) { const cur = current(); if (cur) plan(cur, el.dataset.id); },
    merkShowUsed() { showUsed = !showUsed; refresh(); },
    merkConvert(el) { convert(el.dataset.scope, el.dataset.id); },
    merkKeep(el) {
      SCOPES[el.dataset.scope].change((d) => { const l = d.lists.find((x) => x.id === el.dataset.id); if (l) l.keepTodo = true; });
    },
  },

  submit: {
    addMerk(form) {
      const cur = current();
      const title = form.elements.title.value.trim();
      if (!cur || !title) return;
      const me = cur.scope === 'shared' ? currentMember()?.id : '';
      cur.change((d) => {
        d.todos.push({ id: uid(), listId: cur.list.id, title: title.slice(0, 120), note: '', done: false, addedAt: Date.now(), ...(me ? { by: me } : {}) });
      });
      form.reset();
      document.getElementById('merk-input')?.focus();
    },
  },
};
