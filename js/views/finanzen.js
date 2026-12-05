// Geld → Finanzen: Finanzplaner mit Jahresplan (Tabelle, Kategorien × Monate, Plan oder Ist), Monat (Ausgaben und
// Rechnungen erfassen – auf Wunsch geteilt, im Budget zählt dann nur der eigene Anteil –, Plan gegen Ist, Buchungen),
// alle Rechnungen & Ausgaben (Suche, Filter, offen/bezahlt), Abos (monatlich automatisch, jährliche im Monat aktivieren) und Töpfe (Kategorien mit Ziel, Zuweisung je Monat = Plan). Umschaltbar «Persönlich» | «Haushalt»; beides nur auf diesem Gerät (js/finanz.js).
// Am Desktop mit Seitennavigation links und breiter Tabelle, am iPhone untereinander.

import { refresh, state } from '../store.js';
import { closeSheet, esc, icon, money, openSheet, toast } from '../ui.js';
import { todayKey } from '../dates.js';
import {
  GROUPS, aboActive, aboMonth, aboYear, fid, fillYear, francs, groupName, isOpenBill, istOf, loadData, monthEntries, monthSummary, othersShare, parseAmount,
  planOf, potStatus, saveData, setPlan, shareOf, toggleAbo, yearSums,
} from '../finanz.js';

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONTHS_LONG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const PAGES = [['monat', 'Monat', 'chart'], ['jahr', 'Jahr', 'calendar'], ['buchungen', 'Buchungen', 'receipt'], ['abos', 'Abos', 'refresh'], ['toepfe', 'Töpfe', 'star']];
const SPLITS = [['none', 'Nur ich'], ['half', 'Hälfte (50 %)'], ['third', 'Ein Drittel'], ['custom', 'Eigener Anteil …']];
const SCOPES = [['personal', 'Persönlich', 'lock'], ['household', 'Haushalt', 'users']];

const UI_KEY = 'haushalt.finanzen.ui';
const now = new Date();
let ui = { page: 'monat', scope: 'personal', year: now.getFullYear(), month: now.getMonth(), yearMode: 'plan', f: { q: '', cat: '', kind: 'all', status: 'all' } };
try { ui = { ...ui, ...JSON.parse(localStorage.getItem(UI_KEY)), year: now.getFullYear(), month: now.getMonth() }; } catch { /* Standard */ }
if (ui.page === 'ruecklagen') ui.page = 'toepfe';
const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({ page: ui.page, scope: ui.scope })); } catch { /* privates Fenster */ } };

const cache = {};
const data = () => (cache[ui.scope] ||= loadData(ui.scope));
function commit() {
  if (!saveData(ui.scope, data())) toast('Nicht gespeichert – Speicher dieses Browsers voll oder gesperrt');
  refresh();
}
const isIncomeCat = (id) => data().categories.find((c) => c.id === id)?.group === 'income';
const catName = (id) => data().categories.find((c) => c.id === id)?.name || 'Ohne Kategorie';
const isCurrentYear = () => ui.year === now.getFullYear();

// ---------- Kopf: Titel, Persönlich/Haushalt, Erfassen ----------
const scopeSeg = () => `<div class="seg fin-scope" role="group" aria-label="Bereich">${SCOPES.map(([id, label, ic]) => `
  <button type="button" class="seg-btn" data-action="finScope" data-id="${id}" aria-pressed="${id === ui.scope}">${icon(ic, 'icon-xs')} ${label}</button>`).join('')}</div>`;

// Titel mit Vor/Zurück links und rechts (eine Zeile), darunter Persönlich/Haushalt
function head(title, action, prevLabel, nextLabel) {
  return `<div class="fin-head">
    <div class="fin-titlebar">
      <button type="button" class="icon-btn" data-action="${action}" data-d="-1" aria-label="${prevLabel}">${icon('left')}</button>
      <h2 class="fin-title">${esc(title)}</h2>
      <button type="button" class="icon-btn" data-action="${action}" data-d="1" aria-label="${nextLabel}">${icon('right')}</button>
    </div>
    ${scopeSeg()}
  </div>`;
}

const kpi = (label, value, note = '', cls = '') => `<div class="fin-kpi ${cls}"><small>${esc(label)}</small><b>${value}</b>${note ? `<em>${note}</em>` : ''}</div>`;

// ---------- Jahr ----------
function chartHtml(s) {
  const max = Math.max(1, ...s.inc, ...s.out);
  return `<div class="fin-chart" aria-hidden="true">${MONTHS.map((m, i) => `
    <div><span class="fin-bars"><i class="in" style="height:${(s.inc[i] / max) * 100}%"></i><i style="height:${(s.out[i] / max) * 100}%"></i></span>${m}</div>`).join('')}</div>`;
}

function yearTable(d, s) {
  const cur = isCurrentYear() ? now.getMonth() : -1;
  const ist = ui.yearMode === 'ist' ? istOf(d, ui.year) : null;
  const th = MONTHS.map((m, i) => `<th scope="col" class="${i === cur ? 'now' : ''}">${m}</th>`).join('');
  let body = '';
  for (const [g, label] of GROUPS) {
    const cats = d.categories.filter((c) => c.group === g);
    body += `<tr class="fin-g g-${g}"><th scope="rowgroup" colspan="14"><span>${label}</span>
      <button type="button" class="link-btn" data-action="finAddCat" data-group="${g}">${icon('plus', 'icon-xs')} Kategorie</button></th></tr>`;
    for (const c of cats) {
      const row = ist ? ist[c.id] || Array(12).fill(0) : planOf(d, ui.year, c.id);
      body += `<tr class="fin-r"><th scope="row"><button type="button" class="fin-cat" data-action="finEditCat" data-id="${c.id}">${esc(c.name)}</button>${c.goal ? `<span class="fin-goal-dot" title="Topf mit Ziel ${esc(goalText(c.goal))}">${icon('star', 'icon-xs')}</span>` : ''}</th>
        ${row.map((v, m) => (ist ? `<td class="${m === cur ? 'now' : ''}"><span class="fin-ro">${v ? francs(v) : '–'}</span></td>` : `<td class="${m === cur ? 'now' : ''}"><input class="fin-cell" id="fc-${c.id}-${m}" inputmode="decimal" autocomplete="off" data-change="finCell" data-cat="${c.id}" data-m="${m}" value="${v ? francs(v) : ''}" placeholder="–" aria-label="${esc(c.name)} ${MONTHS_LONG[m]}"></td>`)).join('')}
        <td class="fin-sum">${francs(row.reduce((a, b) => a + b, 0))}
          ${ist ? '' : `<button type="button" class="fin-fill" data-action="finFill" data-cat="${c.id}" title="Ersten Betrag auf alle Monate übertragen" aria-label="${esc(c.name)}: auf alle Monate übertragen">${icon('right', 'icon-xs')}</button>`}</td></tr>`;
    }
    // Abos: aus Geld → Finanzen → Abos, hier nur lesen (Plan)
    if (g === 'fixed' && !ist && d.abos?.length) {
      const row = aboYear(d, ui.year);
      body += `<tr class="fin-r"><th scope="row"><button type="button" class="fin-cat" data-action="finPage" data-id="abos">Abos</button></th>
        ${row.map((v, m) => `<td class="${m === cur ? 'now' : ''}"><span class="fin-ro">${v ? francs(v) : '–'}</span></td>`).join('')}
        <td class="fin-sum">${francs(row.reduce((a, b) => a + b, 0))}</td></tr>`;
    }
  }
  const sumRow = (label, arr, total, cls) => `<tr class="${cls}"><th scope="row">${label}</th>${arr.map((v, m) => `<td class="${m === cur ? 'now' : ''}${v < 0 ? ' neg' : ''}">${francs(v)}</td>`).join('')}<td class="fin-sum${total < 0 ? ' neg' : ''}">${francs(total)}</td></tr>`;
  body += sumRow('Einnahmen', s.inc, s.incTotal, 'fin-s');
  body += sumRow('Ausgaben, Rücklagen &amp; Sparen', s.out, s.outTotal, 'fin-s');
  body += sumRow('Überschuss', s.diff, s.diffTotal, 'fin-tot');
  return `<form class="fin-table-wrap" data-form="finTable" novalidate><button type="submit" hidden></button>
    <table class="fin-table"><thead><tr><th scope="col">${ui.year}</th>${th}<th scope="col">Jahr</th></tr></thead><tbody>${body}</tbody></table></form>`;
}

function yearPage() {
  const d = data();
  const s = yearSums(d, ui.year, ui.yearMode);
  const istMode = ui.yearMode === 'ist';
  const saving = s.byGroup.saving.reduce((a, b) => a + b, 0);
  const quote = s.incTotal ? Math.round(((saving + Math.max(0, s.diffTotal)) / s.incTotal) * 100) : 0;
  return `${head(`Jahresplan ${ui.year}`, 'finYear', 'Vorjahr', 'Nächstes Jahr')}
    <div class="fin-kpis">
      ${kpi(`Einnahmen ${ui.year}${istMode ? ' (erfasst)' : ''}`, francs(s.incTotal))}
      ${kpi('Ausgaben, Rücklagen & Sparen', francs(s.outTotal))}
      ${kpi('Überschuss', francs(s.diffTotal), s.incTotal ? `≈ ${francs(s.diffTotal / 12)} pro Monat` : '', `dark${s.diffTotal < 0 ? ' is-neg' : ''}`)}
      ${kpi('Sparquote', `${quote}%`, 'Sparen und Überschuss', 'lilac')}
    </div>
    ${s.incTotal || s.outTotal ? `<div class="card fin-card"><div class="fin-card-h"><h3>Einnahmen und Ausgaben je Monat</h3><span class="fin-legend"><span><i class="in"></i>Einnahmen</span><span><i></i>Ausgaben &amp; Sparen</span></span></div>${chartHtml(s)}</div>` : ''}
    <div class="card fin-card"><div class="fin-card-h"><h3>${istMode ? 'Erfasst je Monat' : 'Plan je Monat'}</h3>
      <div class="seg fin-mode" role="group" aria-label="Plan oder Ist"><button type="button" class="seg-btn" data-action="finYearMode" data-id="plan" aria-pressed="${!istMode}">Plan</button><button type="button" class="seg-btn" data-action="finYearMode" data-id="ist" aria-pressed="${istMode}">Ist</button></div>
      <small class="muted fin-mode-hint">${istMode ? 'Summe der erfassten Beträge (bei geteilten nur dein Anteil) · bearbeiten im Monat' : `Beträge in Franken · Enter oder Tab übernimmt · ${icon('right', 'icon-xs')} überträgt den ersten Betrag auf alle Monate`}</small></div>${yearTable(d, s)}</div>`;
}

// ---------- Monat ----------
function categoryOptions(selected) {
  const d = data();
  const order = ['variable', 'fixed', 'reserve', 'saving', 'income'];
  return order.map((g) => {
    const cats = d.categories.filter((c) => c.group === g);
    return cats.length ? `<optgroup label="${groupName(g)}">${cats.map((c) => `<option value="${c.id}"${c.id === selected ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
}

function entryForm() {
  const curMonth = isCurrentYear() && ui.month === now.getMonth();
  const date = curMonth ? todayKey() : `${ui.year}-${String(ui.month + 1).padStart(2, '0')}-01`;
  const names = [...new Set((state.members || []).map((m) => m.name).filter(Boolean))];
  return `<form class="card fin-card fin-entry" data-form="finEntry" novalidate>
    <div class="fin-card-h"><h3>Erfassen</h3><button type="button" class="icon-btn" data-action="finEntryToggle" aria-label="Erfassen schliessen">${icon('x', 'icon-sm')}</button></div>
    <p class="muted small fin-entry-hint">Einnahmen: Kategorie unter «Einnahmen» wählen.</p>
    <div class="fin-entry-top">
      <div class="seg" role="group" aria-label="Art">
        <label class="seg-btn"><input type="radio" name="kind" value="expense" data-input="finForm" checked> Ausgabe</label>
        <label class="seg-btn"><input type="radio" name="kind" value="bill" data-input="finForm"> Rechnung</label>
      </div>
      <label class="fin-inline"><span>Aufteilung</span><select class="select" id="fe-split" name="split" data-input="finForm">${SPLITS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
      <label class="fin-inline fe-custom" hidden><span>Mein Anteil</span><input class="input" id="fe-share" name="share" inputmode="decimal" placeholder="z. B. 80" autocomplete="off"></label>
      <label class="fin-inline fe-with" hidden><span>Geteilt mit</span><input class="input" id="fe-with" name="with" list="fe-names" placeholder="z. B. ${esc(names[0] || 'Noemi')}" maxlength="40" autocomplete="off"></label>
      <datalist id="fe-names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    </div>
    <div class="fin-entry-row">
      <input class="input" id="fe-amount" name="amount" inputmode="decimal" placeholder="Ganzer Betrag" autocomplete="off" required aria-label="Betrag">
      <select class="select" id="fe-cat" name="cat" aria-label="Kategorie">${categoryOptions(ui.lastCat)}</select>
      <input class="input" id="fe-date" name="date" type="date" value="${date}" aria-label="Datum">
      <input class="input" id="fe-note" name="note" placeholder="Notiz, z. B. Swisscom" maxlength="80" autocomplete="off" aria-label="Notiz">
      <label class="check-field fe-paid" hidden><input type="checkbox" name="paid"> bezahlt</label>
      <button type="submit" class="btn btn-primary">${icon('plus', 'icon-sm')} Speichern</button>
    </div>
  </form>`;
}

function budgetRows(s) {
  const rows = s.spend.filter((r) => r.plan || r.ist);
  if (!rows.length) return '<p class="muted small" style="margin:0">Noch nichts geplant – im Jahresplan Beträge eintragen.</p>';
  return rows.map((r) => {
    const pct = r.plan ? Math.min(100, (r.ist / r.plan) * 100) : (r.ist ? 100 : 0);
    const cls = r.ist > r.plan ? 'over' : r.plan && r.ist < r.plan && r.ist / r.plan >= 0.85 ? 'warn' : '';
    return `<div class="fin-bud"><b>${esc(r.cat.name)}</b><span class="fin-track"><i class="${cls}" style="width:${pct}%"></i></span>
      <span class="fin-bud-v${r.ist > r.plan ? ' neg' : ''}">${francs(r.ist)} <small>von ${francs(r.plan)}</small></span></div>`;
  }).join('');
}

// Eine Buchung: Datum, Notiz mit Hinweisen (Rechnung offen/bezahlt, geteilt), Kategorie, eigener Anteil (und ganzer Betrag)
function entryRow(e) {
  const others = othersShare(e);
  const hints = [];
  if (e.kind === 'bill') hints.push(e.paid ? '<span class="fin-tag ok">Rechnung · bezahlt</span>' : `<span class="fin-tag open">Rechnung · offen, fällig ${Number(e.date.slice(8))}. ${MONTHS[Number(e.date.slice(5, 7)) - 1]}</span>`);
  if (others) hints.push(`<span class="fin-tag split">geteilt${e.splitWith ? ` mit ${esc(e.splitWith)}` : ''} · Anteil anderer ${money(others)}</span>`);
  return `<li>
    <small>${Number(e.date.slice(8))}. ${MONTHS[Number(e.date.slice(5, 7)) - 1]}</small>
    <span class="fin-tx-n"><span>${esc(e.note || catName(e.catId))}</span>${hints.length ? `<span class="fin-tx-h">${hints.join('')}</span>` : ''}</span>
    <span class="fin-pill">${esc(catName(e.catId))}</span>
    <span class="fin-tx-a"><b>${money(e.amount)}</b>${others ? `<small>von ${money(e.total)}</small>` : ''}</span>
    <span class="fin-tx-x">${e.kind === 'bill' ? `<button type="button" class="icon-btn${e.paid ? ' is-on' : ''}" data-action="finPaid" data-id="${e.id}" aria-pressed="${!!e.paid}" aria-label="${e.paid ? 'Wieder offen' : 'Als bezahlt markieren'}">${icon('check', 'icon-sm')}</button>` : ''}<button type="button" class="icon-btn" data-action="finDelEntry" data-id="${e.id}" aria-label="Buchung löschen">${icon('trash', 'icon-sm')}</button></span>
  </li>`;
}

function entriesHtml(list) {
  if (!list.length) return '<p class="muted small" style="margin:4px 0 0">Noch keine Buchungen in diesem Monat.</p>';
  return `<ul class="fin-tx">${list.map(entryRow).join('')}</ul>`;
}

const pots = (d) => d.categories.filter((c) => c.goal);
const goalText = (g) => (g.type === 'monthly' ? `${francs(g.amount)} pro Monat` : `${francs(g.amount)}${g.due ? ` bis ${dueLabel(g.due)}` : ''}`);

function potsMini(d) {
  const list = pots(d);
  if (!list.length) return `<div class="card fin-card"><div class="fin-card-h"><h3>Töpfe</h3></div><p class="muted small" style="margin:0">Kategorien mit Ziel, z. B. Ferien 3'600 bis Juli oder Lebensmittel 650 pro Monat.</p><button type="button" class="btn btn-sm" style="margin-top:10px" data-action="finPage" data-id="toepfe">Topf anlegen</button></div>`;
  return `<div class="card fin-card"><div class="fin-card-h"><h3>Töpfe · ${MONTHS[ui.month]}</h3><button type="button" class="link-btn" data-action="finPage" data-id="toepfe">Zuweisen</button></div>
    ${list.map((c) => { const st = potStatus(d, c, ui.year, ui.month); return `<div class="fin-goal">${ring(st.pct)}<span><b>${esc(c.name)}</b><small>${francs(st.assigned)} von ${esc(goalText(c.goal))}</small></span>${st.need ? `<span class="fin-pill">fehlt ${francs(st.need)}</span>` : '<span class="fin-tag ok">im Plan</span>'}</div>`; }).join('')}</div>`;
}

const dueLabel = (due) => { const [y, m] = due.split('-').map(Number); return `${MONTHS_LONG[m - 1]} ${y}`; };
const ring = (pct) => `<svg class="fin-ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="17" class="t"/><circle cx="22" cy="22" r="17" class="v" stroke-dasharray="${(pct / 100) * 106.8} 200" transform="rotate(-90 22 22)"/><text x="22" y="26" text-anchor="middle">${pct}%</text></svg>`;

// ---------- Abos ----------
const RHYTHM = { m: 'monatlich', y: 'jährlich' };
const abos = (d) => [...(d.abos || [])].sort((a, b) => (a.rhythm === 'y') - (b.rhythm === 'y') || b.amount - a.amount);

// Karte im Monat: kompakt, monatliche als eine Zeile, jährliche mit Kästchen
function abosMini(d) {
  const list = abos(d);
  if (!list.length) return `<div class="card fin-card fin-abos"><div class="fin-card-h"><h3>Abos</h3><button type="button" class="link-btn" data-action="finPage" data-id="abos">Erfassen</button></div><p class="muted small" style="margin:0">Monatliche zählen automatisch, jährliche aktivierst du im Fälligkeitsmonat.</p></div>`;
  const monthly = list.filter((a) => a.rhythm !== 'y');
  const yearly = list.filter((a) => a.rhythm === 'y');
  return `<div class="card fin-card fin-abos"><div class="fin-card-h"><h3>Abos · ${MONTHS[ui.month]} ${francs(aboMonth(d, ui.year, ui.month))}</h3><button type="button" class="link-btn" data-action="finPage" data-id="abos">Alle</button></div>
    <div class="fin-abo-list">
    ${monthly.length ? `<div class="fin-abo"><span class="fin-abo-ico">↻</span><span class="fin-abo-n">Monatlich <small>${esc(monthly.map((a) => a.name).join(', '))}</small></span><b>${francs(monthly.reduce((s, a) => s + a.amount, 0))}</b></div>` : ''}
    ${yearly.map((a) => {
      const on = aboActive(a, ui.year, ui.month);
      return `<div class="fin-abo${on ? '' : ' is-off'}"><button type="button" class="check${on ? ' is-on' : ''}" data-action="finAboActive" data-id="${a.id}" aria-pressed="${on}" aria-label="${esc(a.name)} ${on ? 'nicht mehr' : ''} im ${MONTHS_LONG[ui.month]} zahlen">${icon('check', 'icon-sm')}</button>
        <span class="fin-abo-n">${esc(a.name)} <small>jährlich${on ? '' : ' · antippen, wenn fällig'}</small></span><b>${francs(a.amount)}</b></div>`;
    }).join('')}</div></div>`;
}

// Jährliches Abo: in welchen Monaten des Jahres aktiviert
function aboWhen(a, year) {
  const ms = Object.keys(a.active || {}).filter((k) => k.startsWith(`${year}-`)).map((k) => MONTHS[Number(k.slice(5, 7)) - 1]);
  return ms.length ? ms.join(', ') : 'offen';
}

function abosPage() {
  const d = data();
  const list = abos(d);
  const m = list.filter((a) => a.rhythm !== 'y');
  const y = list.filter((a) => a.rhythm === 'y');
  const sum = (l) => l.reduce((s, a) => s + a.amount, 0);
  const row = (a, extra) => `<button type="button" class="fin-abo fin-abo-btn" data-action="finEditAbo" data-id="${a.id}"><span class="fin-abo-n">${esc(a.name)}${extra ? ` <small>${extra}</small>` : ''}</span><b>${francs(a.amount)}</b></button>`;
  const group = (title, l, extra) => l.length ? `<div class="fin-abo-g"><span>${title}</span><b>${francs(sum(l))}</b></div>${l.map((a) => row(a, extra?.(a))).join('')}` : '';
  return `${head(`Abos ${ui.year}`, 'finYear', 'Vorjahr', 'Nächstes Jahr')}
    ${list.length ? `<div class="fin-abo-sum"><span><small>pro Monat</small><b>${francs(sum(m))}</b></span><span><small>jährliche</small><b>${francs(sum(y))}</b></span><span><small>aufs Jahr</small><b>${francs(sum(m) * 12 + sum(y))}</b></span></div>
    <div class="card fin-card fin-abo-list">
      ${group('Monatlich', m)}
      ${group('Jährlich', y, (a) => `bezahlt ${ui.year}: ${esc(aboWhen(a, ui.year))}`)}
    </div>
    <p class="muted small fin-hint">Antippen zum Bearbeiten. Jährliche im Monat («Monat» → Karte «Abos») abhaken, wenn fällig.</p>`
    : '<div class="empty"><strong>Noch keine Abos</strong>Streaming, Handy, Zeitung, Fitness … einmal erfassen.</div>'}
    <button type="button" class="btn btn-primary btn-block" data-action="finEditAbo">${icon('plus', 'icon-sm')} Abo erfassen</button>`;
}

function openAbo(abo) {
  const d = data();
  openSheet({
    title: abo ? 'Abo bearbeiten' : 'Abo erfassen',
    body: `
      <label class="field"><span>Name</span><input class="input" name="name" value="${esc(abo?.name || '')}" maxlength="40" required placeholder="z. B. Netflix, Zeitung" autocomplete="off"></label>
      <label class="field"><span>Betrag</span><input class="input" name="amount" inputmode="decimal" value="${abo ? (abo.amount / 100).toFixed(2) : ''}" placeholder="z. B. 18.90" required autocomplete="off"></label>
      <div class="field"><span>Rhythmus</span><div class="seg seg-wide" role="group">
        <label class="seg-btn"><input type="radio" name="rhythm" value="m"${abo?.rhythm !== 'y' ? ' checked' : ''}> Monatlich</label>
        <label class="seg-btn"><input type="radio" name="rhythm" value="y"${abo?.rhythm === 'y' ? ' checked' : ''}> Jährlich</label>
      </div></div>
      <div class="field fin-abo-due"><span>Jährlich fällig ${ui.year} im</span><div class="fin-abo-months">${MONTHS.map((m, i) => `<label class="fin-abo-mo"><input type="checkbox" name="due" value="${i}"${abo?.active?.[`${ui.year}-${String(i + 1).padStart(2, '0')}`] ? ' checked' : ''}><span>${m}</span></label>`).join('')}</div>
        <small class="muted">Nur für jährliche Abos. Anderes Jahr: oben auf der Seite «Abos» das Jahr wechseln. Auch später auf der Monatsübersicht abhakbar.</small></div>`,
    submitLabel: 'Speichern',
    footer: abo ? '<button type="button" class="btn btn-danger btn-block" data-sheet-action="del">Abo löschen</button>' : '',
    onSubmit(f) {
      const name = String(f.get('name') || '').trim();
      const amount = parseAmount(f.get('amount'));
      if (!name || !amount) { toast('Name und Betrag angeben'); return false; }
      const rhythm = f.get('rhythm') === 'y' ? 'y' : 'm';
      d.abos ||= [];
      const active = Object.fromEntries(Object.entries(abo?.active || {}).filter(([k]) => !k.startsWith(`${ui.year}-`)));
      if (rhythm === 'y') for (const i of f.getAll('due')) active[`${ui.year}-${String(Number(i) + 1).padStart(2, '0')}`] = true;
      if (abo) Object.assign(abo, { name, amount, rhythm, active });
      else d.abos.push({ id: fid(), name, amount, rhythm, active });
      commit();
      toast(`Abo «${name}» gespeichert`);
    },
    actions: {
      del() {
        d.abos = d.abos.filter((a) => a !== abo);
        closeSheet();
        commit();
        toast(`«${abo.name}» gelöscht`, { label: 'Rückgängig', run: () => { d.abos.push(abo); commit(); } });
      },
    },
  });
}

function monthPage() {
  const d = data();
  const s = monthSummary(d, ui.year, ui.month);
  return `${head(`${MONTHS_LONG[ui.month]} ${ui.year}`, 'finMonth', 'Vormonat', 'Nächster Monat')}
    ${kpi('Bleibt diesen Monat', francs(s.left), 'nach allem Geplanten', `dark fin-hero${s.left < 0 ? ' is-neg' : ''}`)}
    <div class="fin-kpis">
      ${kpi('Einnahmen', francs(s.incomeIst || s.incomePlan), s.incomeIst ? (s.incomePlan ? `geplant ${francs(s.incomePlan)}` : 'erfasst') : 'geplant')}
      ${kpi('Geplant', francs(s.outPlan), 'inkl. Töpfe')}
      ${kpi('Abos', francs(s.aboPlan), 'separat, siehe unten', 'lilac')}
      ${kpi('Ausgegeben', francs(s.outIst), s.spend.some((r) => r.ist > r.plan) ? `<span class="neg">${esc(s.spend.filter((r) => r.ist > r.plan).map((r) => r.cat.name).slice(0, 2).join(', '))} über Plan</span>` : '')}
    </div>
    ${abosMini(d)}
    ${ui.entryOpen ? entryForm() : `<button type="button" class="btn btn-primary btn-block fin-entry-open" data-action="finEntryToggle">${icon('plus', 'icon-sm')} Ausgabe oder Rechnung erfassen</button>`}
    <div class="fin-cols">
      <div class="card fin-card"><div class="fin-card-h"><h3>Plan und Ist je Kategorie</h3><small class="muted">Balken = ausgegeben</small></div>${budgetRows(s)}
        <div class="fin-card-h" style="margin-top:18px"><h3>Buchungen</h3></div>${entriesHtml(monthEntries(d, ui.year, ui.month))}</div>
      <div class="fin-side">${potsMini(d)}</div>
    </div>`;
}

// ---------- Rechnungen & Ausgaben ----------
function bookingsPage() {
  const d = data();
  const f = ui.f;
  const q = f.q.trim().toLowerCase();
  const list = d.entries
    .filter((e) => e.date?.startsWith(`${ui.year}-`))
    .filter((e) => !f.cat || e.catId === f.cat)
    .filter((e) => f.kind === 'all' || (f.kind === 'bill' ? e.kind === 'bill' : e.kind !== 'bill'))
    .filter((e) => f.status === 'all' || (f.status === 'open' ? isOpenBill(e) : e.kind === 'bill' && e.paid))
    .filter((e) => !q || `${e.note} ${catName(e.catId)} ${e.splitWith || ''}`.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.id > a.id ? 1 : -1));
  const sum = (fn) => list.reduce((s, e) => s + fn(e), 0);
  const openBills = d.entries.filter(isOpenBill);
  const months = [...new Set(list.map((e) => e.date.slice(0, 7)))];
  const segBtns = (key, opts) => opts.map(([v, l]) => `<button type="button" class="seg-btn" data-action="finFilterSet" data-key="${key}" data-id="${v}" aria-pressed="${f[key] === v}">${l}</button>`).join('');
  return `${head(`Buchungen ${ui.year}`, 'finYear', 'Vorjahr', 'Nächstes Jahr')}
    <div class="fin-kpis">
      ${kpi('Gefunden', String(list.length), f.q || f.cat || f.kind !== 'all' || f.status !== 'all' ? 'mit Filter' : `alle aus ${ui.year}`)}
      ${kpi('Ausgaben (dein Anteil)', francs(sum((e) => (isIncomeCat(e.catId) ? 0 : e.amount))), list.some((e) => isIncomeCat(e.catId)) ? `Einnahmen ${francs(sum((e) => (isIncomeCat(e.catId) ? e.amount : 0)))}` : '')}
      ${kpi('Anteil anderer', francs(sum(othersShare)), 'bei geteilten Beträgen', 'lilac')}
      ${kpi('Offene Rechnungen', francs(openBills.reduce((s, e) => s + (e.total || e.amount), 0)), openBills.length ? `${openBills.length} offen (alle Jahre)` : 'nichts offen', `dark${openBills.length ? ' is-neg' : ''}`)}
    </div>
    <div class="card fin-card fin-filters">
      <label class="search fin-search">${icon('search')}<input class="input" id="ff-q" type="search" data-input="finFilter" data-key="q" value="${esc(f.q)}" placeholder="Suchen: Notiz, Kategorie, Person" autocomplete="off"></label>
      <select class="select" id="ff-cat" data-input="finFilter" data-key="cat" aria-label="Kategorie"><option value="">Alle Kategorien</option>${categoryOptions(f.cat)}</select>
      <div class="seg" role="group" aria-label="Art">${segBtns('kind', [['all', 'Alle'], ['expense', 'Ausgaben'], ['bill', 'Rechnungen']])}</div>
      <div class="seg" role="group" aria-label="Status">${segBtns('status', [['all', 'Alle'], ['open', 'Offen'], ['paid', 'Bezahlt']])}</div>
    </div>
    ${months.length ? months.map((k) => {
      const items = list.filter((e) => e.date.startsWith(k));
      const [y, m] = k.split('-').map(Number);
      return `<div class="card fin-card"><div class="fin-card-h"><h3>${MONTHS_LONG[m - 1]} ${y}</h3><small class="muted">${items.length} · Ausgaben (dein Anteil) ${money(items.reduce((s, e) => s + (isIncomeCat(e.catId) ? 0 : e.amount), 0))}</small></div><ul class="fin-tx">${items.map(entryRow).join('')}</ul></div>`;
    }).join('') : '<div class="empty"><strong>Nichts gefunden</strong>Filter anpassen oder im Monat etwas erfassen.</div>'}`;
}

// ---------- Töpfe ----------
function prevPlan(d, catId) {
  return ui.month ? planOf(d, ui.year, catId)[ui.month - 1] : planOf(d, ui.year - 1, catId)[11];
}

function potCard(d, c) {
  const st = potStatus(d, c, ui.year, ui.month);
  const prev = prevPlan(d, c.id);
  const suggest = st.required;
  return `<div class="card fin-card fin-pot">
    <div class="fin-pot-h"><div><h3>${esc(c.name)}</h3><p class="muted small">Ziel ${esc(goalText(c.goal))}${st.type === 'total' && c.goal.start ? ` · ${francs(c.goal.start)} schon da${c.goal.since ? ` (${esc(dueLabel(c.goal.since))})` : ''}` : ''}</p></div>
      <button type="button" class="btn btn-sm" data-action="finEditPot" data-id="${c.id}">Bearbeiten</button></div>
    <div class="fin-pot-bar"><span class="fin-track"><i class="${st.pct >= 100 ? '' : 'warn-soft'}" style="width:${st.pct}%"></i></span><b>${st.pct}%</b></div>
    <div class="fin-pot-nums">
      <span><small>${st.type === 'monthly' ? `Zugewiesen ${MONTHS[ui.month]}` : 'Zugewiesen bis jetzt'}</small><b>${francs(st.assigned)}</b></span>
      <span><small>${st.type === 'monthly' ? 'Ausgegeben' : 'Ausgegeben bisher'}</small><b>${francs(st.spent)}</b></span>
      <span><small>Stand im Topf</small><b class="${st.balance < 0 ? 'neg' : ''}">${francs(st.balance)}</b></span>
      <span><small>${st.type === 'monthly' ? 'Fehlt diesen Monat' : st.monthsLeft > 1 ? `Nötig pro Monat · noch ${st.monthsLeft} Mt.` : 'Nötig diesen Monat'}</small><b>${st.type === 'monthly' ? (st.need ? francs(st.need) : '–') : st.required ? francs(st.required) : '–'}</b>${st.type === 'total' && st.need ? `<small>davon fehlen noch ${francs(st.need)}</small>` : ''}</span>
    </div>
    <form class="fin-assign" data-form="finTable" novalidate><button type="submit" hidden></button>
      <label for="pa-${c.id}">Zuweisung ${MONTHS_LONG[ui.month]}</label>
      <input class="input" id="pa-${c.id}" inputmode="decimal" autocomplete="off" data-change="finAssign" data-cat="${c.id}" value="${st.thisMonth ? francs(st.thisMonth) : ''}" placeholder="0">
      ${suggest && suggest !== st.thisMonth ? `<button type="button" class="btn btn-sm btn-primary" data-action="finAssignSet" data-cat="${c.id}" data-v="${suggest}">${st.type === 'monthly' ? 'Ziel' : 'Nötig'}: ${francs(suggest)}</button>` : ''}
      ${prev && prev !== st.thisMonth ? `<button type="button" class="btn btn-sm" data-action="finAssignSet" data-cat="${c.id}" data-v="${prev}">Wie Vormonat: ${francs(prev)}</button>` : ''}
    </form>
  </div>`;
}

function potsPage() {
  const d = data();
  const list = pots(d);
  const sts = list.map((c) => potStatus(d, c, ui.year, ui.month));
  const sum = (k) => sts.reduce((s, x) => s + x[k], 0);
  const done = sts.filter((x) => !x.need).length;
  return `${head(`Töpfe · ${MONTHS[ui.month]} ${ui.year}`, 'finMonth', 'Vormonat', 'Nächster Monat')}
    <p class="muted small fin-hint">Ein Topf ist eine Kategorie mit Ziel: ein Gesamtbetrag bis zu einem Datum (z. B. Ferien) oder ein fixer Betrag pro Monat (z. B. Lebensmittel). Was du hier zuweist, ist der Plan dieses Monats – dieselbe Zahl wie in der Jahrestabelle. Buchungen in der Kategorie gelten als aus dem Topf ausgegeben.</p>
    ${list.length ? `<div class="fin-kpis">
      ${kpi(`Zugewiesen ${MONTHS_LONG[ui.month]}`, francs(sum('thisMonth')))}
      ${kpi('Fehlt noch', francs(sum('need')), `damit alle Töpfe im ${MONTHS_LONG[ui.month]} im Plan sind`, sum('need') ? 'lilac' : '')}
      ${kpi('Töpfe im Plan', `${done} / ${list.length}`)}
      ${kpi('Stand aller Töpfe', francs(sum('balance')), 'zugewiesen minus ausgegeben', 'dark')}
    </div>${list.map((c) => potCard(d, c)).join('')}` : '<div class="empty"><strong>Noch keine Töpfe</strong>Eine Kategorie bekommt ein Ziel – dann siehst du hier, was noch fehlt.</div>'}
    <button type="button" class="btn btn-primary" data-action="finEditPot">${icon('plus', 'icon-sm')} Topf anlegen</button>`;
}

// ---------- Fenster ----------
function openCategory(cat, group) {
  const d = data();
  const used = cat && d.entries.some((e) => e.catId === cat.id);
  openSheet({
    title: cat ? 'Kategorie bearbeiten' : 'Neue Kategorie',
    body: `
      <label class="field"><span>Name</span><input class="input" name="name" value="${esc(cat?.name || '')}" maxlength="40" required autocomplete="off"></label>
      <label class="field"><span>Gruppe</span><select class="select" name="group">${GROUPS.map(([g, l]) => `<option value="${g}"${g === (cat?.group || group) ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      ${cat && used ? '<p class="muted small">Diese Kategorie hat Buchungen. Beim Löschen bleiben sie erhalten, stehen dann unter «Ohne Kategorie».</p>' : ''}`,
    submitLabel: 'Speichern',
    footer: cat ? '<button type="button" class="btn btn-danger btn-block" data-sheet-action="del">Kategorie löschen</button>' : '',
    onSubmit(f) {
      const name = String(f.get('name') || '').trim();
      const g = String(f.get('group'));
      if (!name) return false;
      if (cat) Object.assign(cat, { name, group: g });
      else d.categories.push({ id: fid(), name, group: g });
      commit();
    },
    actions: {
      del() {
        d.categories = d.categories.filter((c) => c.id !== cat.id);
        for (const y of Object.keys(d.plans)) delete d.plans[y][cat.id];
        closeSheet();
        commit();
        toast(`«${cat.name}» gelöscht`);
      },
    },
  });
}

function openPot(cat) {
  const d = data();
  const free = d.categories.filter((c) => c.group !== 'income' && (!c.goal || c === cat));
  if (!free.length) { toast('Alle Kategorien haben schon ein Ziel – im Jahresplan eine neue anlegen'); return; }
  const g = cat?.goal || { type: 'total', amount: 0, due: '', start: 0 };
  const order = ['reserve', 'saving', 'variable', 'fixed'];
  const options = order.map((grp) => {
    const cs = free.filter((c) => c.group === grp);
    return cs.length ? `<optgroup label="${groupName(grp)}">${cs.map((c) => `<option value="${c.id}"${c === cat ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  openSheet({
    title: cat ? `Topf «${cat.name}»` : 'Neuer Topf',
    body: `
      <label class="field"><span>Kategorie</span><select class="select" name="cat"${cat ? ' disabled' : ''}>${options}</select></label>
      <div class="field"><span>Ziel</span><div class="seg seg-wide" role="group">
        <label class="seg-btn"><input type="radio" name="type" value="total"${g.type === 'total' ? ' checked' : ''}> Gesamtbetrag bis Datum</label>
        <label class="seg-btn"><input type="radio" name="type" value="monthly"${g.type === 'monthly' ? ' checked' : ''}> Fix pro Monat</label>
      </div></div>
      <label class="field"><span>Zielbetrag</span><input class="input" name="amount" inputmode="decimal" value="${g.amount ? francs(g.amount) : ''}" placeholder="z. B. 3'600 oder 650" required autocomplete="off"></label>
      <div class="row">
        <label class="field"><span>Fällig <small class="muted">(nur Gesamtbetrag)</small></span><input class="input" name="due" type="month" value="${esc(g.due || '')}"></label>
        <label class="field"><span>Schon angespart <small class="muted">(bis jetzt, ohne Zuweisungen ab diesem Monat)</small></span><input class="input" name="start" inputmode="decimal" value="${g.start ? francs(g.start) : ''}" placeholder="0" autocomplete="off"></label>
      </div>`,
    submitLabel: 'Speichern',
    footer: cat ? '<button type="button" class="btn btn-danger btn-block" data-sheet-action="del">Ziel entfernen</button>' : '',
    onSubmit(f) {
      const target = cat || d.categories.find((c) => c.id === f.get('cat'));
      const amount = parseAmount(f.get('amount'));
      if (!target || !amount) { toast('Zielbetrag angeben'); return false; }
      const type = f.get('type') === 'monthly' ? 'monthly' : 'total';
      const start = parseAmount(f.get('start')) || 0;
      // Ab wann Zuweisungen zählen: beim Anlegen oder neuem Startbetrag ab dem angeschauten Monat (davor steckt im Startbetrag)
      const since = cat?.goal?.type === 'total' && cat.goal.start === start && cat.goal.since ? cat.goal.since : `${ui.year}-${String(ui.month + 1).padStart(2, '0')}`;
      target.goal = type === 'monthly' ? { type, amount } : { type, amount, due: String(f.get('due') || ''), start, since };
      commit();
      toast(`Topf «${target.name}» gespeichert`);
    },
    actions: {
      del() {
        delete cat.goal;
        closeSheet();
        commit();
        toast(`Ziel von «${cat.name}» entfernt – die Kategorie bleibt`);
      },
    },
  });
}

// ---------- Ansicht ----------
export default {
  id: 'finanzen',
  title: 'Finanzen',
  short: 'Finanzen',
  segIcon: 'chart',

  render() {
    const page = PAGES.some(([id]) => id === ui.page) ? ui.page : 'monat';
    const content = page === 'jahr' ? yearPage() : page === 'toepfe' ? potsPage() : page === 'buchungen' ? bookingsPage() : page === 'abos' ? abosPage() : monthPage();
    return `<div class="fin">
      <nav class="fin-nav" aria-label="Finanzen">${PAGES.map(([id, label, ic]) => `
        <button type="button" class="fin-nav-btn" data-action="finPage" data-id="${id}" aria-current="${id === page ? 'page' : 'false'}">${icon(ic, 'icon-sm')}<span>${label}</span></button>`).join('')}
        <p class="fin-nav-note">${icon('lock', 'icon-xs')} Nur auf diesem Gerät gespeichert</p>
      </nav>
      <section class="fin-main">${content}</section>
    </div>`;
  },

  actions: {
    finPage(el) { ui.page = el.dataset.id; saveUi(); refresh(); window.scrollTo(0, 0); },
    // Erfassen auf Wunsch aufklappen; bleibt offen, bis man es schliesst (für mehrere Buchungen nacheinander)
    finEntryToggle() {
      ui.entryOpen = !ui.entryOpen;
      refresh();
      if (ui.entryOpen) requestAnimationFrame(() => document.getElementById('fe-amount')?.focus());
    },
    finScope(el) { ui.scope = el.dataset.id; saveUi(); refresh(); },
    finYear(el) { ui.year += Number(el.dataset.d); refresh(); },
    finYearMode(el) { ui.yearMode = el.dataset.id; refresh(); },
    finFilterSet(el) { ui.f = { ...ui.f, [el.dataset.key]: el.dataset.id }; refresh(); },
    finPaid(el) {
      const e = data().entries.find((x) => x.id === el.dataset.id);
      if (!e) return;
      e.paid = !e.paid;
      commit();
      toast(e.paid ? 'Als bezahlt markiert' : 'Wieder offen');
    },
    finMonth(el) {
      const m = ui.month + Number(el.dataset.d);
      ui.year += Math.floor(m / 12);
      ui.month = ((m % 12) + 12) % 12;
      refresh();
    },
    finAddCat(el) { openCategory(null, el.dataset.group); },
    finEditCat(el) { openCategory(data().categories.find((c) => c.id === el.dataset.id)); },
    finFill(el) {
      const d = data();
      if (!planOf(d, ui.year, el.dataset.cat).some((v) => v)) { toast('Zuerst in einem Monat einen Betrag eintragen'); return; }
      fillYear(d, ui.year, el.dataset.cat);
      commit();
    },
    finEditAbo(el) { openAbo(el.dataset.id ? data().abos.find((a) => a.id === el.dataset.id) : null); },
    finAboActive(el) {
      const a = data().abos.find((x) => x.id === el.dataset.id);
      if (!a) return;
      const on = toggleAbo(a, ui.year, ui.month);
      commit();
      toast(on ? `«${a.name}» zählt im ${MONTHS_LONG[ui.month]}` : `«${a.name}» nicht mehr im ${MONTHS_LONG[ui.month]}`);
    },
    finEditPot(el) { openPot(el.dataset.id ? data().categories.find((c) => c.id === el.dataset.id) : null); },
    finAssignSet(el) {
      setPlan(data(), ui.year, el.dataset.cat, ui.month, Number(el.dataset.v));
      commit();
    },
    finDelEntry(el) {
      const d = data();
      const e = d.entries.find((x) => x.id === el.dataset.id);
      if (!e) return;
      d.entries = d.entries.filter((x) => x !== e);
      commit();
      toast('Buchung gelöscht', { label: 'Rückgängig', run: () => { d.entries.push(e); commit(); } });
    },
  },

  input: {
    // Erfassen: Felder je nach Art und Aufteilung ein- und ausblenden
    finForm(el) {
      const form = el.closest('form');
      const split = form.elements.split.value;
      const bill = form.elements.kind.value === 'bill';
      form.querySelector('.fe-custom').hidden = split !== 'custom';
      form.querySelector('.fe-with').hidden = split === 'none';
      form.querySelector('.fe-paid').hidden = !bill;
      form.elements.date.setAttribute('aria-label', bill ? 'Fällig am' : 'Datum');
      form.elements.date.title = bill ? 'Fällig am' : 'Datum';
    },
    finFilter(el) {
      ui.f = { ...ui.f, [el.dataset.key]: el.value };
      refresh();
      // Nach dem Neuzeichnen den Cursor ans Ende des Suchfelds (sonst springt er an den Anfang)
      if (el.id === 'ff-q') { const q = document.getElementById('ff-q'); q?.setSelectionRange?.(q.value.length, q.value.length); }
    },
  },

  change: {
    finAssign(el) {
      const cents = parseAmount(el.value);
      if (cents === null) { toast('Bitte eine Zahl eingeben, z. B. 300'); return; }
      setPlan(data(), ui.year, el.dataset.cat, ui.month, cents);
      commit();
    },
    finCell(el) {
      const cents = parseAmount(el.value);
      if (cents === null) { toast('Bitte eine Zahl eingeben, z. B. 1450 oder 86.40'); el.value = ''; return; }
      setPlan(data(), ui.year, el.dataset.cat, Number(el.dataset.m), cents);
      commit();
    },
  },

  submit: {
    // Enter in einer Zelle: Wert übernehmen (das Feld verliert den Fokus → change)
    finTable() { document.activeElement?.blur(); },
    finEntry(form) {
      const total = parseAmount(form.elements.amount.value);
      if (!total) { toast('Betrag eingeben, z. B. 86.40'); form.elements.amount.focus(); return; }
      const split = form.elements.split.value;
      const custom = split === 'custom' ? parseAmount(form.elements.share.value) : 0;
      if (split === 'custom' && (custom === null || custom > total)) { toast('Mein Anteil: Betrag bis höchstens zum ganzen Betrag'); form.elements.share.focus(); return; }
      const bill = form.elements.kind.value === 'bill';
      const catId = form.elements.cat.value;
      const amount = shareOf(total, split, custom);
      const e = { id: fid(), date: form.elements.date.value || todayKey(), amount, catId, note: form.elements.note.value.trim() };
      if (split !== 'none') Object.assign(e, { total, split, splitWith: form.elements.with.value.trim() });
      if (bill) Object.assign(e, { kind: 'bill', paid: form.elements.paid.checked });
      data().entries.push(e);
      ui.lastCat = catId;
      commit();
      toast(`${bill ? 'Rechnung' : 'Ausgabe'} ${money(total)} erfasst${split !== 'none' ? ` · dein Anteil ${money(amount)}` : ''}`);
      requestAnimationFrame(() => document.getElementById('fe-amount')?.focus());
    },
  },
};
