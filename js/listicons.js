// Symbole für ToDo-Listen (Karteikasten-Reiter und Kopf der Pinnwand, js/views/todo.js). Gewählt beim Anlegen
// oder in den Listen-Einstellungen (list.icon), sonst am Namen erraten. Linien im Stil der App-Symbole (js/ui.js).

export const LIST_ICONS = [
  { key: 'haus', label: 'Haushalt', re: /haus|wohn|daheim|zuhause/i, d: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>' },
  { key: 'putzen', label: 'Putzen', re: /putz|reinig|wasch|bad|küche/i, d: '<path d="M9 8h5l2 4v9H8v-9z"/><path d="M10 8V5h4"/><path d="M14 5l4-1"/><path d="M19 7h2M19 10l2 1M19 4l2-1"/>' },
  { key: 'garten', label: 'Garten', re: /garten|pflanz|balkon|rasen/i, d: '<path d="M12 21v-9"/><path d="M12 12C12 7 8 5 4 5c0 4 3 7 8 7z"/><path d="M12 15c0-4 3-6 7-6 0 4-3 6-7 6z"/>' },
  { key: 'admin', label: 'Admin', re: /admin|büro|papier|steuer|versicher|post|amt/i, d: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h6"/>' },
  { key: 'wohnung', label: 'Einrichten', re: /einricht|möbel|umzug|renov|zimmer/i, d: '<path d="M4 18v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6"/><path d="M3 18h18v2H3z"/><path d="M7 10V7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3"/>' },
  { key: 'auto', label: 'Auto', re: /auto|garage|pneu|reifen/i, d: '<path d="M3 16v-4l2-5h14l2 5v4z"/><path d="M3 12h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>' },
  { key: 'velo', label: 'Velo', re: /velo|fahrrad|bike/i, d: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16l4-8h5l3 8M10 8l2 8H6M14 5h2"/>' },
  { key: 'kind', label: 'Kinder', re: /kind|baby|schule|kita/i, d: '<path d="M4 10h14a7 7 0 0 1-14 0z"/><path d="M11 10V3a7 7 0 0 1 7 7"/><circle cx="7" cy="20" r="1.5"/><circle cx="15" cy="20" r="1.5"/><path d="M18 10l2-3"/>' },
  { key: 'tier', label: 'Tiere', re: /tier|hund|katze|vet/i, d: '<circle cx="6" cy="10" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="14" cy="6" r="2"/><circle cx="18" cy="10" r="2"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5c0 2-2 3-4 2-2 1-4 0-4-2z"/>' },
  { key: 'werkzeug', label: 'Reparatur', re: /repar|werkzeug|handwerk|flick|defekt/i, d: '<path d="M14 6a4 4 0 0 0 5 5l-9 9a2 2 0 0 1-3-3l9-9a4 4 0 0 0-2-2z"/><path d="M15 4l2-1 4 4-1 2"/>' },
  { key: 'arbeit', label: 'Arbeit', re: /arbeit|job|projekt|geschäft/i, d: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M3 13h18"/>' },
  { key: 'geld', label: 'Finanzen', re: /geld|finanz|rechnung|zahl|bank|budget/i, d: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>' },
  { key: 'gesund', label: 'Gesundheit', re: /gesund|arzt|zahn|medi|apothek/i, d: '<path d="M12 20s-8-5-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/><path d="M9 11h6M12 8v6"/>' },
  { key: 'reise', label: 'Reisen', re: /reise|ferien|urlaub|pack|flug/i, d: '<path d="M3 13l18-7-5 16-4-6z"/><path d="M12 16l9-10"/>' },
  { key: 'fest', label: 'Feste', re: /fest|party|geburtstag|hochzeit|weihnacht|feier/i, d: '<path d="M4 20l5-14 9 9z"/><path d="M14 4v2M19 5l-2 2M20 10h-2M15 9l3-3"/>' },
  { key: 'sport', label: 'Sport', re: /sport|training|fitness|lauf/i, d: '<circle cx="12" cy="12" r="9"/><path d="M12 3c3 3 3 15 0 18M3 12h18M5 6c4 2 10 2 14 0M5 18c4-2 10-2 14 0"/>' },
  { key: 'liste', label: 'Allgemein', d: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>' },
];

const byKey = (key) => LIST_ICONS.find((i) => i.key === key);
export const guessListIcon = (name) => LIST_ICONS.find((i) => i.re?.test(name || '')) || LIST_ICONS.at(-1);
// Packlisten bekommen ohne eigene Wahl den Flieger
export const listIconKey = (list) => (byKey(list?.icon) || (list?.kind === 'pack' ? byKey('reise') : guessListIcon(list?.name))).key;

export const listIconSvg = (key, cls = 'icon') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(byKey(key) || LIST_ICONS.at(-1)).d}</svg>`;

// Auswahl im Fenster (Radio-Knöpfe name="icon"), vorgewählt: gewählt oder erraten
export const listIconPicker = (key) => `
  <div class="field"><span>Symbol</span>
    <div class="li-pick" role="radiogroup" aria-label="Symbol">
      ${LIST_ICONS.map((i) => `<label class="li-opt"><input type="radio" name="icon" value="${i.key}"${i.key === key ? ' checked' : ''}><span class="li-ic">${listIconSvg(i.key)}</span><span>${i.label}</span></label>`).join('')}
    </div>
  </div>`;
export const validIcon = (v) => (byKey(v) ? String(v) : '');
