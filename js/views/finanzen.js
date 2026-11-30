// Geld → Finanzen: Finanzplaner mit Jahresplan (Tabelle, Kategorien × Monate), Monat (Ausgaben erfassen, Plan gegen
// Ist, Buchungen) und Rücklagen. Umschaltbar «Persönlich» | «Haushalt»; beides nur auf diesem Gerät (js/finanz.js).
// Am Desktop mit Seitennavigation links und breiter Tabelle, am iPhone untereinander.

import { refresh } from '../store.js';
import { closeSheet, esc, icon, money, openSheet, toast } from '../ui.js';
import { todayKey } from '../dates.js';
import {
  GROUPS, fid, fillYear, francs, groupName, loadData, monthEntries, monthSummary, parseAmount, planOf, reserveStatus,
  saveData, setPlan, yearSums,
} from '../finanz.js';

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONTHS_LONG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const PAGES = [['jahr', 'Jahr', 'calendar'], ['monat', 'Monat', 'chart'], ['ruecklagen', 'Rücklagen', 'star']];
const SCOPES = [['personal', 'Persönlich', 'lock'], ['household', 'Haushalt', 'users']];

const UI_KEY = 'haushalt.finanzen.ui';
const now = new Date();
let ui = { page: 'monat', scope: 'personal', year: now.getFullYear(), month: now.getMonth() };
try { ui = { ...ui, ...JSON.parse(localStorage.getItem(UI_KEY)), year: now.getFullYear(), month: now.getMonth() }; } catch { /* Standard */ }
const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({ page: ui.page, scope: ui.scope })); } catch { /* privates Fenster */ } };

const cache = {};
const data = () => (cache[ui.scope] ||= loadData(ui.scope));
function commit() {
  if (!saveData(ui.scope, data())) toast('Nicht gespeichert – Speicher dieses Browsers voll oder gesperrt');
  refresh();
}
const catName = (id) => data().categories.find((c) => c.id === id)?.name || 'Ohne Kategorie';
const isCurrentYear = () => ui.year === now.getFullYear();

// ---------- Kopf: Titel, Persönlich/Haushalt, Erfassen ----------
const scopeSeg = () => `<div class="seg fin-scope" role="group" aria-label="Bereich">${SCOPES.map(([id, label, ic]) => `
  <button type="button" class="seg-btn" data-action="finScope" data-id="${id}" aria-pressed="${id === ui.scope}">${icon(ic, 'icon-xs')} ${label}</button>`).join('')}</div>`;

function head(title, stepper) {
  return `<div class="fin-head">
    <h2 class="fin-title">${esc(title)}</h2>
    ${scopeSeg()}
    <span class="fin-step">${stepper}</span>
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
  const th = MONTHS.map((m, i) => `<th scope="col" class="${i === cur ? 'now' : ''}">${m}</th>`).join('');
  let body = '';
  for (const [g, label] of GROUPS) {
    const cats = d.categories.filter((c) => c.group === g);
    body += `<tr class="fin-g g-${g}"><th scope="rowgroup" colspan="14"><span>${label}</span>
      <button type="button" class="link-btn" data-action="finAddCat" data-group="${g}">${icon('plus', 'icon-xs')} Kategorie</button></th></tr>`;
    for (const c of cats) {
      const row = planOf(d, ui.year, c.id);
      body += `<tr class="fin-r"><th scope="row"><button type="button" class="fin-cat" data-action="finEditCat" data-id="${c.id}">${esc(c.name)}</button></th>
        ${row.map((v, m) => `<td class="${m === cur ? 'now' : ''}"><input class="fin-cell" id="fc-${c.id}-${m}" inputmode="decimal" autocomplete="off" data-change="finCell" data-cat="${c.id}" data-m="${m}" value="${v ? francs(v) : ''}" placeholder="–" aria-label="${esc(c.name)} ${MONTHS_LONG[m]}"></td>`).join('')}
        <td class="fin-sum">${francs(row.reduce((a, b) => a + b, 0))}
          <button type="button" class="fin-fill" data-action="finFill" data-cat="${c.id}" title="Ersten Betrag auf alle Monate übertragen" aria-label="${esc(c.name)}: auf alle Monate übertragen">${icon('right', 'icon-xs')}</button></td></tr>`;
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
  const s = yearSums(d, ui.year);
  const saving = s.byGroup.saving.reduce((a, b) => a + b, 0);
  const quote = s.incTotal ? Math.round(((saving + Math.max(0, s.diffTotal)) / s.incTotal) * 100) : 0;
  return `${head(`Jahresplan ${ui.year}`, `<button type="button" class="icon-btn" data-action="finYear" data-d="-1" aria-label="Vorjahr">${icon('left')}</button><b>${ui.year}</b><button type="button" class="icon-btn" data-action="finYear" data-d="1" aria-label="Nächstes Jahr">${icon('right')}</button>`)}
    <div class="fin-kpis">
      ${kpi(`Einnahmen ${ui.year}`, francs(s.incTotal))}
      ${kpi('Ausgaben, Rücklagen & Sparen', francs(s.outTotal))}
      ${kpi('Überschuss', francs(s.diffTotal), s.incTotal ? `≈ ${francs(s.diffTotal / 12)} pro Monat` : '', `dark${s.diffTotal < 0 ? ' is-neg' : ''}`)}
      ${kpi('Sparquote', `${quote}%`, 'Sparen und Überschuss', 'lilac')}
    </div>
    ${s.incTotal || s.outTotal ? `<div class="card fin-card"><div class="fin-card-h"><h3>Einnahmen und Ausgaben je Monat</h3><span class="fin-legend"><span><i class="in"></i>Einnahmen</span><span><i></i>Ausgaben &amp; Sparen</span></span></div>${chartHtml(s)}</div>` : ''}
    <div class="card fin-card"><div class="fin-card-h"><h3>Plan je Monat</h3><small class="muted">Beträge in Franken · Enter oder Tab übernimmt · ${icon('right', 'icon-xs')} überträgt den ersten Betrag auf alle Monate</small></div>${yearTable(d, s)}</div>`;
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
  return `<form class="card fin-card fin-entry" data-form="finEntry" novalidate>
    <div class="fin-card-h"><h3>Ausgabe erfassen</h3><small class="muted">Einnahmen: Kategorie unter «Einnahmen» wählen</small></div>
    <div class="fin-entry-row">
      <input class="input" id="fe-amount" name="amount" inputmode="decimal" placeholder="Betrag, z. B. 86.40" autocomplete="off" required>
      <select class="select" id="fe-cat" name="cat">${categoryOptions(ui.lastCat)}</select>
      <input class="input" id="fe-date" name="date" type="date" value="${date}">
      <input class="input" id="fe-note" name="note" placeholder="Notiz (optional)" maxlength="80" autocomplete="off">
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

function entriesHtml(list) {
  if (!list.length) return '<p class="muted small" style="margin:4px 0 0">Noch keine Buchungen in diesem Monat.</p>';
  return `<ul class="fin-tx">${list.map((e) => `<li>
    <small>${Number(e.date.slice(8))}. ${MONTHS[Number(e.date.slice(5, 7)) - 1]}</small>
    <span class="fin-tx-n">${esc(e.note || catName(e.catId))}</span>
    <span class="fin-pill">${esc(catName(e.catId))}</span>
    <b>${money(e.amount)}</b>
    <button type="button" class="icon-btn" data-action="finDelEntry" data-id="${e.id}" aria-label="Buchung löschen">${icon('trash', 'icon-sm')}</button>
  </li>`).join('')}</ul>`;
}

function reservesMini(d) {
  if (!d.reserves.length) return `<div class="card fin-card"><div class="fin-card-h"><h3>Rücklagen</h3></div><p class="muted small" style="margin:0">Für jährliche Kosten wie Steuern oder Ferien monatlich ansparen.</p><button type="button" class="btn btn-sm" style="margin-top:10px" data-action="finPage" data-id="ruecklagen">Rücklage anlegen</button></div>`;
  return `<div class="card fin-card"><div class="fin-card-h"><h3>Rücklagen</h3><button type="button" class="link-btn" data-action="finPage" data-id="ruecklagen">Alle</button></div>
    ${d.reserves.map((r) => { const st = reserveStatus(d, r); return `<div class="fin-goal">${ring(st.pct)}<span><b>${esc(r.name)}</b><small>${francs(st.saved)} von ${francs(r.target)}${r.due ? ` · bis ${esc(dueLabel(r.due))}` : ''}</small></span><span class="fin-pill">${francs(st.perMonth)}/Mt</span></div>`; }).join('')}</div>`;
}

const dueLabel = (due) => { const [y, m] = due.split('-').map(Number); return `${MONTHS_LONG[m - 1]} ${y}`; };
const ring = (pct) => `<svg class="fin-ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="17" class="t"/><circle cx="22" cy="22" r="17" class="v" stroke-dasharray="${(pct / 100) * 106.8} 200" transform="rotate(-90 22 22)"/><text x="22" y="26" text-anchor="middle">${pct}%</text></svg>`;

function monthPage() {
  const d = data();
  const s = monthSummary(d, ui.year, ui.month);
  const incomeLabel = s.incomeIst ? 'Einnahmen (erfasst)' : 'Einnahmen (geplant)';
  return `${head(`${MONTHS_LONG[ui.month]} ${ui.year}`, `<button type="button" class="icon-btn" data-action="finMonth" data-d="-1" aria-label="Vormonat">${icon('left')}</button><b>Monat</b><button type="button" class="icon-btn" data-action="finMonth" data-d="1" aria-label="Nächster Monat">${icon('right')}</button>`)}
    <div class="fin-kpis">
      ${kpi(incomeLabel, francs(s.incomeIst || s.incomePlan), s.incomeIst && s.incomePlan ? `geplant ${francs(s.incomePlan)}` : '')}
      ${kpi('Geplant (inkl. Rücklagen)', francs(s.outPlan))}
      ${kpi('Ausgegeben', francs(s.outIst), s.spend.some((r) => r.ist > r.plan) ? `<span class="neg">${esc(s.spend.filter((r) => r.ist > r.plan).map((r) => r.cat.name).slice(0, 2).join(', '))} über Plan</span>` : '', 'lilac')}
      ${kpi('Bleibt diesen Monat', francs(s.left), 'nach allem Geplanten', `dark${s.left < 0 ? ' is-neg' : ''}`)}
    </div>
    ${entryForm()}
    <div class="fin-cols">
      <div class="card fin-card"><div class="fin-card-h"><h3>Plan und Ist je Kategorie</h3><small class="muted">Balken = ausgegeben</small></div>${budgetRows(s)}
        <div class="fin-card-h" style="margin-top:18px"><h3>Buchungen</h3></div>${entriesHtml(monthEntries(d, ui.year, ui.month))}</div>
      <div class="fin-side">${reservesMini(d)}</div>
    </div>`;
}

// ---------- Rücklagen ----------
function reservesPage() {
  const d = data();
  const list = d.reserves.map((r) => {
    const st = reserveStatus(d, r);
    return `<div class="card fin-card fin-reserve">${ring(st.pct)}
      <div><h3>${esc(r.name)}</h3><p class="muted small">${francs(st.saved)} von ${francs(r.target)} angespart${r.due ? ` · fällig ${esc(dueLabel(r.due))}` : ''} · Kategorie «${esc(catName(r.catId))}»</p></div>
      <div class="fin-reserve-m"><b>${francs(st.perMonth)}</b><small>pro Monat nötig${st.monthsLeft > 1 ? ` · noch ${st.monthsLeft} Monate` : ''}</small></div>
      <button type="button" class="btn btn-sm" data-action="finEditReserve" data-id="${r.id}">Bearbeiten</button></div>`;
  }).join('');
  return `${head('Rücklagen', '')}
    <p class="muted small fin-hint">Jährliche Kosten (Steuern, Ferien, GA) monatlich ansparen. Einzahlungen im Monat als Ausgabe in der passenden Kategorie unter «Rücklagen» erfassen – sie zählen hier dazu.</p>
    ${list || '<div class="empty"><strong>Noch keine Rücklagen</strong>Zum Beispiel «Steuern 2027» mit Zielbetrag und Fälligkeit.</div>'}
    <button type="button" class="btn btn-primary" data-action="finEditReserve">${icon('plus', 'icon-sm')} Rücklage anlegen</button>`;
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

function openReserve(r) {
  const d = data();
  const cats = d.categories.filter((c) => c.group === 'reserve');
  if (!cats.length) { toast('Zuerst im Jahresplan eine Kategorie unter «Rücklagen» anlegen'); return; }
  openSheet({
    title: r ? 'Rücklage bearbeiten' : 'Neue Rücklage',
    body: `
      <label class="field"><span>Name</span><input class="input" name="name" value="${esc(r?.name || '')}" placeholder="z. B. Steuern 2027" maxlength="40" required autocomplete="off"></label>
      <div class="row">
        <label class="field"><span>Zielbetrag</span><input class="input" name="target" inputmode="decimal" value="${r ? francs(r.target) : ''}" placeholder="6'000" required autocomplete="off"></label>
        <label class="field"><span>Fällig</span><input class="input" name="due" type="month" value="${esc(r?.due || '')}"></label>
      </div>
      <div class="row">
        <label class="field"><span>Schon angespart</span><input class="input" name="start" inputmode="decimal" value="${r?.start ? francs(r.start) : ''}" placeholder="0" autocomplete="off"></label>
        <label class="field"><span>Kategorie (Einzahlungen)</span><select class="select" name="cat">${cats.map((c) => `<option value="${c.id}"${c.id === r?.catId ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      </div>`,
    submitLabel: 'Speichern',
    footer: r ? '<button type="button" class="btn btn-danger btn-block" data-sheet-action="del">Rücklage löschen</button>' : '',
    onSubmit(f) {
      const name = String(f.get('name') || '').trim();
      const target = parseAmount(f.get('target'));
      const start = parseAmount(f.get('start')) ?? 0;
      if (!name || !target) { toast('Name und Zielbetrag angeben'); return false; }
      const next = { name, target, start, due: String(f.get('due') || ''), catId: String(f.get('cat')) };
      if (r) Object.assign(r, next);
      else d.reserves.push({ id: fid(), ...next });
      commit();
    },
    actions: {
      del() {
        d.reserves = d.reserves.filter((x) => x.id !== r.id);
        closeSheet();
        commit();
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
    const content = page === 'jahr' ? yearPage() : page === 'ruecklagen' ? reservesPage() : monthPage();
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
    finScope(el) { ui.scope = el.dataset.id; saveUi(); refresh(); },
    finYear(el) { ui.year += Number(el.dataset.d); refresh(); },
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
    finEditReserve(el) { openReserve(el.dataset.id ? data().reserves.find((r) => r.id === el.dataset.id) : null); },
    finDelEntry(el) {
      const d = data();
      const e = d.entries.find((x) => x.id === el.dataset.id);
      if (!e) return;
      d.entries = d.entries.filter((x) => x !== e);
      commit();
      toast('Buchung gelöscht', { label: 'Rückgängig', run: () => { d.entries.push(e); commit(); } });
    },
  },

  change: {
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
      const amount = parseAmount(form.elements.amount.value);
      if (!amount) { toast('Betrag eingeben, z. B. 86.40'); form.elements.amount.focus(); return; }
      const catId = form.elements.cat.value;
      const date = form.elements.date.value || todayKey();
      data().entries.push({ id: fid(), date, amount, catId, note: form.elements.note.value.trim() });
      ui.lastCat = catId;
      commit();
      toast(`${money(amount)} · ${catName(catId)} erfasst`);
      requestAnimationFrame(() => document.getElementById('fe-amount')?.focus());
    },
  },
};
