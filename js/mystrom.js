// myStrom-Steckdosen über die Supabase-Funktion „mystrom“ (supabase/functions/mystrom): echter Zustand, Verbrauch
// in Watt, Schalten – von überall. Die Zugangsdaten zum myStrom-Konto liegen nur in Supabase. Die App schickt
// Haushalt-Schlüssel und Zugangscode mit, damit nur der eigene Haushalt die Funktion benutzen kann.
// Der Stand wird kurz zwischengespeichert (cache) und beim Anzeigen von Zuhause bei Bedarf neu geholt.

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { refresh, session } from './store.js';
import { loadSession } from './session.js';

const FRESH_MS = 20000;

export const mystromAvailable = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && session.mode === 'shared');

// devices: [{ id, name, type, on, power }] oder null (noch nie geladen); error: letzte Fehlermeldung
export const mystrom = { devices: null, error: '', at: 0, loading: null };

async function call(body) {
  const { key, code } = loadSession();
  const headers = { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, 'x-hh-key': key || '', 'x-hh-code': code || '' };
  if (SUPABASE_ANON_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/mystrom`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error('myStrom nicht erreichbar – keine Verbindung.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* keine JSON-Antwort */ }
  if (res.status === 404 && !data?.error) throw new Error('Die Funktion „mystrom“ ist in Supabase noch nicht eingerichtet (ANLEITUNG.md).');
  if (res.status === 401) throw new Error('Supabase lehnt ab – bei „mystrom“ die JWT-Prüfung ausschalten (ANLEITUNG.md).');
  if (!res.ok) throw new Error(data?.error || `myStrom: Fehler ${res.status}`);
  return data;
}

// Geräteliste holen, wenn sie älter als 20 Sekunden ist (force: immer). Zeichnet danach neu.
export function loadMystrom(force = false) {
  if (!mystromAvailable()) return Promise.resolve();
  if (mystrom.loading) return mystrom.loading;
  if (!force && Date.now() - mystrom.at < FRESH_MS) return Promise.resolve();
  mystrom.loading = call({ action: 'list' })
    .then((data) => { mystrom.devices = Array.isArray(data?.devices) ? data.devices : []; mystrom.error = ''; })
    .catch((err) => { mystrom.error = err.message; })
    .finally(() => { mystrom.at = Date.now(); mystrom.loading = null; refresh(); });
  return mystrom.loading;
}

export const mystromDevice = (id) => mystrom.devices?.find((d) => d.id === id) || null;

// Schalten: sofort anzeigen, dann mit der Antwort der Cloud abgleichen; bei Fehler zurück und Meldung
export async function setMystrom(id, to) {
  const d = mystromDevice(id);
  const before = d ? { ...d } : null;
  if (d) { d.on = to === 'toggle' ? !d.on : to === 'on'; d.pending = true; refresh(); }
  try {
    const { device } = await call({ action: 'set', id, to });
    if (device && mystrom.devices) mystrom.devices = mystrom.devices.map((x) => (x.id === id ? device : x));
    mystrom.error = '';
  } catch (err) {
    if (d && before) Object.assign(d, before);
    throw err;
  } finally {
    if (d) delete d.pending;
    refresh();
  }
}
