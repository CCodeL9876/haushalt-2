// Wetter auf Heute: Vorhersage von MeteoSwiss (Modell ICON-CH2), abgerufen über Open-Meteo (gratis, ohne Schlüssel,
// darf direkt aus dem Browser gelesen werden – die offenen Daten von MeteoSwiss selbst sind grosse Dateien, die eine
// Web-App nicht direkt lesen kann). Ausserhalb des Modellgebiets (Ausland) nimmt Open-Meteo sein Standardmodell.
//
// Standort: vom Handy (nur nach Antippen) oder Ort/PLZ eingeben, gerundet auf ~1 km, nur auf diesem Gerät gespeichert. Die
// Vorhersage wird hier zwischengespeichert und beim Anzeigen von Heute höchstens alle 30 Minuten neu geholt.

import { refresh } from './store.js';

const LOC_KEY = 'haushalt.wetter.ort';
const DATA_KEY = 'haushalt.wetter';
const FRESH_MS = 30 * 60 * 1000;
const API = 'https://api.open-meteo.com/v1/forecast';

const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* privates Fenster */ } };

// loc: { lat, lon } | null; data: Antwort von Open-Meteo samt at (Zeitpunkt); error: Text fürs Antippen
export const weather = { loc: read(LOC_KEY), data: read(DATA_KEY), error: '', loading: null, locating: false };

export const hasGeo = () => typeof navigator !== 'undefined' && 'geolocation' in navigator;

function url(loc, model = true) {
  const p = new URLSearchParams({
    latitude: loc.lat, longitude: loc.lon, timezone: 'auto', forecast_days: '3',
    current: 'temperature_2m,weather_code,is_day',
    hourly: 'temperature_2m,precipitation_probability,precipitation,weather_code,is_day',
    daily: 'temperature_2m_max,temperature_2m_min',
  });
  if (model) p.set('models', 'meteoswiss_icon_ch2');
  return `${API}?${p}`;
}

async function get(loc) {
  const fetchJson = async (u) => {
    const res = await fetch(u, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`Wetter: Fehler ${res.status}`);
    return res.json();
  };
  let data = await fetchJson(url(loc));
  // Ausserhalb der Schweiz liefert das MeteoSwiss-Modell keine Werte – dann das Standardmodell
  if (data?.current?.temperature_2m == null) data = await fetchJson(url(loc, false));
  return data;
}

// Vorhersage holen, wenn sie älter als 30 Minuten ist (force: immer). Zeichnet danach neu.
export function loadWeather(force = false) {
  if (!weather.loc || weather.loading) return weather.loading || Promise.resolve();
  const fresh = weather.data && weather.data.lat === weather.loc.lat && weather.data.lon === weather.loc.lon
    && Date.now() - weather.data.at < FRESH_MS;
  if (!force && fresh) return Promise.resolve();
  weather.loading = get(weather.loc)
    .then((d) => {
      weather.data = { ...d, at: Date.now(), lat: weather.loc.lat, lon: weather.loc.lon };
      weather.error = '';
      write(DATA_KEY, weather.data);
    })
    .catch((e) => { weather.error = e?.name === 'TimeoutError' || e instanceof TypeError ? 'Wetter gerade nicht erreichbar.' : (e?.message || 'Wetter gerade nicht erreichbar.'); })
    .finally(() => { weather.loading = null; refresh(); });
  return weather.loading;
}

// Standort vom Handy holen (nur nach Antippen: iOS fragt dann einmal um Erlaubnis).
// Gibt ein Promise zurück: '' bei Erfolg, sonst die Fehlermeldung.
export function locate() {
  return new Promise((resolve) => {
    const fail = (msg) => { weather.locating = false; weather.error = msg; refresh(); resolve(msg); };
    if (!hasGeo()) return fail('Dieses Gerät gibt keinen Standort her – bitte Ort eingeben.');
    weather.locating = true;
    weather.error = '';
    refresh();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        weather.locating = false;
        // ~1 km genau reicht fürs Wetter und verrät nicht die Hausnummer
        setPlace({ lat: pos.coords.latitude, lon: pos.coords.longitude, name: '' });
        resolve('');
      },
      (err) => fail(err?.code === 1
        ? 'Standort nicht erlaubt. Gib den Ort unten ein – oder erlaube ihn in den iPhone-Einstellungen (Apps → Safari → Standort).'
        : 'Standort gerade nicht gefunden. Gib den Ort unten ein.'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 6 * 60 * 60 * 1000 },
    );
  });
}

// Ort festlegen (vom Handy oder aus der Suche) und gleich die Vorhersage holen
export function setPlace({ lat, lon, name = '' }) {
  weather.loc = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, name };
  weather.error = '';
  write(LOC_KEY, weather.loc);
  return loadWeather(true);
}

// Ort oder PLZ suchen (Open-Meteo Geocoding); Orte in der Schweiz zuerst
export async function searchPlaces(q) {
  const p = new URLSearchParams({ name: q.trim(), count: '8', language: 'de', format: 'json' });
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${p}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Suche: Fehler ${res.status}`);
  const data = await res.json();
  return (data.results || [])
    .map((r) => ({
      name: r.name, lat: r.latitude, lon: r.longitude, ch: r.country_code === 'CH',
      detail: [r.postcodes?.[0], r.admin1, r.country_code !== 'CH' ? r.country : ''].filter(Boolean).join(' · '),
    }))
    .sort((x, y) => Number(y.ch) - Number(x.ch));
}

// ---------- Auswertung (ohne DOM, getestet in tests/tests.js) ----------

const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const isSnow = (code) => SNOW.has(code);

// WMO-Wettercode → Text
export function describe(code, day = true) {
  if (code === 0) return day ? 'Sonnig' : 'Klar';
  if (code === 1) return day ? 'Meist sonnig' : 'Meist klar';
  if (code === 2) return 'Teils bewölkt';
  if (code === 3) return 'Bedeckt';
  if (code === 45 || code === 48) return 'Nebel';
  if (code >= 51 && code <= 57) return 'Nieselregen';
  if (code >= 61 && code <= 65) return 'Regen';
  if (code === 66 || code === 67) return 'Eisregen';
  if (code >= 71 && code <= 77) return 'Schnee';
  if (code >= 80 && code <= 82) return 'Regenschauer';
  if (code === 85 || code === 86) return 'Schneeschauer';
  if (code >= 95) return 'Gewitter';
  return 'Wetter';
}

// Art des Symbols zum Code
export function kindOf(code, day = true) {
  if (code === 0 || code === 1) return day ? 'sun' : 'moon';
  if (code === 2) return day ? 'partly' : 'moon';
  if (code === 45 || code === 48) return 'fog';
  if (isSnow(code)) return 'snow';
  if (code >= 95) return 'storm';
  if (code >= 51) return 'rain';
  return 'cloud';
}

// Lokale Stunde als Schlüssel wie bei Open-Meteo («2026-12-01T08:00»)
export function hourKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`;
}

const hourOf = (t) => Number(t.slice(11, 13));
const wetAt = (h, i) => (h.precipitation_probability?.[i] ?? 0) >= 50 || (h.precipitation?.[i] ?? 0) >= 0.3;

// Hinweis zu Regen/Schnee für die nächsten 15 Stunden ab jetzt:
// { tone: 'dry'|'wet', icon: 'umbrella'|'snow', text, detail }
export function rainHint(data, now = new Date()) {
  const h = data?.hourly;
  if (!h?.time) return null;
  const start = h.time.indexOf(hourKey(now));
  if (start < 0) return null;
  const end = Math.min(h.time.length, start + 15);
  let first = -1;
  for (let i = start; i < end; i++) if (wetAt(h, i)) { first = i; break; }
  const today = h.time[start].slice(0, 10);
  if (first < 0) {
    const lastT = h.time[end - 1];
    const until = lastT.slice(0, 10) !== today ? 'bis morgen früh' : hourOf(lastT) >= 18 ? 'bis heute Abend' : `bis ${hourOf(lastT) + 1} Uhr`;
    const desc = describe(data.current?.weather_code, data.current?.is_day !== 0);
    return { tone: 'dry', icon: 'umbrella', text: 'Kein Schirm nötig', detail: `${desc}, trocken ${until}` };
  }
  // Ende der nassen Phase (eine trockene Stunde dazwischen zählt noch dazu)
  let last = first;
  let maxProb = 0;
  let snow = false;
  for (let i = first; i < end; i++) {
    if (wetAt(h, i)) { last = i; maxProb = Math.max(maxProb, h.precipitation_probability?.[i] ?? 0); snow ||= isSnow(h.weather_code?.[i]); }
    else if (i > last + 1) break;
  }
  const word = snow ? 'Schnee' : 'Regen';
  const endT = h.time[Math.min(last + 1, h.time.length - 1)];
  const untilText = last >= end - 1 ? 'bis in die Nacht' : `bis etwa ${hourOf(endT)} Uhr`;
  const tomorrow = h.time[first].slice(0, 10) !== today;
  const prob = maxProb ? `${maxProb} %, ` : '';
  if (first === start) {
    return {
      tone: 'wet', icon: snow ? 'snow' : 'umbrella',
      text: snow ? 'Es schneit' : 'Schirm mitnehmen',
      detail: `${word} ${untilText}`,
    };
  }
  return {
    tone: 'wet', icon: snow ? 'snow' : 'umbrella',
    text: `${tomorrow ? 'Morgen ab' : 'Ab'} ${hourOf(h.time[first])} Uhr ${word}`,
    detail: `${prob}${untilText}`,
  };
}

// Kurzfassung fürs Datum: { temp, min, max, code, day, kind } – oder null, wenn die Daten nicht zu heute passen
export function nowSummary(data, now = new Date()) {
  const c = data?.current;
  const d = data?.daily;
  if (!c || c.temperature_2m == null || !d?.time) return null;
  const di = d.time.indexOf(hourKey(now).slice(0, 10));
  if (di < 0) return null;
  // Zwischengespeichert und älter als 3 Stunden: dann die Stundenwerte von jetzt statt «current»
  let temp = c.temperature_2m;
  let code = c.weather_code;
  let day = c.is_day !== 0;
  if (data.at && Date.now() - data.at > 3 * 60 * 60 * 1000) {
    const i = data.hourly?.time?.indexOf(hourKey(now)) ?? -1;
    if (i < 0) return null;
    temp = data.hourly.temperature_2m[i];
    code = data.hourly.weather_code[i];
    day = data.hourly.is_day?.[i] !== 0;
  }
  return {
    temp: Math.round(temp), code, day, kind: kindOf(code, day),
    min: Math.round(d.temperature_2m_min[di]), max: Math.round(d.temperature_2m_max[di]),
  };
}

// Tagesabschnitte fürs Fenster: Morgen 6–12, Mittag 12–18, Abend 18–24 Uhr, für heute (nur was noch kommt, der
// laufende Abschnitt ab jetzt) und morgen. Pro Abschnitt: Temperatur tief–hoch, höchste Regenwahrscheinlichkeit,
// Symbol (das häufigste – sobald eine Stunde nass ist, das der nassesten Stunde).
export const PARTS = [{ name: 'Morgen', from: 6, to: 12 }, { name: 'Mittag', from: 12, to: 18 }, { name: 'Abend', from: 18, to: 24 }];

export function periodsFor(data, now = new Date()) {
  const h = data?.hourly;
  if (!h?.time) return [];
  const nowKey = hourKey(now);
  const start = h.time.indexOf(nowKey);
  if (start < 0) return [];
  const dates = [...new Set(h.time.map((t) => t.slice(0, 10)))].filter((d) => d >= nowKey.slice(0, 10)).slice(0, 2);
  return dates.map((date, di) => {
    const parts = PARTS.map((p) => {
      const idx = [];
      for (let i = 0; i < h.time.length; i++) {
        const t = h.time[i];
        if (t.slice(0, 10) !== date || hourOf(t) < p.from || hourOf(t) >= p.to || i < start) continue;
        idx.push(i);
      }
      if (!idx.length) return null;
      const temps = idx.map((i) => h.temperature_2m[i]);
      const probs = idx.map((i) => h.precipitation_probability?.[i] ?? 0);
      const wet = idx.filter((i) => wetAt(h, i));
      let rep;
      if (wet.length) rep = wet.reduce((x, y) => ((h.precipitation?.[y] ?? 0) + (h.precipitation_probability?.[y] ?? 0) / 100 > (h.precipitation?.[x] ?? 0) + (h.precipitation_probability?.[x] ?? 0) / 100 ? y : x));
      const kinds = idx.map((i) => kindOf(h.weather_code[i], h.is_day?.[i] !== 0));
      const count = {};
      for (const k of kinds) count[k] = (count[k] || 0) + 1;
      const kind = rep != null ? kindOf(h.weather_code[rep], h.is_day?.[rep] !== 0) : Object.keys(count).sort((x, y) => count[y] - count[x])[0];
      const mm = idx.reduce((sum, i) => sum + (h.precipitation?.[i] ?? 0), 0);
      return {
        name: p.name, from: Math.max(p.from, hourOf(h.time[idx[0]])), to: p.to,
        min: Math.round(Math.min(...temps)), max: Math.round(Math.max(...temps)),
        prob: Math.max(...probs), mm: Math.round(mm * 10) / 10, kind, wet: wet.length > 0,
      };
    }).filter(Boolean);
    const label = di === 0 ? 'Heute' : new Intl.DateTimeFormat('de-CH', { weekday: 'long' }).format(new Date(`${date}T12:00`));
    return { date, label, parts };
  }).filter((d) => d.parts.length);
}

// ---------- Symbole ----------

const S = 'stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
const cloud = (fill = 'var(--wx-cloud)') => `<path d="M9 25h15a6 6 0 0 0 .6-12A8 8 0 0 0 9.2 14.5 5.3 5.3 0 0 0 9 25Z" fill="${fill}" ${S}/>`;
const SHAPES = {
  sun: `<circle cx="16" cy="16" r="6.5" fill="var(--wx-sun)" ${S}/><path d="M16 3v3M16 26v3M3 16h3M26 16h3M6.8 6.8l2.1 2.1M23.1 23.1l2.1 2.1M6.8 25.2l2.1-2.1M23.1 8.9l2.1-2.1" ${S}/>`,
  moon: `<path d="M20 5a10 10 0 1 0 7 15A8 8 0 0 1 20 5Z" fill="var(--wx-moon)" ${S}/>`,
  partly: `<circle cx="12" cy="11" r="6" fill="var(--wx-sun)" ${S}/><path d="M11 27h13a5 5 0 0 0 .5-10A6.8 6.8 0 0 0 11.3 18.3 4.4 4.4 0 0 0 11 27Z" fill="var(--wx-cloud-light)" ${S}/>`,
  cloud: cloud(),
  fog: `${cloud()}<path d="M6 29h20" ${S}/>`,
  rain: `<g transform="translate(0 -3)">${cloud()}</g><path d="M11 26l-1.5 3.5M17 26l-1.5 3.5M23 26l-1.5 3.5" ${S}/>`,
  snow: `<g transform="translate(0 -3)">${cloud()}</g><path d="M11 27.5h.01M17 29h.01M23 27.5h.01" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>`,
  storm: `<g transform="translate(0 -3)">${cloud()}</g><path d="M17 23l-3 4h4l-2 4" fill="none" ${S}/>`,
};
export const wxIcon = (kind, cls = 'wx-ic') => `<svg class="${cls}" viewBox="0 0 32 32" aria-hidden="true">${SHAPES[kind] || SHAPES.cloud}</svg>`;
