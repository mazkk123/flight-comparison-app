// Reads Google Flights prices through SerpApi and adds them to prices.json.
// Usage: SERPAPI_KEY=... node scripts/update-prices.mjs prices.json [--full]
// A plain run uses 1 search. --full also reads return times and each seller's price for one flight (3 searches).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const file = process.argv[2], full = process.argv.includes('--full'), key = process.env.SERPAPI_KEY;
const base = process.env.SERPAPI_BASE || 'https://serpapi.com/search.json';
if (!file) throw new Error('Give the path of prices.json');
if (!key) { console.log('No SERPAPI_KEY set, nothing to do.'); process.exit(0); }

const trip = JSON.parse(readFileSync(new URL('../trip.json', import.meta.url)));
const london = f => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(f).map(p => [p.type, p.value]));
const now = new Date(), p = london(now), today = `${p.year}-${p.month}-${p.day}`, stamp = `${today} ${p.hour}:${p.minute}`;
if (trip.dep <= today) { console.log('The trip in trip.json has started, nothing to do.'); process.exit(0); }

const old = existsSync(file) ? JSON.parse(readFileSync(file)) : null;
const flights = old?.route === trip.route ? old.flights : [];

async function ask(extra) {
  const q = new URLSearchParams({ engine: 'google_flights', departure_id: trip.from, arrival_id: trip.to, outbound_date: trip.dep, ...(trip.ret ? { return_date: trip.ret, type: '1' } : { type: '2' }), currency: 'GBP', gl: 'uk', hl: 'en-gb', adults: '1', travel_class: '1', sort_by: '2', show_hidden: 'true', deep_search: 'true', ...extra, api_key: key });
  let r;
  try { r = await fetch(base + '?' + q, { signal: AbortSignal.timeout(120000) }); } catch { throw new Error('SerpApi could not be reached'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`SerpApi: ${j.error || 'status ' + r.status}`.replaceAll(key, '***'));
  return j;
}

const AP = { LHR: 'Heathrow', LGW: 'Gatwick', STN: 'Stansted', LTN: 'Luton', LCY: 'London City' };
const place = l => l.name.replace(/ (International|Airport|Intl).*$/, '').replace(/ (Baiyun|Pudong|Capital|Changi|Daxing|Hamad)$/, '');
const HUB = { CAN: 'Guangzhou', PVG: 'Shanghai', PEK: 'Beijing', PKX: 'Beijing', SIN: 'Singapore', KUL: 'Kuala Lumpur', BWN: 'Brunei', HKG: 'Hong Kong', DOH: 'Doha', DXB: 'Dubai', AUH: 'Abu Dhabi', IST: 'Istanbul', ICN: 'Seoul', MNL: 'Manila', TPE: 'Taipei' };
function leg(o) {
  const a = o.flights[0], b = o.flights.at(-1), [d0, t0] = a.departure_airport.time.split(' '), [d1, t1] = b.arrival_airport.time.split(' ');
  return { codes: [...new Set(o.flights.map(f => f.flight_number.slice(0, 2)))], names: [...new Set(o.flights.map(f => f.airline))], from: a.departure_airport.id, date: d0, out: t0, arr: t1, plus: Math.round((Date.parse(d1) - Date.parse(d0)) / 864e5), mins: o.total_duration, stops: o.flights.length - 1, via: (o.layovers || []).map(l => HUB[l.id] || place(l)).join(' and ') };
}
const list = j => [...(j.best_flights || []), ...(j.other_flights || [])].filter(o => o.flights?.length && o.price > 0);
const id = f => [f.code, f.dep, f.ret, f.out, f.arr, f.plus, f.apt].join('|');
function add(f, src, price, note, back) {
  let x = f.offers.find(o => o.src === src);
  if (!x) f.offers.push(x = { src, log: [] });
  delete x.gone;
  delete x.back;
  Object.assign(x, { price, cur: 'GBP', pax: 1, seen: today, ...(note && { note }), ...(back && { back }) });
  x.log = [...x.log.filter(l => l[0] !== stamp), [stamp, price]].slice(-60);
}

const found = new Map();
for (const o of list(await ask({}))) {
  const l = leg(o);
  if (l.date !== trip.dep) continue;
  const f = { code: l.codes.length > 1 ? 'MIX' : l.codes[0], name: l.names.join(' and '), dep: trip.dep, ret: trip.ret || null, apt: AP[l.from] || l.from, out: l.out, arr: l.arr, plus: l.plus, mins: l.mins, stops: l.stops, via: l.via }, k = id(f);
  if (found.has(k) && found.get(k).price <= o.price) continue;
  found.set(k, { f, price: o.price, token: o.departure_token });
}
if (!found.size) throw new Error('No flights came back, so prices.json was left alone');
const top = [...found.values()].sort((a, b) => a.price - b.price).slice(0, 25), kept = new Map(flights.map(f => [id(f), f]));
for (const t of top) {
  const k = id(t.f), f = kept.get(k) || { ...t.f, offers: [] };
  kept.set(k, f); t.f = f;
  add(f, 'Google Flights', t.price, trip.ret ? 'Lowest with any return that day' : '');
}
// a flight Google no longer lists keeps its history but is marked
for (const [k, f] of kept) if (!found.has(k)) for (const o of f.offers) if (o.src === 'Google Flights') o.gone = today;

if (full && trip.ret) {
  // morning: the cheapest flight. later: the best mix of price and time, an hour being worth about £8
  const t = +p.hour < 12 ? top[0] : [...top].sort((a, b) => a.price + a.f.mins * 8 / 60 - b.price - b.f.mins * 8 / 60)[0];
  try {
    const backs = list(await ask({ departure_token: t.token })).sort((a, b) => a.price - b.price || a.total_duration - b.total_duration), b = backs.find(o => { const l = leg(o); return t.f.bout && l.out === t.f.bout && l.arr === t.f.barr; }) || backs[0]; // stay with the return the page shows
    if (b) {
      const l = leg(b);
      const back = { bout: l.out, barr: l.arr, bplus: l.plus, bmins: l.mins, bstops: l.stops, bvia: l.via };
      if (!t.f.bout) Object.assign(t.f, back);
      if (b.booking_token) {
        const best = new Map();
        for (const o of (await ask({ booking_token: b.booking_token })).booking_options || []) { const s = o.together; if (s?.book_with && s.price > 0 && !(best.get(s.book_with) <= s.price)) best.set(s.book_with, s.price); }
        for (const [s, v] of best) add(t.f, s, v, `Seen on Google Flights with the ${l.out} return, landing ${l.arr}`, back);
      }
    }
  } catch (e) { console.log('Extra details skipped.', e.message); }
}
writeFileSync(file, JSON.stringify({ checked: now.toISOString(), route: trip.route, dep: trip.dep, ret: trip.ret || null, flights: [...kept.values()] }, null, 1) + '\n');
console.log(`${stamp}: ${top.length} flights, lowest £${top[0].price}`);
