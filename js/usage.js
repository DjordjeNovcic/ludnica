// 📊 Anonimni brojač igranja — samo na sajtu ludnica.app (iPhone aplikacija ne šalje ništa).
// Šalje se samo zbir za dan: koliko žurki, koliko igrača ukupno, koje igre su odigrane ili preskočene.
// Nema imena, naloga, uređaja ni adrese — samo brojevi koji rastu (usage/d/<dan>/...).
// Pregled: ludnica.app/stats.html
// Proba: ?usagelog → ništa se ne šalje, sve se upisuje u window.__ludnicaUsage.
import { isNative } from './native.js';

const DB = 'https://guzva-a515a-default-rtdb.europe-west1.firebasedatabase.app';
const params = new URLSearchParams(location.search);
const LOG = params.has('usagelog');
const ON = LOG || (location.hostname === 'ludnica.app' && !isNative());
const KEY = /^[a-z0-9]{1,24}$/;

let pending = {};
let timer = null;

const day = () => new Date().toISOString().slice(0, 10);

// add({ parties: 1, 'games/reflex/played': 1 }) — zbirovi se skupe i pošalju zajedno.
export function add(counts) {
  if (!ON) return;
  for (const [path, n] of Object.entries(counts)) {
    if (!n || !path.split('/').every((k) => KEY.test(k))) continue;
    pending[path] = (pending[path] ?? 0) + n;
  }
  clearTimeout(timer);
  timer = setTimeout(flush, LOG ? 0 : 1500);
}

function flush() {
  const counts = pending;
  pending = {};
  if (!Object.keys(counts).length) return;
  const d = day();
  if (LOG) {
    const log = (window.__ludnicaUsage ??= {});
    for (const [path, n] of Object.entries(counts)) log[path] = (log[path] ?? 0) + n;
    return;
  }
  const body = Object.fromEntries(Object.entries(counts).map(([path, n]) => [path, { '.sv': { increment: n } }]));
  fetch(`${DB}/usage/d/${d}.json`, { method: 'PATCH', body: JSON.stringify(body), keepalive: true }).catch(() => { /* bez mreže — nema veze */ });
}

// Stranica se zatvara: pošalji odmah ono što čeka.
addEventListener('pagehide', () => { clearTimeout(timer); flush(); });

// Otvaranje početne strane (jednom po kartici).
export function countVisit() {
  if (!ON) return;
  try {
    if (sessionStorage.getItem('ludnica:visit')) return;
    sessionStorage.setItem('ludnica:visit', '1');
  } catch { /* zabranjen storage */ }
  add({ visits: 1 });
}
