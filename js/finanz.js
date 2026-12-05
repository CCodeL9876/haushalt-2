// Finanzplaner (Geld → Finanzen): Jahresplan, Buchungen («Ist»), Rücklagen – je für «Persönlich» und «Haushalt».
// Vorerst nur auf diesem Gerät (localStorage), nie in Supabase. Beträge in Rappen (ganze Zahlen).
//
// Daten je Bereich (scope 'personal' | 'household'):
//   categories [{ id, name, group, goal? }]     group: income | fixed | variable | reserve | saving
//              goal (Topf): { type: 'total', amount, due: 'JJJJ-MM', start, since: 'JJJJ-MM' } Gesamtziel bis Datum;
//                           start = schon da bei «since», gezählt werden Zuweisungen ab «since» (sonst doppelt)
//                           { type: 'monthly', amount }                       fixer Betrag pro Monat
//              Zuweisung an den Topf = Plan des Monats (Jahrestabelle); Buchungen der Kategorie = aus dem Topf ausgegeben
//   plans      { '2027': { <catId>: [12 Beträge] } }   Plan je Monat (Jan … Dez)
//   entries    [{ id, date: 'JJJJ-MM-TT', amount, catId, note, kind?, total?, split?, splitWith?, paid? }]
//              von Hand erfasst; Einnahmen-Kategorien = Eingang. amount = was im Budget zählt (bei geteilten
//              Rechnungen/Ausgaben nur der eigene Anteil), total = ganzer Betrag, split: 'half' | 'third' | 'custom'
//              (fehlt = nur ich), splitWith: mit wem (Text). kind 'bill' = Rechnung: date = fällig, paid = bezahlt
//   abos       [{ id, name, amount, rhythm: 'm' | 'y', active?: { 'JJJJ-MM': true } }]
//              monatliche zählen jeden Monat, jährliche nur in Monaten, in denen sie aktiviert sind (Monat → Abos);
//              im Plan und Jahresplan als eigene Zeile «Abos» unter Fixkosten
//   reserves   früher Rücklagen [{ name, target, due, start, catId }] – beim Laden zu Töpfen (goal) übernommen

export const GROUPS = [
  ['income', 'Einnahmen'],
  ['fixed', 'Fixkosten'],
  ['variable', 'Variabel'],
  ['reserve', 'Rücklagen'],
  ['saving', 'Sparen'],
];
export const groupName = (g) => GROUPS.find(([id]) => id === g)?.[1] || g;

const DEFAULTS = {
  personal: [
    ['income', 'Lohn'], ['income', '13. Monatslohn'], ['income', 'Nebenerwerb'],
    ['fixed', 'Miete'], ['fixed', 'Krankenkasse'], ['fixed', 'Handy & Abos'], ['fixed', 'Versicherungen'],
    ['variable', 'Lebensmittel'], ['variable', 'Freizeit & Ausgang'], ['variable', 'Kleider'], ['variable', 'Haushalt & Drogerie'], ['variable', 'Geschenke'],
    ['reserve', 'Steuern'], ['reserve', 'Ferien'], ['reserve', 'GA'],
    ['saving', 'Säule 3a'],
  ],
  household: [
    ['income', 'Beiträge'],
    ['fixed', 'Miete'], ['fixed', 'Nebenkosten'], ['fixed', 'Strom'], ['fixed', 'Internet & TV'], ['fixed', 'Serafe'],
    ['variable', 'Lebensmittel'], ['variable', 'Haushalt & Drogerie'], ['variable', 'Ausflüge'],
    ['reserve', 'Ferien'], ['reserve', 'Anschaffungen'],
    ['saving', 'Notgroschen'],
  ],
};

export const fid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const KEY = (scope) => `haushalt.finanzen.${scope}`;
const zeros = () => Array(12).fill(0);

export function emptyData(scope) {
  return {
    categories: (DEFAULTS[scope] || DEFAULTS.personal).map(([group, name]) => ({ id: fid(), name, group })),
    plans: {}, entries: [], reserves: [], abos: [],
  };
}

export function loadData(scope, storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage.getItem(KEY(scope)));
    if (raw && Array.isArray(raw.categories)) return migrateReserves({ plans: {}, entries: [], reserves: [], abos: [], ...raw });
  } catch { /* privates Fenster oder kaputt: neu anfangen */ }
  return emptyData(scope);
}

export const thisMonth = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// Frühere Rücklagen werden zu Töpfen: Ziel bis Datum an der zugehörigen Kategorie (erste Rücklage je Kategorie gewinnt)
export function migrateReserves(data) {
  for (const r of data.reserves || []) {
    const cat = data.categories.find((c) => c.id === r.catId);
    if (cat && !cat.goal && r.target) cat.goal = { type: 'total', amount: r.target, due: r.due || '', start: r.start || 0, since: thisMonth() };
  }
  data.reserves = [];
  return data;
}

export function saveData(scope, data, storage = globalThis.localStorage) {
  try { storage.setItem(KEY(scope), JSON.stringify(data)); return true; } catch { return false; }
}

// «1'450», «1450.50», «12,5», «CHF 80» → Rappen; leer → 0; Unsinn → null
export function parseAmount(text) {
  const t = String(text ?? '').replace(/CHF|Fr\.?|['’\s]/gi, '');
  if (!t) return 0;
  let clean = t;
  if (clean.includes('.') && clean.includes(',')) clean = clean.lastIndexOf(',') > clean.lastIndexOf('.') ? clean.replace(/\./g, '').replace(',', '.') : clean.replace(/,/g, '');
  else clean = clean.replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(Number.parseFloat(clean) * 100);
}

// Ganze Franken mit Hochkomma: 145000 → «1'450»
export const francs = (cents) => {
  const n = Math.round(cents / 100);
  return `${n < 0 ? '−' : ''}${String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '’')}`;
};

// Eigener Anteil eines Betrags: Hälfte, Drittel oder selbst angegeben; ohne Aufteilung der ganze Betrag
export function shareOf(total, split, custom = 0) {
  if (split === 'half') return Math.round(total / 2);
  if (split === 'third') return Math.round(total / 3);
  if (split === 'custom') return Math.min(total, Math.max(0, custom || 0));
  return total;
}
export const othersShare = (e) => (e.total && e.total > e.amount ? e.total - e.amount : 0);
export const isOpenBill = (e) => e.kind === 'bill' && !e.paid;

export const planOf = (data, year, catId) => data.plans[year]?.[catId] || zeros();
export const isIncome = (data, catId) => data.categories.find((c) => c.id === catId)?.group === 'income';

export function setPlan(data, year, catId, month, cents) {
  data.plans[year] ||= {};
  const row = [...planOf(data, year, catId)];
  row[month] = cents;
  data.plans[year][catId] = row;
}

// Wert eines Monats auf alle 12 übertragen (Standard: der erste Monat mit Betrag)
export function fillYear(data, year, catId, fromMonth = null) {
  const row = planOf(data, year, catId);
  const m = fromMonth ?? row.findIndex((v) => v);
  if (m < 0) return;
  data.plans[year] ||= {};
  data.plans[year][catId] = Array(12).fill(row[m]);
}

// Erfasstes («Ist») je Kategorie und Monat eines Jahres: { catId: [12] }
export function istOf(data, year) {
  const out = {};
  for (const e of data.entries) {
    if (!e.date?.startsWith(`${year}-`)) continue;
    (out[e.catId] ||= zeros())[Number(e.date.slice(5, 7)) - 1] += e.amount;
  }
  return out;
}

// Abos: was in einem Monat anfällt (monatliche immer, jährliche nur aktiviert), und je Monat eines Jahres
export const ABO_CAT = { id: '__abos', name: 'Abos', group: 'fixed' };
const aboKey = (year, month) => `${year}-${String(month + 1).padStart(2, '0')}`;
export const aboActive = (a, year, month) => a.rhythm !== 'y' || Boolean(a.active?.[aboKey(year, month)]);
export const aboMonth = (data, year, month) => (data.abos || []).reduce((s, a) => s + (aboActive(a, year, month) ? a.amount : 0), 0);
export const aboYear = (data, year) => zeros().map((_, m) => aboMonth(data, year, m));
export function toggleAbo(a, year, month) {
  const k = aboKey(year, month);
  a.active ||= {};
  if (a.active[k]) delete a.active[k];
  else a.active[k] = true;
  return Boolean(a.active[k]);
}

// Summen je Monat: Einnahmen, Ausgaben (alles andere), Überschuss, je Gruppe – aus dem Plan oder dem Erfassten
export function yearSums(data, year, source = 'plan') {
  const inc = zeros(); const out = zeros(); const byGroup = Object.fromEntries(GROUPS.map(([g]) => [g, zeros()]));
  const ist = source === 'ist' ? istOf(data, year) : null;
  for (const c of data.categories) {
    (ist ? ist[c.id] || zeros() : planOf(data, year, c.id)).forEach((v, m) => {
      (c.group === 'income' ? inc : out)[m] += v;
      if (byGroup[c.group]) byGroup[c.group][m] += v;
    });
  }
  // Abos zählen im Plan (erfasst wird, was wirklich abgebucht wurde)
  if (!ist) aboYear(data, year).forEach((v, m) => { out[m] += v; byGroup.fixed[m] += v; });
  const diff = inc.map((v, m) => v - out[m]);
  const total = (a) => a.reduce((s, v) => s + v, 0);
  return { inc, out, diff, byGroup, incTotal: total(inc), outTotal: total(out), diffTotal: total(diff) };
}

const ym = (year, month) => `${year}-${String(month + 1).padStart(2, '0')}`;

// Ein Monat: Plan und Ist je Kategorie, Einnahmen, Ausgaben, was bleibt.
// «Bleibt» = Einnahmen (erfasst, sonst geplant) − je Ausgaben-Kategorie das Grössere aus Plan und Ist
// (Geplantes, aber noch nicht Ausgegebenes gilt als verplant).
export function monthSummary(data, year, month) {
  const key = ym(year, month);
  const ist = {};
  for (const e of data.entries) if (e.date?.startsWith(key)) ist[e.catId] = (ist[e.catId] || 0) + e.amount;
  const rows = data.categories.map((c) => ({ cat: c, plan: planOf(data, year, c.id)[month], ist: ist[c.id] || 0 }));
  const aboPlan = aboMonth(data, year, month); // Abos separat, nicht in Plan/Ausgaben gemischt
  const income = rows.filter((r) => r.cat.group === 'income');
  const spend = rows.filter((r) => r.cat.group !== 'income');
  const sum = (a, k) => a.reduce((s, r) => s + r[k], 0);
  const incomePlan = sum(income, 'plan');
  const incomeIst = sum(income, 'ist');
  const outPlan = sum(spend, 'plan');
  const outIst = sum(spend, 'ist');
  const committed = spend.reduce((s, r) => s + Math.max(r.plan, r.ist), 0);
  const uncategorized = data.entries.filter((e) => e.date?.startsWith(key) && !data.categories.some((c) => c.id === e.catId)).reduce((s, e) => s + e.amount, 0);
  return {
    rows, income, spend, incomePlan, incomeIst, outPlan, aboPlan, outIst: outIst + uncategorized,
    left: (incomeIst || incomePlan) - committed - aboPlan - uncategorized,
  };
}

export const monthEntries = (data, year, month) => data.entries
  .filter((e) => e.date?.startsWith(ym(year, month)))
  .sort((a, b) => b.date.localeCompare(a.date) || (b.id > a.id ? 1 : -1));

// Topf einer Kategorie für einen Monat (year, month = der gerade angeschaute Monat)
//  monatlich: zugewiesen = Plan dieses Monats, Ziel = fixer Betrag, fehlt = Ziel − zugewiesen, Stand = zugewiesen − ausgegeben
//  gesamt:    zugewiesen = Startbetrag + alle Zuweisungen bis und mit diesem Monat, geplant = … bis zur Fälligkeit,
//             required = nötig pro Monat ab diesem Monat, need = davon noch nicht zugewiesen, Stand = zugewiesen − ausgegeben
export function potStatus(data, cat, year, month) {
  const g = cat.goal;
  if (!g) return null;
  const cur = year * 12 + month;
  if (g.type === 'monthly') {
    const assigned = planOf(data, year, cat.id)[month];
    const spent = data.entries.filter((e) => e.catId === cat.id && e.date?.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`)).reduce((s, e) => s + e.amount, 0);
    return { type: 'monthly', target: g.amount, assigned, thisMonth: assigned, required: g.amount, need: Math.max(0, g.amount - assigned), spent, balance: assigned - spent, pct: g.amount ? Math.min(100, Math.round((assigned / g.amount) * 100)) : 0 };
  }
  const [dy, dm] = String(g.due || '').split('-').map(Number);
  const due = dy && dm ? dy * 12 + dm - 1 : null;
  const [sy, sm] = String(g.since || '').split('-').map(Number);
  const since = sy && sm ? sy * 12 + sm - 1 : -Infinity;
  let before = 0; let upToNow = 0; let toDue = 0;
  for (const [y, rows] of Object.entries(data.plans)) {
    (rows[cat.id] || []).forEach((v, m) => {
      const k = Number(y) * 12 + m;
      if (k < since) return;
      if (k < cur) before += v;
      if (k <= cur) upToNow += v;
      if (due === null || k <= due) toDue += v;
    });
  }
  const start = g.start || 0;
  const endOfMonth = `${year}-${String(month + 1).padStart(2, '0')}-31`;
  const spent = data.entries.filter((e) => e.catId === cat.id && e.date <= endOfMonth).reduce((s, e) => s + e.amount, 0);
  const monthsLeft = due === null ? 1 : Math.max(1, due - cur + 1);
  const missingNow = Math.max(0, g.amount - start - before);
  const thisMonth = planOf(data, year, cat.id)[month];
  // required: was der Topf diesen Monat insgesamt braucht, need: was davon noch nicht zugewiesen ist
  const required = due !== null && cur > due ? 0 : Math.ceil(missingNow / monthsLeft / 100) * 100;
  return {
    type: 'total', target: g.amount, due: g.due || '', assigned: start + upToNow, planned: start + toDue,
    thisMonth, monthsLeft, spent, balance: start + upToNow - spent, required, need: Math.max(0, required - thisMonth),
    pct: g.amount ? Math.min(100, Math.round(((start + upToNow) / g.amount) * 100)) : 0,
  };
}
