// Listen: Einkauf, ToDo und Merken unter einem Tab, oben umschaltbar (wie Essen und Geld). Die Teile bleiben eigene Dateien
// (einkauf.js, todo.js); diese hier zeigt den gewählten und leitet Klicks und Eingaben an ihn weiter.
// #einkauf und #todo (auch #todo/shared/<Liste> aus Mitteilungen) führen direkt in den passenden Teil.

import { refresh } from '../store.js';
import einkauf from './einkauf.js';
import todo from './todo.js';
import merken from './merken.js';

const PARTS = [einkauf, todo, merken];
const PART_KEY = 'haushalt.listen';

let partId = (() => { try { const v = localStorage.getItem(PART_KEY); return PARTS.some((p) => p.id === v) ? v : 'einkauf'; } catch { return 'einkauf'; } })();
const part = () => PARTS.find((p) => p.id === partId) || PARTS[0];

function choose(id) {
  if (!PARTS.some((p) => p.id === id)) return;
  partId = id;
  try { localStorage.setItem(PART_KEY, id); } catch { /* privates Fenster */ }
}

export default {
  id: 'listen',
  tab: 'Listen',
  icon: 'listCheck',
  aliases: PARTS.map((p) => p.id),
  // Seitentitel ist der Bereich (wie in der Tab-Leiste); welcher Teil offen ist, zeigt der Umschalter darunter
  title: 'Listen',
  // Für :root[data-view=…] im CSS (Einkaufsmodus, Platz für den Kundenkarten-Knopf): der offene Teil
  get viewKey() { return partId; },

  enter(id, rest) {
    choose(id);
    if (id === 'todo') todo.enter(id, rest);
    if (id === 'merken') merken.enter(id, rest);
  },

  render() {
    return `
      <div class="seg seg-top" role="group" aria-label="Listen">
        ${PARTS.map((p) => `<button type="button" class="seg-btn" data-action="listenPart" data-part="${p.id}" aria-pressed="${p.id === partId}">${p.title}</button>`).join('')}
      </div>
      ${part().render()}`;
  },

  get actions() {
    return {
      ...part().actions,
      listenPart(el) {
        choose(el.dataset.part);
        document.documentElement.dataset.view = partId;
        document.title = `${part().title} · Haushalt`;
        refresh();
        window.scrollTo(0, 0);
      },
    };
  },
  get submit() { return part().submit; },
  get input() { return part().input; },
  get change() { return part().change; },
};
