// Merklisten: Sammlungen zum Nachschlagen (Geschenkideen, Filme, Restaurants …) – ohne Datum und ohne Abhaken.
// Sie liegen wie ToDo- und Packlisten in todolists/todos (geteilt) bzw. personal() (nur für mich), mit kind: 'merk'.
// Ein Eintrag ist entweder aktiv oder «gebraucht» (usedAt: verschenkt, gesehen, ausprobiert …); gebrauchte bleiben,
// bis man sie löscht. Ansicht: js/views/merken.js (Listen → Merken).

import { fmtShort } from './dates.js';

export const isMerk = (list) => list?.kind === 'merk';

// Bild zur Liste: feste Themen (assets/merk/<key>.svg). Selbst gewählt (list.theme), sonst am Namen erraten,
// sonst «Allgemein». Die Bilder lassen sich später durch gerenderte ersetzen (gleicher Name, nur die Endung in merkImg).
export const THEMES = [
  { key: 'geschenke', label: 'Geschenke', emoji: '🎁', re: /geschenk|wunsch|gift|göttikind|geburi/i },
  { key: 'filme', label: 'Filme & Serien', emoji: '🎬', re: /film|serie|kino|netflix/i },
  { key: 'buecher', label: 'Bücher', emoji: '📚', re: /buch|bücher|lesen|roman/i },
  { key: 'restaurants', label: 'Restaurants', emoji: '🍝', re: /restaurant|beiz|essen gehen|lokal|bar\b|café|cafe/i },
  { key: 'rezepte', label: 'Rezepte', emoji: '🍲', re: /rezept|kochen|backen|menü/i },
  { key: 'reisen', label: 'Reisen & Ausflüge', emoji: '🧭', re: /reise|ferien|ausflug|wander|städte|trip/i },
  { key: 'masse', label: 'Masse & Nummern', emoji: '📏', re: /mass|maß|nummer|grösse|code|typ|ersatzteil/i },
  { key: 'weine', label: 'Weine & Drinks', emoji: '🍷', re: /wein|bier|drink|cocktail|whisky/i },
  { key: 'musik', label: 'Musik', emoji: '🎵', re: /musik|song|playlist|konzert|album|podcast/i },
  { key: 'garten', label: 'Garten & Pflanzen', emoji: '🌱', re: /garten|pflanz|balkon|blume/i },
  { key: 'ideen', label: 'Ideen', emoji: '💡', re: /idee|projekt|irgendwann/i },
  { key: 'allgemein', label: 'Allgemein', emoji: '📌' },
];
export const guessTheme = (name) => THEMES.find((t) => t.re?.test(name || '')) || THEMES.at(-1);
export const merkTheme = (list) => THEMES.find((t) => t.key === list?.theme) || guessTheme(list?.name);
export const merkImg = (list) => `assets/merk/${merkTheme(list).key}.svg`;
export const merkEmoji = (list) => list?.emoji || merkTheme(list).emoji;

// Felder, die nur ToDos haben
const TODO_ONLY = ['due', 'time', 'repeat', 'pinned', 'remind', 'alarm', 'order', 'assignee'];

// ToDo-Liste → Merkliste: Datum wandert in die Notiz (geht nicht verloren), Erledigtes wird «gebraucht»
export function toMerk(d, listId, now = Date.now()) {
  const list = d.lists.find((l) => l.id === listId);
  if (!list || list.kind === 'pack') return;
  list.kind = 'merk';
  for (const t of d.todos) {
    if (t.listId !== listId) continue;
    if (t.due) t.note = [t.note, `Datum war ${fmtShort(t.due)}${t.time ? `, ${t.time}` : ''}`].filter(Boolean).join('\n');
    for (const k of TODO_ONLY) delete t[k];
    if (t.done) t.usedAt = t.doneAt || now;
    t.done = false;
    delete t.doneAt;
  }
}

// Merkliste → ToDo-Liste: Gebrauchtes gilt als erledigt
export function toTodo(d, listId) {
  const list = d.lists.find((l) => l.id === listId);
  if (!list || !isMerk(list)) return;
  delete list.kind;
  delete list.emoji;
  delete list.theme;
  for (const t of d.todos) {
    if (t.listId !== listId) continue;
    if (t.usedAt) {
      t.done = true;
      t.doneAt = t.usedAt;
    }
    delete t.usedAt;
    delete t.by;
    if (!('due' in t)) { t.due = ''; t.time = ''; }
  }
}

// ToDo-Listen, die eher Merklisten sind: mehrere offene Einträge, keiner mit Datum oder Wiederholung, und seit
// 30 Tagen nichts abgehakt. «Bleibt ToDo» (keepTodo) blendet den Vorschlag für diese Liste aus.
export function looksLikeMerk(list, todos, now = Date.now()) {
  if (list.kind || list.keepTodo) return false;
  const items = todos.filter((t) => t.listId === list.id);
  const open = items.filter((t) => !t.done);
  if (open.length < 3 || open.some((t) => t.due || t.repeat)) return false;
  return !items.some((t) => t.done && t.doneAt && now - t.doneAt < 30 * 86400000);
}
