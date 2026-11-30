// Supabase Edge Function „mystrom“: myStrom-Steckdosen über die myStrom-Cloud abfragen und schalten.
//
// Die myStrom-App zeigt den Zustand über die myStrom-Cloud (https://mystrom.ch/api/v2). Diese Schnittstelle ist nicht
// offiziell dokumentiert (beschrieben u. a. im Microsoft-Connector „myStrom“) – ändert myStrom sie, kann diese
// Funktion ausfallen; die App schaltet dann weiter über Apple-Kurzbefehle.
//
// Anfrage (POST, mit Haushalt-Schlüssel und Zugangscode wie die anderen Funktionen):
//   { action: 'list' }                         → { devices: [{ id, name, type, on, power }] }
//   { action: 'set', id, to: 'on'|'off'|'toggle' } → { device: { id, name, type, on, power } }
// Secrets (Supabase → Edge Functions → Secrets): MYSTROM_EMAIL und MYSTROM_PASSWORD (Konto der myStrom-App)
// – oder statt dessen MYSTROM_TOKEN (authToken der Cloud). Gespeichert wird nichts.
// Einrichtung: ANLEITUNG.md, Abschnitt „myStrom“ (JWT-Prüfung aus).

const API = 'https://mystrom.ch/api/v2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-hh-key, x-hh-code',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Stimmen Schlüssel und Code? Dieselbe Prüfung wie bei der Anmeldung in der App (household_login, schema.sql).
async function householdOk(req) {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_ANON_KEY');
  const hhKey = req.headers.get('x-hh-key') || '';
  const hhCode = req.headers.get('x-hh-code') || '';
  if (!url || !key || !/^[a-f0-9]{32,128}$/i.test(hhKey) || !hhCode) return false;
  const headers = { apikey: key, 'Content-Type': 'application/json', 'x-hh-key': hhKey, 'x-hh-code': hhCode };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/household_login`, { method: 'POST', headers, body: '{}', signal: AbortSignal.timeout(10000) });
    return res.ok && (await res.json())?.status === 'ok';
  } catch {
    return false;
  }
}

class CloudError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

// authToken der Cloud: fest als Secret oder über E-Mail/Passwort geholt und zwischengespeichert (solange die Funktion warm ist)
let cachedToken = '';
async function token(force = false) {
  const fixed = Deno.env.get('MYSTROM_TOKEN');
  if (fixed) return fixed;
  if (cachedToken && !force) return cachedToken;
  const email = Deno.env.get('MYSTROM_EMAIL');
  const password = Deno.env.get('MYSTROM_PASSWORD');
  if (!email || !password) throw new CloudError('In Supabase fehlen die Secrets MYSTROM_EMAIL und MYSTROM_PASSWORD (ANLEITUNG.md).', 500);
  const res = await fetch(`${API}/auth?email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`, { signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.authToken) throw new CloudError(res.status === 401 ? 'myStrom lehnt die Anmeldung ab – E-Mail/Passwort in den Secrets prüfen.' : `myStrom-Anmeldung fehlgeschlagen (${res.status}).`);
  cachedToken = String(data.authToken);
  return cachedToken;
}

// Aufruf der Cloud; bei abgelaufenem Token einmal neu anmelden
async function cloud(path, method = 'GET', retry = true) {
  const t = await token();
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${API}${path}${sep}authToken=${encodeURIComponent(t)}`, { method, signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && retry && !Deno.env.get('MYSTROM_TOKEN')) {
    await token(true);
    return cloud(path, method, false);
  }
  if (!res.ok) throw new CloudError(data?.message ? `myStrom: ${data.message}` : `myStrom antwortet mit Fehler ${res.status}.`);
  return data;
}

// Zustand kommt als „ON“/„OFF“ (manchmal auch als true/false)
const isOn = (s) => s === true || /^(on|true|1)$/i.test(String(s ?? ''));
const plain = (d) => ({
  id: String(d?.id ?? ''),
  name: String(d?.name ?? ''),
  type: String(d?.type ?? ''),
  on: isOn(d?.state),
  power: Number.isFinite(Number(d?.power)) ? Math.round(Number(d.power) * 10) / 10 : null,
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Nur POST.' }, 405);
  if (!(await householdOk(req))) return json({ error: 'Nur für angemeldete Haushalte.' }, 403);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'ungültige Anfrage' }, 400);
  }
  try {
    if (body?.action === 'list') {
      const data = await cloud('/devices');
      return json({ devices: (Array.isArray(data?.devices) ? data.devices : []).map(plain).filter((d) => d.id) });
    }
    if (body?.action === 'set') {
      const id = String(body.id || '');
      const to = String(body.to || '');
      if (!/^[\w:.-]{1,64}$/.test(id) || !['on', 'off', 'toggle'].includes(to)) return json({ error: 'ungültiges Gerät oder ungültiger Befehl' }, 400);
      await cloud(`/device/${encodeURIComponent(id)}?action=${to}`, 'POST');
      const device = await cloud(`/device/${encodeURIComponent(id)}`);
      return json({ device: plain(device) });
    }
    return json({ error: 'unbekannte Aktion' }, 400);
  } catch (err) {
    return json({ error: err instanceof CloudError ? err.message : 'myStrom ist gerade nicht erreichbar.' }, err?.status || 502);
  }
});
