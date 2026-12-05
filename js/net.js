// Mrežni sloj. Svi u sobi šalju poruke kroz isti kanal; glavni ekran (host)
// je jedini koji odlučuje o stanju igre i šalje ga svima.
//
// Dva načina, isti interfejs (send / on / close):
//  - firebase: Firebase Realtime Database — pravi telefoni preko interneta
//  - local:    BroadcastChannel — kartice istog browsera, bez servera (za probu)
//
// Izbor: ?local  → lokalno
//        ?emu    → Firebase emulator na ovom računaru (port 9000), za automatske probe
//        inače   → Firebase ako je popunjen js/firebase-config.js, a ako nije — lokalno
import { firebaseConfig } from './firebase-config.js';
import { isNative } from './native.js';

const params = new URLSearchParams(location.search);
export const NET_MODE = params.has('local') ? 'local'
  : params.has('emu') ? 'emu'
    : firebaseConfig ? 'firebase' : 'local';

export function connect(room, selfId, opts = {}) {
  return NET_MODE === 'local' ? localTransport(room, selfId) : firebaseTransport(room, selfId, opts);
}

// Verzija „jezika“ između glavnog ekrana i telefona. Kad se promeni način slanja poruka,
// poveća se — telefon sa starom (keširanom) verzijom tada traži osvežavanje umesto da puca.
export const PROTO = 2;

// Šifra za novu sobu koja nije zauzeta: ako u bazi već postoji živa soba sa istom šifrom,
// biramo drugu (inače bi nova soba obrisala tuđu igru). Soba starija od 12 sati se smatra napuštenom.
// Bez veze sa serverom (nema interneta, blokiran Google) baca grešku `netfail`.
export async function freeRoomCode(makeCode) {
  if (NET_MODE === 'local') return makeCode();
  const { db, database } = await loadSdk();
  try {
    for (let i = 0; i < 8; i++) {
      const code = makeCode();
      const snap = await withTimeout(db.get(db.ref(database, `rooms/${code}/createdAt`)), 10000);
      if (!snap.exists() || Date.now() - snap.val() > STALE) return code;
    }
  } catch (err) {
    if (err?.message === 'netfail') throw err;
  }
  return makeCode();
}

const STALE = 12 * 3600 * 1000; // soba starija od ovoga je napuštena (isto piše i u pravilima baze)

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('netfail')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

// Zastavice koje treba da prate link za ulazak (npr. ?emu u probama).
export const netFlags = () => (NET_MODE === 'emu' ? '&emu' : params.has('local') ? '&local' : '');

// ---------------------------------------------------------------------------
// Lokalno: BroadcastChannel
// ---------------------------------------------------------------------------

function localTransport(room, selfId) {
  const channel = new BroadcastChannel(`ludnica:${room}`);
  const handlers = new Set();

  channel.onmessage = (event) => {
    const msg = event.data;
    if (!msg || msg.from === selfId) return;
    if (msg.to && msg.to !== selfId) return;
    handlers.forEach((handler) => handler(msg));
  };

  return {
    kind: 'local',
    send(type, payload = {}, to) {
      channel.postMessage({ type, payload, from: selfId, to });
    },
    // Poruka direktno drugom telefonu (glas preko baze), mimo glavnog ekrana.
    sendPeer(to, type, payload = {}) {
      channel.postMessage({ type, payload, from: selfId, to });
    },
    on(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    close() {
      channel.close();
    },
  };
}

// ---------------------------------------------------------------------------
// Firebase Realtime Database
//
// rooms/{KOD}/state                 stanje igre (JSON tekst) — piše samo glavni ekran, svi čitaju
// rooms/{KOD}/board                 tabla (HTML) za online sobu — samo za telefone sa starijom verzijom igre (novi je ne čitaju)
// rooms/{KOD}/sfx                   zvuci za online sobu (kratka lista) — da zvuk ne šalje celo stanje
// rooms/{KOD}/toHost/{id}           poruke telefona → glavnom ekranu (glavni ih briše čim pročita)
// rooms/{KOD}/inbox/{nalog}/{igrač} privatne poruke glavnog ekrana jednom telefonu (čita samo taj nalog)
// rooms/{KOD}/peer/{nalog}/{igrač}  glas preko servera, telefon → telefon (čita samo taj nalog)
// rooms/{KOD}/closed                glavni ekran je trenutno bez veze
// rooms/{KOD}/owner                 anonimni nalog glavnog ekrana — samo on piše stanje i sme da briše sobu
// rooms/{KOD}/createdAt             kad je soba napravljena
// idx/{kanta}/r/{KOD}              kad je soba napravljena — po tome se brišu napuštene sobe (12 h)
//
// Svako se anonimno prijavi (Firebase Auth), pa pravila baze znaju ko piše: poruka telefona nosi
// svoj nalog (u), a glavni ekran veže igrača za nalog kojim je ušao — niko ne može da piše u tuđe ime.
// Sanduče i glas su pod nalogom primaoca, pa tuđe poruke (tajne uloge, glas) niko drugi ne može da čita.
//
// Sve ide kao JSON tekst: baza inače briše prazne objekte ({}), a igre na njih računaju.
// ---------------------------------------------------------------------------

// Za probe (samo uz ?emu / ?local): prekid i povratak veze glavnog ekrana.
let debugNet = null;
if (typeof window !== 'undefined' && (params.has('emu') || params.has('local'))) window.__ludnicaNet = () => debugNet;

// Odbijen upis (npr. soba je u međuvremenu obrisana) nije kvar igre — ne ruši igru,
// ali se jednom zapiše u konzolu (da se vidi ako pravila baze nešto odbijaju).
let warned = false;
const quiet = (p) => Promise.resolve(p).catch((err) => {
  if (!warned) { warned = true; console.warn('Ludnica: baza je odbila upis', err?.message ?? err); }
});

let sdk = null;
function loadSdk() {
  sdk ??= (async () => {
    const appMod = await import('../vendor/firebase/firebase-app.js');
    const db = await import('../vendor/firebase/firebase-database.js');
    if (NET_MODE === 'emu') {
      // Probe: emulator baze prima „lažni“ nalog (mockUserToken), svaka kartica svoj.
      const app = appMod.getApps().find((a) => a.name === '[DEFAULT]') ?? appMod.initializeApp({ projectId: 'demo-ludnica', databaseURL: 'https://demo-ludnica-default-rtdb.firebaseio.com' });
      const database = db.getDatabase(app);
      let uid = sessionStorage.getItem('ludnica:emu-uid');
      if (!uid) { uid = `emu-${Math.random().toString(36).slice(2, 10)}`; sessionStorage.setItem('ludnica:emu-uid', uid); }
      try { db.connectDatabaseEmulator(database, location.hostname, 9000, { mockUserToken: { user_id: uid, sub: uid } }); } catch { /* već povezano */ }
      return { db, database, uid };
    }
    const app = appMod.getApps().find((a) => a.name === '[DEFAULT]') ?? appMod.initializeApp(firebaseConfig);
    // Anonimna prijava (bez imena i lozinke) — da baza zna ko šta piše.
    // Bez interneta (ili kad je Google blokiran) prijava ne stiže — posle 12 s odustajemo.
    const authMod = await import('../vendor/firebase/firebase-auth.js');
    // U iPhone aplikaciji getAuth() visi (čeka skriveni prozor za prijavu preko Google-a, koji tu
    // ne radi) — nama treba samo anonimna prijava, pa auth pravimo bez tog dela.
    let auth;
    if (isNative()) {
      try { auth = authMod.initializeAuth(app, { persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence] }); }
      catch { auth = authMod.getAuth(app); } // već napravljen
    } else auth = authMod.getAuth(app);
    const user = auth.currentUser ?? await withTimeout(new Promise((resolve) => {
      const off = authMod.onAuthStateChanged(auth, (u) => { if (u) { off(); resolve(u); } });
      authMod.signInAnonymously(auth).catch(() => {});
    }), 12000);
    return { db, database: db.getDatabase(app), uid: user.uid, user };
  })();
  // Neuspeh se ne pamti — sledeći pokušaj („Pokušaj ponovo“) kreće ispočetka.
  sdk.catch(() => { sdk = null; });
  return sdk.catch(() => { throw new Error('netfail'); });
}

// Dokaz da je ovo pravi igrač (kratkotrajni Firebase token) — traži ga relej za glas.
// null kad nema prijave (lokalne probe, bez interneta).
export async function authToken() {
  if (NET_MODE !== 'firebase' || !sdk) return null;
  try { const { user } = await sdk; return user ? await user.getIdToken() : null; } catch { return null; }
}

// uidOf(igrač) → nalog igrača (glavni ekran ga zna iz poruke za ulazak); treba za sanduče.
function firebaseTransport(room, selfId, { uidOf } = {}) {
  const handlers = new Set();
  const deliver = (msg) => handlers.forEach((handler) => handler(msg));
  const pending = [];
  const unsubscribers = [];
  let api = null;
  let lastState = null; // poslednje poslato stanje (za ponovno slanje posle prekida veze)
  let lastBoard = null;

  loadSdk().then(({ db, database, uid }) => {
    const at = (path) => db.ref(database, `rooms/${room}${path ? `/${path}` : ''}`);
    // Poruka telefona glavnom ekranu: { m: JSON, u: nalog pošiljaoca } (pravila proveravaju da je u = pravi nalog).
    const takeToHost = (snap) => {
      quiet(db.remove(snap.ref));
      try { const v = snap.val(); deliver({ ...JSON.parse(v.m), uid: v.u }); } catch { /* */ }
    };
    // Sanduče telefona: piše ga samo glavni ekran (pravila), pa je pošiljalac uvek „host“.
    const takeInbox = (snap) => {
      quiet(db.remove(snap.ref));
      try { deliver({ ...JSON.parse(snap.val()), from: 'host' }); } catch { /* */ }
    };
    // Glas preko servera (telefon → telefon): odatle prolazi samo zvuk, ništa drugo.
    // `u` je nalog pošiljaoca (proveren u pravilima) — telefon proverava da odgovara igraču `from`.
    const takePeer = (snap) => {
      quiet(db.remove(snap.ref));
      try {
        const v = snap.val();
        const msg = JSON.parse(v.m);
        if (msg.type === 'aud' && msg.from !== 'host') deliver({ ...msg, uid: v.u });
      } catch { /* */ }
    };

    if (selfId === 'host') {
      // Prethodna soba sa ovog uređaja više ne treba — počisti je (da se baza ne puni starim sobama).
      try {
        const old = localStorage.getItem('ludnica:lastRoom');
        if (old && old !== room && /^[A-Z]{4}$/.test(old)) {
          quiet(db.remove(db.ref(database, `rooms/${old}`))); // njen red u spisku soba počisti kasnije cleanup
        }
        localStorage.setItem('ludnica:lastRoom', room);
      } catch { /* nema veze */ }
      // Nova soba: počisti eventualne ostatke sa istim kodom.
      // Ako ovaj uređaj izgubi vezu (zaključan ekran, poziv, slab signal), soba se NE briše —
      // samo se označi da je domaćin odsutan (closed: true), a igra se nastavlja kad se vrati.
      const createdAt = Date.now();
      db.remove(at(''))
        .then(() => db.update(at(''), { createdAt, closed: false, owner: uid }))
        .then(() => {
          indexRoom(db, database, room, createdAt);
          cleanup(db, database);
          quiet(db.onDisconnect(at('closed')).set(true));
          unsubscribers.push(db.onChildAdded(at('toHost'), takeToHost));
          api = { db, at, uid };
          pending.splice(0).forEach((fn) => fn());
          let first = true;
          unsubscribers.push(db.onValue(db.ref(database, '.info/connected'), (snap) => {
            if (snap.val() !== true) return;
            if (first) { first = false; return; }
            // Veza se vratila: ponovo smo tu, stanje igre ide iz početka svima.
            quiet(db.onDisconnect(at('closed')).set(true));
            quiet(db.set(at('closed'), false));
            if (lastState != null) quiet(db.set(at('state'), lastState));
            if (lastBoard != null) quiet(db.set(at('board'), lastBoard));
            deliver({ type: 'reconnected', from: 'net', payload: {} });
          }));
        })
        .catch((err) => { console.warn('Ludnica: soba nije napravljena', err); deliver({ type: 'netfail', from: 'net', payload: {} }); });
      debugNet = { offline: () => db.goOffline(database), online: () => db.goOnline(database) };
      return;
    }

    let hadState = false;
    unsubscribers.push(db.onValue(at('state'), (snap) => {
      if (!snap.exists()) {
        if (hadState) deliver({ type: 'closed', from: 'host', payload: {} });
        return;
      }
      hadState = true;
      try { deliver({ type: 'state', from: 'host', payload: JSON.parse(snap.val()) }); } catch { /* */ }
    }));
    // closed: true = domaćin je trenutno bez veze (odsutan); false = vratio se.
    let away = false;
    unsubscribers.push(db.onValue(at('closed'), (snap) => {
      const now = snap.val() === true;
      if (now === away) return;
      away = now;
      deliver({ type: now ? 'away' : 'back', from: 'host', payload: {} });
    }));
    unsubscribers.push(db.onValue(at('sfx'), (snap) => {
      try { if (snap.exists()) deliver({ type: 'sfx', from: 'host', payload: { list: JSON.parse(snap.val()) } }); } catch { /* */ }
    }));
    unsubscribers.push(db.onChildAdded(at(`inbox/${uid}/${selfId}`), takeInbox));
    unsubscribers.push(db.onChildAdded(at(`peer/${uid}/${selfId}`), takePeer));
    api = { db, at, uid };
    pending.splice(0).forEach((fn) => fn());
  }).catch(() => deliver({ type: 'netfail', from: 'net', payload: {} }));

  // toUid: nalog primaoca (za sanduče); ako nije dat, glavni ekran ga traži preko uidOf.
  function send(type, payload = {}, to, toUid) {
    const run = () => {
      const { db, at } = api;
      if (selfId !== 'host') {
        quiet(db.push(at('toHost'), { m: JSON.stringify({ type, payload, from: selfId }), u: api.uid }));
      } else if (to) {
        const box = toUid ?? uidOf?.(to);
        if (box) quiet(db.push(at(`inbox/${box}/${to}`), JSON.stringify({ type, payload, from: 'host', to })));
      } else if (type === 'state') {
        lastState = JSON.stringify(payload);
        quiet(db.set(at('state'), lastState));
      } else if (type === 'board') {
        lastBoard = String(payload.html ?? '');
        quiet(db.set(at('board'), lastBoard));
      } else if (type === 'sfx') {
        quiet(db.set(at('sfx'), JSON.stringify(payload.list ?? [])));
      } else if (type === 'away') {
        // Stranica se osvežava ili zatvara: telefoni odmah vide „Čekamo domaćina…“.
        quiet(db.set(at('closed'), true));
      }
    };
    if (api) run();
    else pending.push(run);
  }

  // Poruka direktno u sanduče drugog telefona (glas preko baze), mimo glavnog ekrana.
  // toUid: nalog primaoca (iz stanja sobe, polje `ru`).
  function sendPeer(to, type, payload = {}, toUid) {
    if (!toUid) return;
    const run = () => quiet(api.db.push(api.at(`peer/${toUid}/${to}`), { m: JSON.stringify({ type, payload, from: selfId, to }), u: api.uid }));
    if (api) run();
    else pending.push(run);
  }

  return {
    kind: 'firebase',
    send,
    sendPeer,
    on(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    close() {
      unsubscribers.forEach((off) => off());
    },
  };
}

// Brisanje napuštenih soba (bez servera): ko napravi sobu, obriše i sobe starije od 12 sati.
// Spisak soba je u „kantama“ od po 6 sati (idx/{kanta}/r/{KOD} = kad je napravljena). Kantu sme da čita
// svako prijavljen tek kad je stara 18 h (pravila baze) — tako niko ne može da izlista žive sobe.
// Pravila dozvoljavaju svakom prijavljenom da obriše samo sobu stariju od 12 sati.
const BUCKET = 6 * 3600 * 1000;
function indexRoom(db, database, room, createdAt) {
  const b = Math.floor(createdAt / BUCKET);
  // Početak kante upisuje prvi ko u nju upiše sobu (posle je samo za čitanje — odbijanje je očekivano).
  db.set(db.ref(database, `idx/${b}/t`), b * BUCKET).catch(() => {});
  quiet(db.set(db.ref(database, `idx/${b}/r/${room}`), createdAt));
}

function cleanup(db, database) {
  const now = Math.floor(Date.now() / BUCKET);
  for (let k = 3; k <= 10; k++) {
    const b = now - k;
    const at = (path) => db.ref(database, `idx/${b}${path}`);
    // Prazna (ili još mlada) kanta se ne sme čitati — to je očekivano odbijanje, ne greška.
    db.get(at('')).then((snap) => {
      if (!snap.exists()) return null;
      const codes = Object.keys(snap.val()?.r ?? {}).filter((code) => /^[A-Z]{4}$/.test(code));
      return Promise.all(codes.map((code) => db.remove(db.ref(database, `rooms/${code}`))
        .then(() => db.remove(at(`/r/${code}`))).then(() => true, () => false)))
        .then((done) => (done.every(Boolean) ? db.remove(at('/t')) : null));
    }).catch(() => {});
  }
}
