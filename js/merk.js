// Merklisten: Sammlungen zum Nachschlagen (Geschenkideen, Filme, Restaurants …) – ohne Datum und ohne Abhaken.
// Sie liegen wie ToDo- und Packlisten in todolists/todos (geteilt) bzw. personal() (nur für mich), mit kind: 'merk'.
// Ein Eintrag ist entweder aktiv oder «gebraucht» (usedAt: verschenkt, gesehen, ausprobiert …); gebrauchte bleiben,
// bis man sie löscht. Ansicht: js/views/merken.js (Listen → Merken).

import { fmtShort } from './dates.js';

export const isMerk = (list) => list?.kind === 'merk';

// Symbol zur Liste: selbst gewählt, sonst am Namen erraten
const GUESS = [
  [/geschenk|wunsch|gift/i, '🎁'], [/film|serie|kino|netflix/i, '🎬'], [/buch|bücher|lesen/i, '📚'],
  [/restaurant|beiz|essen gehen|lokal/i, '🍝'], [/rezept|kochen|backen/i, '🍲'], [/reise|ferien|ausflug|wander/i, '🧭'],
  [/wein|bier|drink/i, '🍷'], [/musik|song|playlist|konzert/i, '🎵'], [/garten|pflanz/i, '🌱'],
  [/mass|maß|nummer|grösse|code|passw/i, '📏'], [/idee/i, '💡'], [/spiel|game/i, '🎲'], [/kind|baby/i, '🧸'],
];
export const merkEmoji = (list) => list?.emoji || GUESS.find(([re]) => re.test(list?.name || ''))?.[1] || '📌';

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
