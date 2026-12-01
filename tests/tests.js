// Tests für die heikle Logik: Abrechnung, Geldbeträge, Rechnungen im Monat, Abgleich mit der Datenbank.
// Öffnen: tests.html im Browser (lokal über `python3 serve.py` oder auf GitHub Pages). Läuft mit einem
// nachgebauten Haushalt (keine Verbindung zu Supabase), echte Daten bleiben unberührt.

import { balances } from '../js/settle.js';
import { parseMoney } from '../js/ui.js';
import { pull, session, startShared, state, update } from '../js/store.js';
import { emptyData, fillYear, isOpenBill, loadData, monthSummary, othersShare, parseAmount, potStatus, saveData, setPlan, shareOf, yearSums } from '../js/finanz.js';
import { loadMystrom, mystrom, mystromAvailable, mystromDevice, setMystrom } from '../js/mystrom.js';
import { fridgeMatch, pickMenus } from '../js/menuroll.js';
import { donutSvg } from '../js/donut.js';
import { describe, nowSummary, periodsFor, rainHint } from '../js/weather.js';
import { listIconKey } from '../js/listicons.js';
import { looksLikeMerk, merkEmoji, merkImg, toMerk, toTodo } from '../js/merk.js';
import { addMonths, billInMonth, curMonth, monthSums, setPaidBy, untilSums, updatePlan, useShared } from '../js/planung.js';

const results = [];
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  results.push({ name, ok, detail: ok ? '' : `erwartet ${JSON.stringify(want)}, erhalten ${JSON.stringify(got)}` });
};

function testBalances() {
  const a = { id: 'a' };
  const b = { id: 'b' };
  // 10.01 geteilt: Anna zahlt, der übrige Rappen geht an die erste Person der Aufteilung
  let bal = balances([a, b], [{ kind: 'expense', amount: 1001, payerId: 'a', splitIds: ['a', 'b'] }]);
  eq('Abrechnung: 10.01 geteilt – Ben schuldet 5.00', [bal.get('a'), bal.get('b')], [500, -500]);
  // Ben zahlt die 5.00 zurück → quitt
  bal = balances([a, b], [
    { kind: 'expense', amount: 1001, payerId: 'a', splitIds: ['a', 'b'] },
    { kind: 'transfer', amount: 500, payerId: 'b', splitIds: ['a'] },
  ]);
  eq('Abrechnung: nach der Rückzahlung quitt', [bal.get('a'), bal.get('b')], [0, 0]);
  // Ganz für die andere Person gekauft
  bal = balances([a, b], [{ kind: 'expense', amount: 2000, payerId: 'a', splitIds: ['b'] }]);
  eq('Abrechnung: ganz für Ben – Ben schuldet 20.00', bal.get('b'), -2000);
  // Ausgabe einer entfernten Person zählt nicht
  bal = balances([a, b], [{ kind: 'expense', amount: 999, payerId: 'x', splitIds: ['a', 'b'] }]);
  eq('Abrechnung: unbekannte Person wird ignoriert', [bal.get('a'), bal.get('b')], [0, 0]);
}

function testMoney() {
  const cases = [['12.50', 1250], ['12,5', 1250], ["1'850.50", 185050], ['1.850,50', 185050], ['1,850.50', 185050],
    ['CHF 12', 1200], ['0.29', 29], ['0', null], ['abc', null], ['-5', null]];
  for (const [text, want] of cases) eq(`Betrag «${text}»`, parseMoney(text), want);
}

function testBills() {
  useShared(true);
  const now = curMonth();
  const next = addMonths(now, 1);
  const due = (m) => `${m}-15`;
  state.flow = [];
  const bill = (extra) => ({ type: 'bill', id: 'x', name: 'Test', amount: 30000, payments: [], ...extra });
  eq('Rechnung ohne Datum: ganz in diesem Monat', billInMonth(bill({}), now), 30000);
  eq('Rechnung fällig nächsten Monat: diesen Monat nichts', billInMonth(bill({ due: due(next) }), now), 0);
  eq('Rechnung fällig nächsten Monat: dort ganz', billInMonth(bill({ due: due(next) }), next), 30000);
  eq('Ratenplan 100/Monat: diesen Monat eine Rate', billInMonth(bill({ rate: 10000 }), now), 10000);
  eq('Ratenplan: nächsten Monat wieder eine Rate', billInMonth(bill({ rate: 10000 }), next), 10000);
  eq('Ratenplan: nach drei Raten nichts mehr', billInMonth(bill({ rate: 10000 }), addMonths(now, 3)), 0);
  eq('Monate zugewiesen: zählt fest im Monat', billInMonth(bill({ months: { [next]: 12000 } }), next), 12000);
  eq('Teilzahlung: Rest zählt diesen Monat', billInMonth(bill({ payments: [{ id: 'p', date: `${now}-01`, amount: 10000 }] }), now), 30000);
  useShared(false);
}

// Nachgebaute Datenbank: Zeilen wie bei Supabase, upsert kann für eine Sammlung scheitern (fehlendes SQL)
function fakeRemote(rows, failCollection = '') {
  const db = new Map(rows.map((r) => [`${r.collection}/${r.id}`, r]));
  return {
    key: `test-${Date.now()}`,
    db,
    login: async () => 'Test',
    loadAll: async () => [...db.values()].map((r) => JSON.parse(JSON.stringify(r))),
    upsert: async (list) => {
      if (list.some((r) => r.collection === failCollection)) throw new Error(`Sammlung ${failCollection} fehlt`);
      for (const r of list) db.set(`${r.collection}/${r.id}`, JSON.parse(JSON.stringify(r)));
    },
    remove: async (ids) => { for (const [c, list] of Object.entries(ids)) for (const id of list) db.delete(`${c}/${id}`); },
  };
}

async function testSync() {
  const base = [
    { collection: 'members', id: 'a', data: { id: 'a', name: 'Anna' } },
    { collection: 'settings', id: 'main', data: { currency: 'CHF' } },
  ];
  // „Abfuhr draussen“ in eigener Zeile
  let r = fakeRemote(base);
  await startShared(r, 'Test');
  update((s) => { s.settings.wasteOut = '2026-11-13'; });
  await pull();
  eq('Abgleich: «Draussen» in eigener Zeile', r.db.get('settings/wasteOut')?.data, { value: '2026-11-13' });
  eq('Abgleich: «Draussen» nicht mehr in der Hauptzeile', r.db.get('settings/main')?.data?.wasteOut, undefined);
  localStorage.removeItem(`haushalt.cache.${r.key}`);

  // Geräte (Zuhause) in eigener Zeile – kommen auch bei einem anderen Gerät an
  r = fakeRemote(base);
  await startShared(r, 'Test');
  const dev = [{ id: 'lampe', name: 'Stehlampe', room: 'Wohnzimmer', kind: 'lamp' }];
  update((s) => { s.settings.devices = dev; });
  await pull();
  eq('Geräte: in eigener Zeile', r.db.get('settings/devices')?.data, { value: dev });
  eq('Geräte: nicht in der Hauptzeile', r.db.get('settings/main')?.data?.devices, undefined);
  r.db.set('settings/devices', { collection: 'settings', id: 'devices', data: { value: [...dev, { id: 'x', name: 'Leselampe', room: '', kind: 'plug' }] } });
  await pull();
  eq('Geräte: Änderung eines anderen Geräts kommt an', state.settings.devices.map((d) => d.name), ['Stehlampe', 'Leselampe']);
  localStorage.removeItem(`haushalt.cache.${r.key}`);

  // Hochladen scheitert (Moneyflow ohne SQL) – Änderungen der anderen kommen trotzdem an, die eigene bleibt
  r = fakeRemote(base, 'flow');
  await startShared(r, 'Test');
  update((s) => { s.flow.push({ id: 'f1', type: 'cost', name: 'Miete', amount: 1 }); });
  await new Promise((ok) => setTimeout(ok, 20));
  r.db.set('shopping/s1', { collection: 'shopping', id: 's1', data: { id: 's1', name: 'Milch', done: false } }); // vom anderen Gerät
  await pull();
  eq('Abgleich trotz Fehler: neuer Einkauf der anderen Person kommt an', state.shopping.map((x) => x.name), ['Milch']);
  eq('Abgleich trotz Fehler: eigene, nicht gespeicherte Änderung bleibt', state.flow.map((x) => x.name), ['Miete']);
  localStorage.removeItem(`haushalt.cache.${r.key}`);

  // Wochenplan: alte Tageszeile wird eingelesen und beim ersten Abgleich durch Zeilen je Mahlzeit ersetzt;
  // Mittag und Abend am selben Tag überschreiben sich nicht mehr
  r = fakeRemote([...base, { collection: 'plan', id: '2026-11-13', data: { mittag: { title: 'Pasta' }, abend: { title: 'Suppe' } } }]);
  await startShared(r, 'Test');
  eq('Wochenplan: alte Tageszeile wird gelesen', state.plan['2026-11-13'], { mittag: { title: 'Pasta' }, abend: { title: 'Suppe' } });
  update((s) => { s.plan['2026-11-13'].abend = { title: 'Pizza' }; });
  await new Promise((ok) => setTimeout(ok, 20));
  eq('Wochenplan: Tageszeile ersetzt', [r.db.has('plan/2026-11-13'), r.db.get('plan/2026-11-13:abend')?.data, r.db.get('plan/2026-11-13:mittag')?.data], [false, { title: 'Pizza' }, { title: 'Pasta' }]);
  r.db.set('plan/2026-11-13:mittag', { collection: 'plan', id: '2026-11-13:mittag', data: { title: 'Reis' } }); // anderes Gerät ändert den Mittag
  await pull();
  eq('Wochenplan: fremder Mittag kommt an, eigener Abend bleibt', [state.plan['2026-11-13'].mittag, state.plan['2026-11-13'].abend], [{ title: 'Reis' }, { title: 'Pizza' }]);
  update((s) => { delete s.plan['2026-11-13'].mittag; });
  await new Promise((ok) => setTimeout(ok, 20));
  eq('Wochenplan: gelöschter Mittag verschwindet in der Datenbank', r.db.has('plan/2026-11-13:mittag'), false);
  localStorage.removeItem(`haushalt.cache.${r.key}`);
}

function testPaidBy() {
  useShared(false);
  const month = curMonth();
  updatePlan((d) => { d.costs = [{ id: 'k1', name: 'Miete', amount: 100000, kind: 'fix' }]; d.bills = [{ id: 'b9', name: 'Arzt', amount: 20000, due: `${month}-20`, payments: [] }]; });
  eq('Bezahlt von: vorher zählt alles', [monthSums(month).fix, monthSums(month).bills], [100000, 20000]);
  setPaidBy('b9', 'Anna');
  eq('Bezahlt von: Rechnung zählt im Monat nicht, Fixkosten bleiben', [monthSums(month).fix, monthSums(month).bills], [100000, 0]);
  eq('Bezahlt von: auch nicht bei «Bis Ende Jahr»', untilSums(addMonths(month, 2)).bills, 0);
  setPaidBy('b9', '');
  eq('Bezahlt von: zurücknehmen bringt sie zurück', monthSums(month).bills, 20000);
  updatePlan((d) => { d.costs = []; d.bills = []; });
}

function testDonut() {
  const svg = donutSvg([{ value: 50, cls: 'a' }, { value: 0, cls: 'b' }, { value: 25, cls: 'c' }], 100);
  eq('Ring: Teile ohne Wert werden übersprungen', (svg.match(/dn-arc/g) || []).length, 2);
  eq('Ring: ohne Gesamtwert kein Teil', (donutSvg([{ value: 5, cls: 'a' }], 0).match(/dn-arc/g) || []).length, 0);
}

function testMenuRoll() {
  const idea = (id, title, ingredients = []) => ({ id, title, ingredients });
  const ideas = [idea('1', 'Pasta', ['400 g Spaghetti']), idea('2', 'Curry', ['1 Zucchetti']), idea('3', 'Suppe', ['Karotten']), idea('4', 'Pizza'), idea('5', 'Risotto')];
  const titles = (picks) => picks.map((p) => p.title);
  const week = pickMenus({ ideas, count: 5 });
  eq('Würfeln: fünf verschiedene Gerichte für fünf Tage', new Set(titles(week)).size, 5);
  eq('Würfeln: zu wenige Ideen – Gerichte wiederholen sich, aber alle Tage sind gefüllt', pickMenus({ ideas: ideas.slice(0, 2), count: 5 }).length, 5);
  eq('Würfeln: ohne Ideen nichts', pickMenus({ ideas: [], count: 3 }), []);
  const free = pickMenus({ ideas, count: 3, taken: new Set(['pasta', 'curry']) });
  eq('Würfeln: bereits geplante Gerichte kommen erst zuletzt', titles(free).slice(0, 3).sort(), ['Pizza', 'Risotto', 'Suppe']);
  eq('Würfeln: Kühlschrank-Zutat passt (dringend zählt mehr)', [fridgeMatch(idea('x', 'X', ['2 Zucchetti']), [{ name: 'Zucchetti', urgent: true }]), fridgeMatch(idea('x', 'X', ['2 Zucchetti']), [{ name: 'Zucchetti', urgent: false }]), fridgeMatch(idea('x', 'X', ['Reis']), [{ name: 'Zucchetti', urgent: true }])], [2, 1, 0]);
  let at = 0; // erster Wurf immer ganz vorn: mit Kühlschrank-Gewicht trotzdem die Idee mit passender Zutat, wenn der Wurf dort landet
  const heavy = pickMenus({ ideas, count: 1, fridge: [{ name: 'Zucchetti', urgent: true }], rnd: () => (at += 0.5, 0.5) });
  eq('Würfeln: Gericht mit dringender Kühlschrank-Zutat hat mehr Gewicht', titles(heavy), ['Curry']);
}

// myStrom (js/mystrom.js): Antworten der Supabase-Funktion nachgespielt, ohne Netz und ohne myStrom-Konto
async function testMystrom() {
  const mode = session.mode;
  session.mode = 'shared';
  if (!mystromAvailable()) { session.mode = mode; return; } // ohne Supabase-Adresse (lokale Version) nicht prüfbar
  const realFetch = globalThis.fetch;
  const sent = [];
  let fail = false;
  globalThis.fetch = async (url, opt) => {
    const b = JSON.parse(opt.body);
    sent.push(b);
    if (fail) return new Response(JSON.stringify({ error: 'myStrom: offline' }), { status: 502 });
    const body = b.action === 'list'
      ? { devices: [{ id: 'AA11', name: 'Rubino', type: 'WSW', on: false, power: 0 }] }
      : { device: { id: 'AA11', name: 'Rubino', type: 'WSW', on: true, power: 12.5 } };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await loadMystrom(true);
    eq('myStrom: Geräteliste geladen', mystrom.devices.map((d) => [d.name, d.on]), [['Rubino', false]]);
    await setMystrom('AA11', 'on');
    eq('myStrom: Schaltbefehl an die Funktion', sent.at(-1), { action: 'set', id: 'AA11', to: 'on' });
    eq('myStrom: Zustand und Watt nach dem Schalten', [mystromDevice('AA11').on, mystromDevice('AA11').power], [true, 12.5]);
    fail = true;
    let msg = '';
    await setMystrom('AA11', 'off').catch((err) => { msg = err.message; });
    eq('myStrom: Fehler setzt den Zustand zurück', [mystromDevice('AA11').on, msg], [true, 'myStrom: offline']);
  } finally {
    globalThis.fetch = realFetch;
    session.mode = mode;
  }
}

// Finanzplaner (js/finanz.js): Beträge, Jahressummen, Monat, Rücklagen
function testFinanz() {
  eq('Finanzen: Beträge einlesen', ["1'450", '86.40', '12,5', 'CHF 80', '', 'abc', '1.234,50'].map(parseAmount), [145000, 8640, 1250, 8000, 0, null, 123450]);
  const d = emptyData('personal');
  const cat = (name) => d.categories.find((c) => c.name === name).id;
  for (let m = 0; m < 12; m++) { setPlan(d, 2027, cat('Lohn'), m, 590000); setPlan(d, 2027, cat('Lebensmittel'), m, 65000); }
  setPlan(d, 2027, cat('Steuern'), 0, 50000);
  fillYear(d, 2027, cat('Steuern'));
  const y = yearSums(d, 2027);
  eq('Finanzen: Jahressummen', [y.incTotal, y.outTotal, y.diff[0]], [7080000, 1380000, 475000]);
  d.entries.push({ id: 'e1', date: '2027-03-04', amount: 72000, catId: cat('Lebensmittel'), note: '' });
  d.entries.push({ id: 'e2', date: '2027-03-25', amount: 590000, catId: cat('Lohn'), note: '' });
  const ms = monthSummary(d, 2027, 2);
  // Bleibt = 5'900 Lohn − max(650 Plan, 720 Ist) Lebensmittel − 500 Steuern
  eq('Finanzen: Monat Plan/Ist und Bleibt', [ms.incomeIst, ms.outIst, ms.left], [590000, 72000, 590000 - 72000 - 50000]);
  d.entries.push({ id: 'e3', date: '2027-01-31', amount: 100000, catId: cat('Steuern'), note: '' });
  // Topf Gesamtziel: 6'000 bis Juni, 2'000 schon da, Jan–Dez je 500 geplant; im Januar 1'000 ausgegeben (Buchung e3)
  const steuern = d.categories.find((c) => c.name === 'Steuern');
  steuern.goal = { type: 'total', amount: 600000, due: '2027-06', start: 200000, since: '2027-01' };
  const pt = potStatus(d, steuern, 2027, 1); // Februar
  // Februar: nötig 3'500 / 5 Monate = 700, zugewiesen sind 500 → fehlen 200
  eq('Töpfe: Gesamtziel (zugewiesen, nötig/Mt, fehlt, Monate, Stand, %)', [pt.assigned, pt.required, pt.need, pt.monthsLeft, pt.balance, pt.pct], [300000, 70000, 20000, 5, 200000, 50]);
  const lm = d.categories.find((c) => c.name === 'Lebensmittel');
  lm.goal = { type: 'monthly', amount: 70000 };
  const pm = potStatus(d, lm, 2027, 2); // März: 650 zugewiesen, 720 ausgegeben
  eq('Töpfe: fix pro Monat (zugewiesen, fehlt, Stand)', [pm.assigned, pm.need, pm.balance], [65000, 5000, -7000]);
  const old = { categories: [{ id: 'x', name: 'Ferien', group: 'reserve' }], reserves: [{ name: 'Ferien', target: 360000, due: '2027-07', start: 50000, catId: 'x' }] };
  const memOld = { getItem: () => JSON.stringify(old) };
  const og = loadData('personal', memOld).categories[0].goal;
  eq('Töpfe: frühere Rücklage wird übernommen', [og.type, og.amount, og.due, og.start, Boolean(og.since)], ['total', 360000, '2027-07', 50000, true]);
  steuern.goal.since = '2027-02';
  eq('Töpfe: Zuweisungen vor «since» zählen nicht (stecken im Startbetrag)', potStatus(d, steuern, 2027, 1).assigned, 250000);
  const mem = { v: {}, getItem(k) { return this.v[k] ?? null; }, setItem(k, val) { this.v[k] = val; } };
  saveData('household', d, mem);
  eq('Finanzen: speichern und laden', loadData('household', mem).entries.length, 3);
  eq('Finanzen: eigener Anteil', [shareOf(20000, 'half'), shareOf(30000, 'third'), shareOf(20000, 'custom', 8000), shareOf(20000, 'none'), shareOf(20000, 'custom', 99999)], [10000, 10000, 8000, 20000, 20000]);
  const bill = { id: 'b1', date: '2027-03-30', amount: 10000, total: 20000, split: 'half', catId: cat('Lebensmittel'), kind: 'bill', paid: false, note: 'Strom' };
  d.entries.push(bill);
  eq('Finanzen: geteilte Rechnung – Anteil anderer, offen', [othersShare(bill), isOpenBill(bill)], [10000, true]);
  eq('Finanzen: im Budget zählt nur der eigene Anteil', monthSummary(d, 2027, 2).outIst, 72000 + 10000);
  eq('Finanzen: Jahr «Ist» summiert Erfasstes', yearSums(d, 2027, 'ist').inc[2], 590000);
  eq('Finanzen: Haushalt startet mit eigenen Kategorien', loadData('household', { getItem: () => null }).categories.some((c) => c.name === 'Nebenkosten'), true);
}

// Wetter: Hinweis zu Regen/Schnee aus den Stundenwerten (Open-Meteo-Format, lokale Zeiten)
function testMerk() {
  const now = Date.UTC(2026, 11, 1, 12);
  const d = {
    lists: [{ id: 'l', name: 'Geschenke' }, { id: 'p', name: 'Ferien', kind: 'pack' }],
    todos: [
      { id: 'a', listId: 'l', title: 'Buch', note: '', done: false, due: '2026-12-10', time: '18:00', pinned: true, assignee: 'm' },
      { id: 'b', listId: 'l', title: 'Schal', note: 'rot', done: true, doneAt: now - 1000 },
      { id: 'c', listId: 'x', title: 'Andere Liste', done: false, due: '2026-12-02' },
    ],
  };
  toMerk(d, 'l', now);
  const [a, b, c] = d.todos;
  eq('Merkliste: Liste umgestellt', d.lists[0].kind, 'merk');
  eq('Merkliste: Datum wandert in die Notiz', a.note.startsWith('Datum war') && a.note.includes('18:00'), true);
  eq('Merkliste: ToDo-Felder entfernt', ['due', 'time', 'pinned', 'assignee'].some((k) => k in a), false);
  eq('Merkliste: Erledigtes wird gebraucht', [b.done, b.usedAt], [false, now - 1000]);
  eq('Merkliste: andere Listen unberührt', c.due, '2026-12-02');
  toMerk(d, 'p', now);
  eq('Merkliste: Packliste bleibt Packliste', d.lists[1].kind, 'pack');
  toTodo(d, 'l');
  eq('Merkliste zurück: Gebrauchtes ist erledigt', [d.lists[0].kind, b.done, b.doneAt, 'usedAt' in b], [undefined, true, now - 1000, false]);
  eq('Merkliste zurück: Datumsfeld vorhanden', a.due, '');
  const todos = ['1', '2', '3'].map((id) => ({ id, listId: 'k', title: id, done: false }));
  eq('Vorschlag: Liste ohne Daten sieht nach Merkliste aus', looksLikeMerk({ id: 'k', name: 'Filme' }, todos, now), true);
  eq('Vorschlag: mit Datum nicht', looksLikeMerk({ id: 'k', name: 'Filme' }, [...todos, { id: '4', listId: 'k', done: false, due: '2026-12-05' }], now), false);
  eq('Vorschlag: «Bleibt ToDo» blendet aus', looksLikeMerk({ id: 'k', name: 'Filme', keepTodo: true }, todos, now), false);
  eq('Vorschlag: kürzlich abgehakt nicht', looksLikeMerk({ id: 'k', name: 'Filme' }, [...todos, { id: '5', listId: 'k', done: true, doneAt: now - 86400000 }], now), false);
  eq('Listen-Symbol: am Namen erraten, gewähltes gewinnt, Packliste Flieger', [listIconKey({ name: 'Velo-Service' }), listIconKey({ name: 'Diverses' }), listIconKey({ name: 'Garten', icon: 'tier' }), listIconKey({ name: 'Mallorca', kind: 'pack' })], ['velo', 'liste', 'tier', 'reise']);
  eq('Bild am Namen erraten, gewähltes gewinnt', [merkImg({ name: 'Weinkeller' }), merkImg({ name: 'Sonstiges' }), merkImg({ name: 'Filme', theme: 'musik' })], ['assets/merk/weine.jpg', 'assets/merk/allgemein.jpg', 'assets/merk/musik.jpg']);
  eq('Symbol am Namen erraten', [merkEmoji({ name: 'Geschenkideen' }), merkEmoji({ name: 'Irgendwas' }), merkEmoji({ name: 'X', emoji: '🐱' })], ['🎁', '📌', '🐱']);
}

function testWeather() {
  const now = new Date(2026, 11, 1, 8, 20);
  const mk = (probs, codes = [], precip = []) => {
    const time = [];
    for (let i = 0; i < 48; i++) { const d = new Date(2026, 11, 1, i); time.push(`${d.getFullYear()}-12-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:00`); }
    return {
      current: { temperature_2m: 5.4, weather_code: 3, is_day: 1 },
      daily: { time: ['2026-12-01', '2026-12-02'], temperature_2m_min: [2.7, 0.7], temperature_2m_max: [6.4, 5.4] },
      hourly: {
        time, temperature_2m: time.map(() => 5),
        precipitation_probability: time.map((_, i) => probs[i] ?? 0),
        precipitation: time.map((_, i) => precip[i] ?? 0),
        weather_code: time.map((_, i) => codes[i] ?? 3), is_day: time.map(() => 1),
      },
    };
  };
  eq('Wetter: trocken → kein Schirm', rainHint(mk({}), now), { tone: 'dry', icon: 'umbrella', text: 'Kein Schirm nötig', detail: 'Bedeckt, trocken bis heute Abend' });
  eq('Wetter: Regen ab 16 Uhr', rainHint(mk({ 16: 70, 17: 80, 18: 60, 19: 55, 20: 50 }), now).text, 'Ab 16 Uhr Regen');
  eq('Wetter: Regen – Wahrscheinlichkeit und Ende', rainHint(mk({ 16: 70, 17: 80, 18: 60, 19: 55, 20: 50 }), now).detail, '80 %, bis etwa 21 Uhr');
  eq('Wetter: regnet jetzt', rainHint(mk({ 8: 90, 9: 90, 10: 60 }), now), { tone: 'wet', icon: 'umbrella', text: 'Schirm mitnehmen', detail: 'Regen bis etwa 11 Uhr' });
  eq('Wetter: Schnee', rainHint(mk({ 9: 80 }, { 9: 73 }), now).text, 'Ab 9 Uhr Schnee');
  eq('Wetter: Menge zählt auch ohne Wahrscheinlichkeit', rainHint(mk({}, {}, { 12: 0.8 }), now).text, 'Ab 12 Uhr Regen');
  eq('Wetter: Kurzfassung gerundet', nowSummary(mk({}), now), { temp: 5, code: 3, day: true, kind: 'cloud', min: 3, max: 6 });
  const days = periodsFor(mk({ 19: 60, 20: 30 }, { 19: 61 }, { 19: 1.2 }), now);
  eq('Wetter: Abschnitte heute ab jetzt + morgen', days.map((d) => [d.label, d.parts.map((p) => `${p.name} ${p.from}–${p.to}`)]),
    [['Heute', ['Morgen 8–12', 'Mittag 12–18', 'Abend 18–24']], ['Mittwoch', ['Morgen 6–12', 'Mittag 12–18', 'Abend 18–24']]]);
  eq('Wetter: Abend mit Regen (höchste %, Menge, Symbol)', (({ prob, mm, wet, kind }) => ({ prob, mm, wet, kind }))(days[0].parts[2]), { prob: 60, mm: 1.2, wet: true, kind: 'rain' });
  eq('Wetter: alte Daten (anderer Tag) → nichts anzeigen', rainHint(mk({}), new Date(2026, 11, 5, 8)), null);
  eq('Wetter: Codes → Text', [describe(0), describe(0, false), describe(61), describe(95)], ['Sonnig', 'Klar', 'Regen', 'Gewitter']);
}

export async function run() {
  testFinanz();
  testWeather();
  testMerk();
  testBalances();
  testMenuRoll();
  testDonut();
  testPaidBy();
  testMoney();
  testBills();
  try { await testMystrom(); } catch (err) { results.push({ name: 'myStrom', ok: false, detail: err.message }); }
  try { await testSync(); } catch (err) { results.push({ name: 'Abgleich', ok: false, detail: err.message }); }
  return results;
}
