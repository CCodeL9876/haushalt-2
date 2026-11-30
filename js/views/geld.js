// Geld: gemeinsame Abrechnung und Finanzplaner (js/views/finanzen.js) unter einem Tab, oben umschaltbar (wie Essen).
// Jedes Gerät merkt sich, welcher Teil zuletzt offen war. #abrechnung zeigt den zuletzt offenen Teil, #kosten die
// Abrechnung, #finanzen (auch die früheren #planung, #moneyflow) den Finanzplaner.

import { refresh } from '../store.js';
import { icon } from '../ui.js';
import abrechnung from './abrechnung.js';
import finanzen from './finanzen.js';

const PARTS = [abrechnung, finanzen];
const PART_KEY = 'haushalt.geld';

let partId = (() => { try { const v = localStorage.getItem(PART_KEY); return PARTS.some((p) => p.id === v) ? v : 'abrechnung'; } catch { return 'abrechnung'; } })();
const part = () => PARTS.find((p) => p.id === partId) || PARTS[0];

function choose(id) {
  const target = id === 'kosten' ? 'abrechnung' : ['planung', 'moneyflow'].includes(id) ? 'finanzen' : id;
  if (!PARTS.some((p) => p.id === target)) return;
  partId = target;
  try { localStorage.setItem(PART_KEY, target); } catch { /* privates Fenster */ }
}

export default {
  id: 'abrechnung',
  tab: 'Geld',
  icon: 'wallet',
  aliases: ['kosten', 'finanzen', 'planung', 'moneyflow'],
  get title() { return part().title; },
  // Für :root[data-view=…] im CSS (Finanzen am Desktop breit)
  get viewKey() { return partId; },

  // Aufruf über #abrechnung (ohne Zusatz) zeigt den zuletzt offenen Teil; #planung, #moneyflow bzw. #kosten gezielt
  enter(id) { choose(id); },

  render() {
    return `
      <div class="seg seg-wide" role="group" aria-label="Geld">
        ${PARTS.map((p) => `<button type="button" class="seg-btn" data-action="geldPart" data-part="${p.id}" aria-pressed="${p.id === partId}">${p.segIcon ? `${icon(p.segIcon, 'icon-xs')} ` : ''}${p.short || p.title}</button>`).join('')}
      </div>
      ${part().render()}`;
  },

  get actions() {
    return {
      ...part().actions,
      geldPart(el) {
        choose(el.dataset.part);
        document.documentElement.dataset.view = partId;
        document.getElementById('view-title').textContent = part().title;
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
