// Finanzplaner (Geld → Finanzen): Jahresplan, Buchungen («Ist»), Rücklagen – je für «Persönlich» und «Haushalt».
// Vorerst nur auf diesem Gerät (localStorage), nie in Supabase. Beträge in Rappen (ganze Zahlen).
//
// Daten je Bereich (scope 'personal' | 'household'):
//   categories [{ id, name, group }]            group: income | fixed | variable | reserve | saving
//   plans      { '2027': { <catId>: [12 Beträge] } }   Plan je Monat (Jan … Dez)
//   entries    [{ id, date: 'JJJJ-MM-TT', amount, catId, note, kind?, total?, split?, splitWith?, paid? }]
//              von Hand erfasst; Einnahmen-Kategorien = Eingang. amount = was im Budget zählt (bei geteilten
//              Rechnungen/Ausgaben nur der eigene Anteil), total = ganzer Betrag, split: 'half' | 'third' | 'custom'
//              (fehlt = nur ich), splitWith: mit wem (Text). kind 'bill' = Rechnung: date = fällig, paid = bezahlt
//   reserves   [{ id, name, target, due: 'JJJJ-MM', start, catId }]   Rücklage: Ziel, fällig, Startbetrag;
//              Einzahlungen = Buchungen in der Kategorie catId (Gruppe «Rücklagen»)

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
    plans: {}, entries: [], reserves: [],
  };
}

export function loadData(scope, storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage.getItem(KEY(scope)));
    if (raw && Array.isArray(raw.categories)) return { plans: {}, entries: [], reserves: [], ...raw };
  } catch { /* privates Fenster oder kaputt: neu anfangen */ }
  return emptyData(scope);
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
    rows, income, spend, incomePlan, incomeIst, outPlan, outIst: outIst + uncategorized,
    left: (incomeIst || incomePlan) - committed - uncategorized,
  };
}

export const monthEntries = (data, year, month) => data.entries
  .filter((e) => e.date?.startsWith(ym(year, month)))
  .sort((a, b) => b.date.localeCompare(a.date) || (b.id > a.id ? 1 : -1));

// Rücklage: angespart (Start + alle Buchungen der Kategorie), Monate bis fällig (inkl. laufender), nötig pro Monat
export function reserveStatus(data, r, today = new Date()) {
  const saved = (r.start || 0) + data.entries.filter((e) => e.catId === r.catId).reduce((s, e) => s + e.amount, 0);
  const [y, m] = String(r.due || '').split('-').map(Number);
  const monthsLeft = y && m ? Math.max(1, (y - today.getFullYear()) * 12 + (m - 1 - today.getMonth()) + 1) : 1;
  const missing = Math.max(0, (r.target || 0) - saved);
  return {
    saved, monthsLeft, missing,
    perMonth: Math.ceil(missing / monthsLeft / 100) * 100,
    pct: r.target ? Math.min(100, Math.round((saved / r.target) * 100)) : 0,
  };
}
