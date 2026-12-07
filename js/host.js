// Glavni ekran (TV / laptop). Drži stanje sobe i igre, i šalje ga telefonima.
import { NET_MODE, PROTO, connect, netFlags } from './net.js';
import { gamesWord, getLang, L } from './i18n.js';
import { AVATARS, PID_RE, clean, confetti, esc, joinUrl, makeCode, morph, qrSvg, shuffle } from './ui.js';
import { isNative } from './native.js';
import { GAMES, GAME_ORDER, GAME_GAP, KIND, MINUTES, estMinutes, metaOf } from './games/index.js';
import { burstOf, count321 } from './games/common.js';
import { crownArt, fireworks } from './art.js';
import { isRunning, musicMuted, play, setMusicMuted, startMusic, stopMusic, unlock } from './sound.js';
import { SPIN_MS, animateWheel, defaultPenalties, makeSpin, renderWheelHost } from './wheel.js';
import { add as countUsage } from './usage.js';

const MAX_PLAYERS = 10;
const MIN_PLAYERS = 2;
const MAX_PENALTIES = 40;
const PARTY_MIN = 20; // podrazumevana žurka: nasumične igre za oko 20 minuta
const MORE_MIN = 10; // „Još jedna runda“ na kraju žurke
const TV_LATE = 700; // ms: TV kasni sa znakom za reakciju, da telefon (koji meri vreme) bude prvi
const REACTS = ['👏', '😂', '😱', '🔥', '🐔', '💩'];
const SAVE_KEY = (online, solo = false) => `ludnica:host:${solo ? 'solo' : online ? 'online' : 'tv'}`;
const SOLO_MIN = 8; // „Probaj sam“: oko 8 minuta igara protiv robota
export const SAVE_MAX_AGE = 30 * 60 * 1000;

// online = glavni ekran bez TV-a: radi „u pozadini“ na telefonu onoga ko je napravio sobu,
// a umesto na TV, svoju tablu šalje svim telefonima (polje `board` u stanju).
// only = igra se samo izabrana igra (za probe); inače žurka ide redom kroz sve igre.
// autoready = bez čekanja na „Spreman“ (za automatske probe).
// order = tačan redosled igara (za probe), npr. ['reflex', 'bomb'].
// solo = „Probaj sam“: jedan igrač protiv dva robota, samo igre koje roboti umeju (export `bot` u igri).
export function startHost(app, { speed = 1, online = false, only = false, autoready = false, order: fixedOrder = null, code: chosenCode = null, restore = null, solo = false } = {}) {
  if (!online) document.body.className = 'host';
  const code = restore?.code ?? chosenCode ?? makeCode();
  const url = joinUrl(code, netFlags());
  const qr = qrSvg(url);
  // Sanduče igrača je pod njegovim nalogom (uid) — glavni ekran ga zna iz poruke za ulazak.
  const net = connect(code, 'host', { uidOf: (id) => state.players.find((p) => p.id === id)?.uid });
  const banned = new Set(); // izbačeni iz sobe (id igrača i nalog) — ne mogu ponovo da uđu u ovu sobu
  // Igre koje dolaze u obzir: sve, a u „Probaj sam“ samo one koje roboti umeju da igraju.
  const POOL = solo ? GAME_ORDER.filter((g) => GAMES[g].bot) : GAME_ORDER;
  const state = { code, solo, phase: 'lobby', players: [], vip: null, gameId: GAME_ORDER[0], selected: [...GAME_ORDER], voice: {}, game: null, penalties: [], wheel: null, party: null, reacts: [] };
  const lastSeen = new Map();
  const shown = new Set(); // ko je već prikazan u sobi (animacija samo za nove)
  let timers = [];
  let gateQueue = [];
  let reactSeq = 0;

  const ctx = {
    state,
    speed,
    online, // online soba: zvuk svira na telefonima, ne na glavnom ekranu
    broadcast,
    sound,
    finish,
    // Igra sama odustaje (npr. nema dovoljno telefona sa senzorima): kao ⏭ — bez bodova, piše „preskočeno“.
    skip: () => skipGame(),
    sendTo: (id, type, payload) => net.send(type, payload, id),
    after(ms, fn) {
      // Dok svi ne stisnu „Spreman“, igra ne kreće: tajmeri sa uvodnog ekrana čekaju.
      if (state.gate && !state.gate.open) { gateQueue.push(fn); return; }
      timers.push(setTimeout(fn, ms * speed));
    },
    clearTimers() { timers.forEach(clearTimeout); timers = []; },
    player: (id) => state.players.find((p) => p.id === id),
    activePlayers: () => state.players.filter((p) => p.connected),
  };

  // --- čuvanje žurke: osvežena stranica (ili iPhone koji izbaci karticu) nastavlja istu sobu ---
  let savedAt = 0;
  function save(force = false) {
    const now = Date.now();
    if (!force && now - savedAt < 1000) return;
    savedAt = now;
    try {
      localStorage.setItem(SAVE_KEY(online, solo), JSON.stringify({
        code, online, savedAt: now, phase: state.phase, gameId: state.gameId, selected: state.selected, auto: state.auto, penalties: state.penalties,
        party: state.party, players: state.players.map(({ id, name, avatar, total, score, gain, sensor, uid, tok, bot }) => ({ id, name, avatar, total, score, gain, sensor, uid, tok, bot })),
      }));
    } catch { /* pun ili zabranjen storage — nema veze */ }
  }
  if (restore) {
    state.players = (restore.players ?? []).map((p) => ({ ...p, connected: !!p.bot }));
    // Sačuvana soba može da pominje igru koje više nema (npr. izbačen Lavirint) — nju preskačemo.
    state.selected = (restore.selected ?? state.selected).filter((g) => GAMES[g]);
    state.penalties = restore.penalties ?? [];
    state.auto = !!restore.auto;
    state.gameId = GAMES[restore.gameId] ? restore.gameId : state.gameId;
    state.party = restore.party ?? null;
    if (state.party?.queue) {
      const { queue, index = 0 } = state.party;
      state.party.index = queue.slice(0, index).filter((g) => GAMES[g]).length;
      state.party.queue = queue.filter((g) => GAMES[g]);
      if (state.party.next && !GAMES[state.party.next]) delete state.party.next;
    }
    if (restore.phase === 'game' || (restore.phase === 'final' && state.party && !state.party.done)) {
      // Igra koja je trajala kreće ispočetka (njene tajne i tajmeri su nestali sa starom stranicom).
      state.phase = 'resume';
      state.resumeNext = restore.phase === 'final';
    } else if (restore.phase === 'final' && state.party) state.phase = 'final';
  }

  // Nova soba: žurka je podrazumevano kratka (~20 min nasumičnih igara) — „Sve“ traje preko sat vremena,
  // pa društvo ne bi stiglo do kraja (postolje, točak). Dok vođa ne dira izbor, igre se pri startu
  // prilagode broju igrača (state.auto). Probe (only / order) biraju same.
  if (!restore && !only && !fixedOrder && !solo) { state.auto = true; state.selected = pickMinutes(PARTY_MIN); }
  // 🤖 „Probaj sam“: dva robota su već u sobi; žurka kreće čim igrač uđe.
  if (solo && !restore) {
    state.players = [
      { id: 'bot-robi', name: L('Robi', 'Robo'), avatar: '🤖', score: 0, total: 0, connected: true, bot: true },
      { id: 'bot-bipa', name: L('Bipa', 'Beep'), avatar: '👾', score: 0, total: 0, connected: true, bot: true },
    ];
    if (!fixedOrder) state.selected = pickMinutes(SOLO_MIN);
  }
  const bots = () => state.players.filter((p) => p.bot);

  // Roboti „igraju“ tako što igra sama (export `bot`) zakaže njihov potez: act(ključ, ms, potez) —
  // jednom po ključu u igri; potez se preskače ako je igra u međuvremenu završena.
  const botActs = new Set();
  function runBots() {
    if (!solo || state.phase !== 'game' || (state.gate && !state.gate.open)) return;
    const game = state.game;
    const play = GAMES[state.gameId]?.bot;
    if (!game || !play) return;
    for (const b of bots()) {
      const act = (key, ms, fn) => {
        const k = `${game.nonce}:${b.id}:${key}`;
        if (botActs.has(k)) return;
        botActs.add(k);
        setTimeout(() => { if (state.phase === 'game' && state.game === game) fn(); }, Math.max(0, ms));
      };
      try { play(ctx, b.id, act); } catch { /* robot ne sme da sruši igru */ }
    }
  }

  function resumeParty() {
    if (state.phase !== 'resume' || !state.party || ctx.activePlayers().length < MIN_PLAYERS) return;
    if (state.resumeNext) state.party.index += 1;
    else state.party.pos = Math.max(0, (state.party.pos ?? 1) - 1); // ista igra kreće ispočetka — ne broji se dvaput
    state.resumeNext = false;
    startGame();
  }

  // Telefoni ne dobijaju naloge (uid), tajni ključ za povratak (tok) ni pomoćna polja glavnog ekrana.
  // U online sobi preko Firebase-a ide `ru` = nalog igrača: na to mesto drugi telefoni šalju glas preko servera.
  const relayKeys = online && net.kind === 'firebase';
  const publicPlayer = ({ uid, tok, reactAt, nb, ...p }) => (relayKeys && uid ? { ...p, ru: uid } : p);

  let lastBoard = null; // poslednja tabla poslata telefonima (šalje se samo kad se promeni)
  let lastStateKey = null;
  function broadcast({ ifChanged = false } = {}) {
    state.vip = state.players.find((p) => p.connected && !p.bot)?.id ?? null;
    // Igre sa odbrojavanjem (g.until) šalju i koliko je ostalo, da tajmer na telefonima ide tačno.
    if (state.game?.until) state.game.left = Math.max(0, state.game.until - performance.now());
    const payload = {
      v: PROTO,
      rev: 2, // šta ovaj domaćin ume (2 = „Završi žurku“, „Još jedna runda“, žurka od 10/40 min) — stariji telefoni ga ne gledaju
      code,
      online,
      solo,
      phase: state.phase,
      players: state.players.map(publicPlayer),
      vip: state.vip,
      gameId: state.gameId,
      game: publicGame(state.game),
      wheel: state.wheel,
      party: state.party,
      selected: state.selected,
      voice: Object.keys(state.voice).filter((id) => state.voice[id] && ctx.player(id)?.connected),
      gate: state.gate,
      penaltyCount: state.penalties.length,
      reacts: state.reacts,
      lang: getLang(), // jezik sobe — telefoni se prebace na njega
    };
    // Poziv posle zvuka: stanje ide samo ako se nešto stvarno promenilo (ne računajući preostalo vreme).
    const key = JSON.stringify({ ...payload, game: payload.game && { ...payload.game, left: 0 } });
    if (ifChanged && key === lastStateKey) return;
    lastStateKey = key;
    if (online) {
      // Online: telefoni sve crtaju sami, iz stanja. „Tabla“ (slika ovog ekrana u HTML-u) se šalje još samo
      // zbog telefona sa starijom verzijom igre (aplikacija koja nije ažurirana) — oni je prikazuju na vrhu ekrana.
      // Ide posebno i samo kad se promeni; u sobi i dok se čitaju pravila je ni oni ne prikazuju.
      const oldPhones = state.players.some((p) => p.connected && !p.bot && !p.nb);
      if (oldPhones && state.phase !== 'lobby' && !(state.phase === 'game' && state.game?.step === 'intro')) {
        const board = boardHtml();
        if (board !== lastBoard) { lastBoard = board; net.send('board', { html: board }); }
      }
      net.send('state', payload);
    } else {
      net.send('state', payload);
      render();
    }
    save();
    runBots();
  }

  // Tajne igre (polja koja počinju sa „_“) ostaju samo kod domaćina — telefoni ih nikad ne dobijaju.
  function publicGame(g) {
    if (!g) return g;
    const out = {};
    for (const k of Object.keys(g)) if (k[0] !== '_') out[k] = g[k];
    return out;
  }

  const minFor = (gameId) => GAMES[gameId]?.meta.min ?? MIN_PLAYERS;

  // Žurka: igre idu redom jedna za drugom (od izabrane), poeni se sabiraju,
  // a na kraju je ukupni pobednik i Točak kazne.
  const NEXT_IN = 12000;
  const PLACE_POINTS = [10, 7, 5, 4, 3, 2, 1]; // bodovi za žurku po mestu u igri

  function startParty() {
    if (state.phase !== 'lobby' || ctx.activePlayers().length < MIN_PLAYERS) return;
    // Igraju se štiklirane igre, uvek izmešanim redom.
    if (!state.selected.length) return;
    if (state.auto) {
      // Igre za koje nema dovoljno igrača zameni drugima, da žurka ostane oko 20 minuta.
      const n = ctx.activePlayers().length;
      const keep = state.selected.filter((g) => n >= minFor(g));
      if (keep.length !== state.selected.length) state.selected = fillMinutes(keep, PARTY_MIN, n);
    }
    const order = fixedOrder ?? (only ? [state.selected[0]] : mixOrder(state.selected));
    state.party = { id: Math.random().toString(36).slice(2, 10), queue: order, index: 0, done: false, pos: 0, played: 0 };
    state.players.forEach((p) => { p.total = 0; p.gain = 0; });
    // 📊 Anonimni brojač (samo sajt): žurka, broj igrača, način igre, jezik.
    const people = ctx.activePlayers().filter((p) => !p.bot).length;
    countUsage({ parties: 1, players: people, [`size/p${Math.min(people, MAX_PLAYERS)}`]: 1, [`mode/${solo ? 'solo' : online ? 'phones' : 'tv'}`]: 1, [`lang/${getLang()}`]: 1 });
    unlockAudio();
    startGame();
  }

  // 📊 Kraj žurke (jednom po rundi).
  function countPartyEnd() {
    const party = state.party;
    const round = party.round ?? 1;
    if (party.counted === round) return;
    party.counted = round;
    countUsage(round > 1 ? { moredone: 1 } : { done: 1 });
  }

  function startGame() {
    const party = state.party;
    // Preskoči igre za koje nema dovoljno igrača (npr. Saboter traži 3).
    while (party.index < party.queue.length && ctx.activePlayers().length < minFor(party.queue[party.index])) party.index += 1;
    if (party.index >= party.queue.length) return endParty();
    ctx.clearTimers();
    state.gameId = party.queue[party.index];
    // „Igra 3/8“: koja je po redu i koliko ih je ukupno (bez onih za koje nema dovoljno igrača).
    party.pos = (party.pos ?? 0) + 1;
    party.of = party.pos + party.queue.slice(party.index + 1).filter((gid) => ctx.activePlayers().length >= minFor(gid)).length;
    state.players.forEach((p) => { p.score = 0; });
    state.wheel = null;
    state.reacts = [];
    state.phase = 'game';
    gateQueue = [];
    state.gate = autoready ? null : { open: false, ready: Object.fromEntries(bots().map((b) => [b.id, true])), speed };
    botActs.clear();
    skipped = false;
    endAsk = false;
    party.finale = isFinale();
    // 📊 Žurka u kojoj se neko čuje glasom (broji se jednom po žurci).
    if (!party.voiced && ctx.activePlayers().some((p) => state.voice[p.id])) { party.voiced = true; countUsage({ voice: 1 }); }
    sound('intro');
    GAMES[state.gameId].start(ctx);
  }

  // „Spreman“ pre igre: kad su svi spremni (ili prvi igrač kaže „kreni“), igra kreće.
  function markReady(id) {
    const gate = state.gate;
    if (state.phase !== 'game' || !gate || gate.open) return;
    gate.ready[id] = true;
    if (ctx.activePlayers().every((p) => gate.ready[p.id])) openGate();
    else broadcast();
  }

  function openGate() {
    const gate = state.gate;
    if (!gate || gate.open) return;
    gate.open = true;
    // Odbrojavanje 3-2-1 (zvuk + veliki brojevi na tabli i telefonima), pa igra kreće.
    for (let i = 0; i < 3; i++) timers.push(setTimeout(() => sound('count'), i * 800 * speed));
    broadcast();
    const queued = gateQueue;
    gateQueue = [];
    for (const fn of queued) timers.push(setTimeout(fn, 2500 * speed));
  }

  function finish() {
    ctx.clearTimers();
    // Kapija „Spreman“ više ne važi — inače bi tajmer za sledeću igru čekao zauvek (npr. igra preskočena dok se čitaju pravila).
    state.gate = null;
    gateQueue = [];
    awardPartyPoints();
    state.phase = 'final';
    const party = state.party;
    if (!skipped) party.played = (party.played ?? 0) + 1; // preskočena igra se ne broji kao odigrana
    countUsage({ [`games/${state.gameId}/${skipped ? 'skipped' : 'played'}`]: 1 });
    const more = party.queue.slice(party.index + 1).some((gid) => ctx.activePlayers().length >= minFor(gid));
    if (more) {
      party.next = party.queue.slice(party.index + 1).find((gid) => ctx.activePlayers().length >= minFor(gid));
      ctx.after(NEXT_IN, nextGame);
    } else {
      party.done = true;
      party.next = null;
      countPartyEnd();
    }
    // Kraj žurke: doboš dok se postolje diže, pa fanfare i aplauz.
    if (party.done) { sound('drum'); timers.push(setTimeout(() => sound('win'), 1050)); } else sound('end');
    broadcast();
  }

  // Bodovi za žurku po mestu u igri, a ne po poenima — igre imaju vrlo različite poene
  // (neka nosi 3, neka 60), pa bi inače jedna igra odlučila celu žurku.
  // Nerešeno = isto mesto i isti bodovi. Ako su svi isti (npr. igra odmah preskočena) — niko ništa.
  // Preskočena igra ne nosi bodove (da niko ne preskoči igru dok vodi). Poslednja igra žurke (finale) nosi duplo.
  function awardPartyPoints() {
    const players = state.players;
    const allSame = players.every((p) => p.score === players[0]?.score);
    const mult = state.party?.finale ? 2 : 1;
    state.party.skipped = skipped;
    for (const p of players) {
      const place = players.filter((o) => o.score > p.score).length;
      p.gain = allSame || skipped ? 0 : (PLACE_POINTS[place] ?? 0) * mult;
      p.total = (p.total ?? 0) + p.gain;
    }
  }

  // Preskoči igru koja traje: preskočena igra ne nosi bodove za žurku (niko ništa), žurka ide dalje.
  let skipped = false;
  function skipGame() {
    if (state.phase !== 'game') return;
    ctx.clearTimers();
    skipped = true;
    finish();
  }

  // Finale: poslednja igra žurke od bar 3 igre nosi duple bodove — da ima preokreta do kraja.
  function isFinale() {
    const party = state.party;
    if (!party || party.queue.length < 3) return false;
    const n = ctx.activePlayers().length;
    return !party.queue.slice(party.index + 1).some((gid) => n >= minFor(gid));
  }

  // Redosled žurke: nasumičan, ali da se vrste igara smenjuju (pokret, brzina, blef, društvo),
  // da ne padnu tri igre kucanja zaredom.
  function mixOrder(ids) {
    const groups = {};
    for (const gid of shuffle(ids)) (groups[KIND[gid] ?? 'x'] ??= []).push(gid);
    const out = [];
    let last = null;
    while (out.length < ids.length) {
      const kinds = Object.keys(groups).filter((k) => groups[k].length);
      const pool = kinds.filter((k) => k !== last);
      const from = pool.length ? pool : kinds;
      const most = Math.max(...from.map((k) => groups[k].length));
      const pickK = shuffle(from.filter((k) => groups[k].length === most))[0];
      out.push(groups[pickK].shift());
      last = pickK;
    }
    return out;
  }

  function nextGame() {
    if (state.phase !== 'final' || !state.party || state.party.done) return;
    state.party.index += 1;
    startGame();
  }

  function endParty() {
    ctx.clearTimers();
    state.phase = 'final';
    state.party.done = true;
    state.party.next = null;
    countPartyEnd();
    broadcast();
  }

  // 🏁 Vođa završava žurku ranije: igra koja traje se ne računa, pa pravo na postolje (i točak).
  function endEarly() {
    const party = state.party;
    if (!party || party.done || (state.phase !== 'game' && state.phase !== 'final')) return;
    ctx.clearTimers();
    state.gate = null;
    gateQueue = [];
    if (state.phase === 'game') state.players.forEach((p) => { p.gain = 0; });
    countUsage({ early: 1 });
    // Nijedna igra nije odigrana do kraja — nema šta da se proglašava, nazad u sobu.
    if (!party.played) { party.done = true; return toLobby(); }
    sound('drum');
    timers.push(setTimeout(() => sound('win'), 1050));
    endParty();
  }

  // ▶ „Još jedna runda“ posle kraja žurke: još ~10 minuta igara koje još nisu igrane; bodovi se nastavljaju.
  function moreRounds() {
    const party = state.party;
    if (state.phase !== 'final' || !party?.done || (state.wheel && !state.wheel.done)) return;
    const n = ctx.activePlayers().length;
    if (n < MIN_PLAYERS) return;
    const played = party.queue.slice(0, party.index + 1);
    const extra = mixOrder(pickMinutes(solo ? SOLO_MIN : MORE_MIN, n, played));
    if (!extra.length) return;
    party.queue = [...played, ...extra];
    party.index = played.length;
    party.done = false;
    party.next = null;
    party.round = (party.round ?? 1) + 1;
    countUsage({ more: 1 });
    state.wheel = null;
    unlockAudio();
    startGame();
  }

  // Izbor igara: štikliranje jedne, ili brzo „sve“ / „ništa“ / „nasumično 5“.
  function pickGame(gameId) {
    if (state.phase !== 'lobby') return;
    const mins = /^min(10|20|40)$/.exec(gameId);
    if (!mins && !['all', 'none', 'random5', 'blitz'].includes(gameId) && !GAME_ORDER.includes(gameId)) return;
    state.auto = gameId === `min${PARTY_MIN}`; // ručni izbor se pri startu više ne dira
    if (gameId === 'all') state.selected = [...GAME_ORDER];
    else if (gameId === 'none') state.selected = [];
    else if (gameId === 'random5') state.selected = pickRandom5();
    else if (mins) state.selected = pickMinutes(Number(mins[1]));
    else if (gameId === 'blitz') state.selected = GAME_ORDER.filter((g) => GAMES[g].meta.blitz);
    else if (!GAME_ORDER.includes(gameId)) return;
    else if (only) state.selected = [gameId];
    else if (state.selected.includes(gameId)) state.selected = state.selected.filter((g) => g !== gameId);
    else state.selected = GAME_ORDER.filter((g) => g === gameId || state.selected.includes(g));
    if (GAME_ORDER.includes(gameId)) state.gameId = gameId;
    broadcast();
  }

  // „Nasumično 5“: po jedna igra iz svake vrste + još jedna, pa da bude raznovrsno.
  function pickRandom5() {
    const kinds = [...new Set(GAME_ORDER.map((g) => KIND[g]))];
    const picked = kinds.map((k) => shuffle(GAME_ORDER.filter((g) => KIND[g] === k))[0]);
    const rest = shuffle(GAME_ORDER.filter((g) => !picked.includes(g)));
    return GAME_ORDER.filter((g) => [...picked, rest[0]].includes(g));
  }

  // „Žurka od N min“: nasumične igre dok ne popune ~N minuta (sa pravilima i pauzom između igara).
  // n = broj igrača (igre za koje ih nema dovoljno se ne biraju), avoid = igre koje su već igrane.
  function pickMinutes(limit, n = null, avoid = []) {
    const pool = POOL.filter((g) => n == null || n >= minFor(g));
    const fresh = pool.filter((g) => !avoid.includes(g));
    const from = fresh.length >= 3 ? fresh : pool;
    // Prvo po jedna igra iz svake vrste (pokret, brzina, blef, društvo), pa dopuna do vremena.
    const first = shuffle([...new Set(from.map((g) => KIND[g]))]).map((kind) => shuffle(from.filter((g) => KIND[g] === kind))[0]);
    return fillMinutes([], limit, n, [...first, ...shuffle(from)]);
  }

  // Dopuni spisak igara do ~limit minuta (base ostaje ceo).
  function fillMinutes(base, limit, n = null, candidates = null) {
    const cost = (g) => (MINUTES[g] ?? 1.5) + GAME_GAP;
    const out = [...base];
    let total = out.reduce((sum, g) => sum + cost(g), 0);
    for (const g of candidates ?? shuffle(POOL.filter((x) => n == null || n >= minFor(x)))) {
      if (out.includes(g) || (out.length && total + cost(g) > limit)) continue;
      out.push(g);
      total += cost(g);
    }
    return GAME_ORDER.filter((g) => out.includes(g));
  }

  function spinWheel() {
    if (state.phase !== 'final' || !state.party?.done || (state.wheel && !state.wheel.done)) return;
    const players = ctx.activePlayers();
    if (!players.length) return;
    unlockAudio();
    ctx.clearTimers();
    // Na kraju žurke točak vrti onaj sa najmanje UKUPNIH poena.
    const byTotal = players.map((p) => ({ ...p, score: p.total ?? p.score }));
    state.wheel = makeSpin(byTotal, state.penalties.map((p) => p.text), (state.wheel?.seq ?? 0) + 1);
    broadcast();
    // Škljocanje koje usporava, pa otkrivanje.
    let t = 0;
    for (let i = 0; i < 34; i++) {
      t += 40 + i * i * 0.13;
      ctx.after(t / speed, () => sound('tick'));
    }
    ctx.after(SPIN_MS / speed, () => {
      state.wheel.done = true;
      sound('end');
      broadcast();
    });
  }

  function toLobby() {
    ctx.clearTimers();
    // Nova žurka sa podrazumevanim izborom: druge igre nego malopre.
    if (state.auto && state.party) state.selected = pickMinutes(PARTY_MIN, null, state.party.queue.slice(0, state.party.index + 1));
    state.wheel = null;
    state.party = null;
    state.phase = 'lobby';
    state.game = null;
    state.players = state.players.filter((p) => p.connected);
    broadcast();
  }

  // Izbacivanje iz sobe (samo u sobi, pre žurke): igrač i kazne koje je upisao nestaju,
  // a sa istog telefona ne može ponovo da uđe u ovu sobu (npr. zbog uvredljivog imena).
  function kick(id) {
    const p = ctx.player(id);
    if (state.phase !== 'lobby' || !p) return;
    banned.add(p.id);
    if (p.uid) banned.add(`u:${p.uid}`);
    net.send('kicked', {}, p.id, p.uid);
    state.players = state.players.filter((x) => x !== p);
    state.penalties = state.penalties.filter((x) => x.by !== p.id);
    delete state.voice[p.id];
    kickAsk = null;
    broadcast();
  }
  let kickAsk = null; // TV: za koga se pita „Izbaci?“
  let endAsk = false; // TV: pitanje „Završiti žurku?“

  // --- poruke od telefona ---------------------------------------------------
  // Napomena: imena poruka ovde (join, kick, ready, pick…) igre NE smeju da koriste za svoje poruke.
  net.on(({ type, payload: rawPayload, from, uid }) => {
    const payload = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};
    if (type === 'reconnected') { // veza glavnog ekrana se vratila — niko nije „otišao“ zbog nas
      for (const p of state.players) lastSeen.set(p.id, Date.now());
      return broadcast();
    }
    if (type === 'netfail') { netFailed = true; return render(); }
    // Id igrača bira telefon, a završava u HTML-u igara — prima se samo bezopasan oblik.
    if (typeof from !== 'string' || !PID_RE.test(from)) return;
    let player = ctx.player(from);
    // Preko Firebase-a svaka poruka nosi anonimni nalog pošiljaoca (proveren u pravilima baze).
    // Igrač je vezan za nalog kojim je ušao — poruke „u njegovo ime“ sa drugog naloga se odbacuju.
    // Izuzetak: ponovni ulazak dok je igrač bez veze (nov telefon / nova kartica), ali samo uz
    // tajni ključ (tok) koji je taj telefon dobio pri prvom ulasku i čuva ga uz id.
    if (uid !== undefined && player) {
      if (!player.uid) player.uid = uid;
      else if (player.uid !== uid) {
        if (type === 'join' && !player.connected && player.tok && payload.tok === player.tok) player.uid = uid;
        else return;
      }
    }
    lastSeen.set(from, Date.now());

    switch (type) {
      case 'join': {
        if (banned.has(from) || (uid && banned.has(`u:${uid}`))) return net.send('kicked', {}, from, uid);
        // Telefon sa starom (keširanom) verzijom igre: neka osveži stranicu.
        if (payload.v !== PROTO) return net.send('version', { v: PROTO }, from, uid);
        const name = clean(String(payload.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 14)) || L('Igrač', 'Player');
        let avatar = AVATARS.includes(payload.avatar) ? payload.avatar : AVATARS[0];
        // Isti lik ne sme dvaput u sobi — na TV-u se igrači prepoznaju po liku.
        const taken = new Set(state.players.filter((p) => p.id !== from).map((p) => p.avatar));
        if (taken.has(avatar)) avatar = shuffle(AVATARS.filter((a) => !taken.has(a)))[0] ?? avatar;
        if (!player) {
          if (state.players.length >= MAX_PLAYERS) return net.send('full', {}, from, uid);
          // Kad žurka krene, novi igrači ne mogu da uđu (ko je već unutra može da se vrati).
          if (state.phase !== 'lobby') return net.send('started', {}, from, uid);
          player = { id: from, name, avatar, score: 0, total: 0, connected: true, uid };
          state.players.push(player);
          sound('join');
        }
        if (!player.tok && typeof payload.tok === 'string' && /^[A-Za-z0-9]{8,40}$/.test(payload.tok)) player.tok = payload.tok;
        player.nb = payload.nb === 1; // nb = telefon sve crta sam (ne treba mu „tabla“, vidi broadcast)
        // Lokalno (probe) tabla ide svima zajedno, pa se posle (ponovnog) ulaska pošalje opet.
        if (net.kind === 'local') lastBoard = null;
        // Usred žurke se ime i lik ne menjaju (povratak posle osvežavanja ne sme da preimenuje igrača).
        if (state.phase === 'lobby') Object.assign(player, { name, avatar });
        player.connected = true;
        // 🤖 „Probaj sam“: nema čekanja u sobi — žurka kreće čim igrač uđe.
        if (solo && state.phase === 'lobby') { startParty(); if (state.phase !== 'lobby') return undefined; }
        return broadcast();
      }
      case 'ping':
        if (player && !player.connected) { player.connected = true; broadcast(); }
        return;
      case 'leave':
        if (!player) return;
        if (state.phase === 'lobby') state.players = state.players.filter((p) => p !== player);
        else player.connected = false;
        return broadcast();
      case 'start':
        if (from === state.vip) startParty();
        return;
      case 'next':
        if (from === state.vip) nextGame();
        return;
      case 'skip':
        if (from === state.vip) skipGame();
        return;
      case 'end':
        if (from === state.vip) endEarly();
        return;
      case 'more':
        if (from === state.vip) moreRounds();
        return;
      // 🎙️ Glas: ko je uključio, i prosleđivanje „upoznavanja“ telefona (WebRTC) do onog kome je namenjeno.
      case 'voice':
        if (!player) return;
        state.voice[from] = !!payload.on;
        return broadcast();
      case 'rtc':
        if (player && typeof payload.to === 'string' && ctx.player(payload.to)) net.send('rtc', { ...payload, from }, payload.to);
        return;
      case 'ready':
        if (player) { sound('ready'); markReady(from); }
        return;
      case 'go':
        if (from === state.vip) openGate();
        return;
      case 'resume':
        if (from === state.vip) resumeParty();
        return;
      case 'lobby':
        if (from === state.vip && state.phase === 'final' && state.party?.done) toLobby();
        return;
      case 'pick':
        if (from === state.vip && state.phase === 'lobby') pickGame(payload.game);
        return;
      case 'spin':
        if (from === state.vip && !solo) spinWheel();
        return;
      case 'kick':
        if (from === state.vip && payload.id !== from) kick(payload.id);
        return;
      // Navijanje: ko trenutno ne igra (ispao, čeka) šalje emoji koji proleti preko table.
      case 'react': {
        const e = String(payload.e ?? '');
        if (!player || !REACTS.includes(e) || state.phase !== 'game') return;
        const now = Date.now();
        if (now - (player.reactAt ?? 0) < 700) return;
        player.reactAt = now;
        reactSeq += 1;
        state.reacts = [...state.reacts.filter((r) => now - r.at < 3000).slice(-11), { seq: reactSeq, e, by: from, at: now, x: Math.round(8 + Math.random() * 84) }];
        return broadcast();
      }
      // Da li telefon ima senzor pokreta (igre sa pokretom preskaču one bez njega).
      case 'sensor':
        if (player && typeof payload.ok === 'boolean') player.sensor = payload.ok ? 'ok' : 'none';
        return;
      case 'penalty': {
        const text = clean(String(payload.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80));
        if (!player || text.length < 3 || state.penalties.length >= MAX_PENALTIES) return;
        if (state.penalties.some((p) => p.text.toLowerCase() === text.toLowerCase())) return;
        state.penalties.push({ text, by: from });
        return broadcast();
      }
      default:
        if (state.phase === 'game' && player) GAMES[state.gameId].onMessage(ctx, from, type, payload);
    }
  });

  // Ko se nije javio 7 sekundi, smatramo da je otišao.
  let lastCheck = Date.now();
  setInterval(() => {
    // Ako je ovaj uređaj bio „zamrznut“ (zaključan ekran, druga aplikacija), ne krivimo igrače.
    const frozen = Date.now() - lastCheck > 6000;
    lastCheck = Date.now();
    if (frozen) { for (const p of state.players) lastSeen.set(p.id, Date.now()); return; }
    let changed = false;
    for (const p of state.players) {
      if (p.bot) continue;
      if (p.connected && Date.now() - (lastSeen.get(p.id) ?? 0) > 7000) {
        p.connected = false;
        changed = true;
      }
    }
    if (changed) broadcast();
  }, 2000);

  // Stvarno zatvaranje stranice briše sobu (zaključan ekran ili druga aplikacija to ne okidaju).
  // Osvežavanje i zatvaranje izgledaju isto, pa se soba NE briše: telefoni vide „Čekamo domaćina…“,
  // a osvežena stranica preuzima istu sobu (vidi save/restore). Stara soba se briše kad se napravi nova.
  window.addEventListener('pagehide', (event) => { if (!event.persisted) { save(true); net.send('away'); } });

  // --- dugmad na glavnom ekranu ---------------------------------------------
  app.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'start') startParty();
    if (action === 'next') nextGame();
    if (action === 'skip') skipGame();
    if (action === 'end-ask') { endAsk = true; render(); }
    if (action === 'end-no') { endAsk = false; render(); }
    if (action === 'end') { endAsk = false; endEarly(); }
    if (action === 'more') moreRounds();
    if (action === 'go') openGate();
    if (action === 'resume') resumeParty();
    if (action === 'music') { setMusicMuted(!musicMuted()); render(); }
    if (action === 'pick') pickGame(event.target.closest('[data-game]')?.dataset.game);
    if (action === 'lobby' && state.party?.done) toLobby();
    if (action === 'spin') spinWheel();
    if (action === 'open-player') window.open(url, '_blank');
    if (action === 'kick-ask') { kickAsk = event.target.closest('[data-id]')?.dataset.id ?? null; render(); }
    if (action === 'kick-no') { kickAsk = null; render(); }
    if (action === 'kick') kick(event.target.closest('[data-id]')?.dataset.id);
    if (action === 'retry') location.reload();
  });

  // --- zvuk -----------------------------------------------------------------
  // Sa TV-om zvuk pušta glavni ekran. Online (bez TV-a) zvuk ide uz stanje (`sfx`),
  // pa ga pušta svaki telefon.
  let sfxSeq = 0;
  let sfxFlush = null;
  // opts.tvLate: zvuk koji je znak za reakciju (SAD!, PUC!) — na TV-u kasni, da telefon bude prvi.
  // Zvuci idu posebno (mala poruka), skupljeni za 30 ms — ne šalje se celo stanje zbog svakog „klik“.
  let sfxList = [];
  function sound(kind, opts = {}) {
    if (!online) {
      if (opts.tvLate) return void timers.push(setTimeout(() => play(kind, opts), TV_LATE * speed));
      return play(kind, opts);
    }
    sfxSeq += 1;
    sfxList = [...sfxList.filter((s) => sfxSeq - s.seq < 8), { seq: sfxSeq, kind, opts }];
    sfxFlush ??= setTimeout(() => {
      sfxFlush = null;
      net.send('sfx', { list: sfxList });
      // Ako je igra uz zvuk nešto promenila a nije poslala stanje — pošalji ga (samo ako se promenilo).
      broadcast({ ifChanged: true });
    }, 30);
    return undefined;
  }

  function unlockAudio() { if (!online) unlock(); }

  // Browser pušta zvuk tek posle klika na stranicu glavnog ekrana.
  if (!online) {
    const wake = () => {
      const before = isRunning();
      unlock();
      if (!before && state.phase === 'lobby') setTimeout(() => render(), 50);
    };
    document.addEventListener('pointerdown', wake, true);
    document.addEventListener('click', wake, true);
    document.addEventListener('keydown', wake, true);
  }

  function syncMusic() {
    if (online) return;
    if (state.phase === 'lobby') startMusic();
    else stopMusic();
  }

  // --- prikaz ---------------------------------------------------------------
  function reactsHtml() {
    const now = Date.now();
    const fresh = state.reacts.filter((r) => now - r.at < 3000);
    if (!fresh.length) return '<div class="reacts"></div>';
    return `<div class="reacts">${fresh.map((r) => `<span class="react" data-key="r${r.seq}" style="--x:${r.x}%">${r.e}<small>${esc(ctx.player(r.by)?.name ?? '')}</small></span>`).join('')}</div>`;
  }

  function renderResume() {
    const party = state.party;
    const game = GAMES[party.queue[party.index + (state.resumeNext ? 1 : 0)]]?.meta;
    const back = ctx.activePlayers();
    return `
      <section class="final resume">
        <h1>🔄 ${L('Žurka se nastavlja!', 'The party continues!')}</h1>
        <p class="muted">${L('Ekran se osvežio — bodovi za žurku su sačuvani.', 'The screen reloaded — party points are saved.')}</p>
        <ul class="player-row">${state.players.map((p) => `<li class="player-chip ${p.connected ? '' : 'away'}"><span class="avatar">${p.avatar}</span><span class="name">${esc(p.name)}</span><span>${p.connected ? '✅' : '⏳'}</span></li>`).join('')}</ul>
        ${game ? `<p>${L('Sledeća', 'Next')}: <b>${game.emoji} ${game.name}</b></p>` : ''}
        <button class="btn primary big" data-action="resume" ${back.length < MIN_PLAYERS ? 'disabled' : ''}>${back.length < MIN_PLAYERS ? L('Čekamo igrače…', 'Waiting for players…') : L('Nastavi ▶', 'Continue ▶')}</button>
      </section>`;
  }

  function boardHtml() {
    if (state.phase === 'lobby') return renderLobby();
    if (state.phase === 'resume') return `<div class="stage" data-key="resume">${renderResume()}</div>`;
    // „Scena“ sa ključem: kad se promeni korak igre, ceo ekran se pravi nov,
    // pa ulazne animacije krenu ispočetka (vidi morph u ui.js).
    if (state.phase === 'game') {
      const g = state.game;
      const step = String(g?.step ?? '').replace(/[^\w-]/g, '');
      // Traka „Spreman“ i ⏭ idu PRE scene: tako ostaju isti elementi kad se scena zameni novom.
      return (online ? '' : `<button class="btn skip-tv" data-action="skip">⏭ ${L('Preskoči igru', 'Skip game')}</button>`) + readyStrip()
        + `<div class="stage" data-key="g:${state.gameId}:${g?.nonce ?? ''}:${step}" data-game="${state.gameId}" data-step="${step}" style="--burst:${burstOf(state.gameId)}">${GAMES[state.gameId].renderHost(ctx)}</div>`
        + reactsHtml();
    }
    const party = state.party;
    return `<div class="stage" data-key="f:${party?.index ?? 0}:${party?.done ? 'end' : 'next'}:${state.wheel ? 'wheel' : ''}" data-step="final">${renderFinal()}</div>`;
  }

  function readyStrip() {
    const gate = state.gate;
    if (!gate) return '';
    const party = state.party;
    const pos = party?.of > 1 ? `<b class="party-pos">${L('Igra', 'Game')} ${party.pos}/${party.of}</b> ` : '';
    const finale = pos + (party?.finale ? `<b class="finale-tag">🏆 ${L('FINALE · duplo bodova', 'FINAL · double points')}</b> ` : '');
    if (gate.open) return `<div class="ready-strip go">${finale}${L('Kreće!', "Let's go!")} 🚀</div>${count321(speed)}`;
    const players = ctx.activePlayers();
    const count = players.filter((p) => gate.ready[p.id]).length;
    return `
      <div class="ready-strip">
        <span>${finale}${L('Pročitajte pravila i stisnite <b>Spreman</b> na telefonu', 'Read the rules and tap <b>Ready</b> on your phone')} · ${count}/${players.length}</span>
        <span class="ready-chips">${players.map((p) => `<span class="${gate.ready[p.id] ? 'ok' : ''}">${p.avatar} ${gate.ready[p.id] ? '✅' : '⏳'}</span>`).join('')}</span>
        <button class="btn" data-action="go">${L('Kreni odmah', 'Start now')} ▶</button>
      </div>`;
  }

  let netFailed = false;
  function render() {
    // Online soba: glavni ekran je nevidljiv (tablu crtaju telefoni), pa nema šta da se crta.
    if (online) return;
    if (netFailed) {
      morph(app, `<section class="home-card net-fail"><h1 class="logo">Ludnica<span>!</span></h1><p class="tagline">📡 ${L('Nema veze', 'No connection')}</p><p class="home-sub">${L('Ne možemo da dođemo do servera igre. Proveri internet pa pokušaj ponovo.', "We can't reach the game server. Check your internet and try again.")}</p><button class="btn primary big" data-action="retry">${L('Pokušaj ponovo', 'Try again')}</button></section>`);
      return;
    }
    morph(app, boardHtml());
    syncMusic();
    if (state.phase === 'final' && state.wheel && !online) animateWheel();
  }

  function renderLobby() {
    const active = ctx.activePlayers().length;
    const slots = state.players.map((p) => {
      const isNew = !shown.has(p.id);
      shown.add(p.id);
      const asking = kickAsk === p.id;
      return `
      <li class="player-chip ${p.connected ? '' : 'away'} ${isNew ? 'pop' : ''} ${asking ? 'kick-asking' : ''}" data-id="${esc(p.id)}">
        <span class="avatar">${p.avatar}</span>
        <span class="name">${esc(p.name)}</span>
        ${p.id === state.vip ? `<span class="tag">👑 ${L('bira', 'picks')}</span>` : ''}
        ${asking
          ? `<span class="kick-confirm">${L('Izbaci?', 'Remove?')} <button class="chip-btn" data-action="kick">${L('Da', 'Yes')}</button><button class="chip-btn" data-action="kick-no">${L('Ne', 'No')}</button></span>`
          : `<button class="kick-btn" data-action="kick-ask" aria-label="${esc(L(`Izbaci: ${p.name}`, `Remove: ${p.name}`))}">✕</button>`}
      </li>`;
    }).join('');
    const empty = Array.from({ length: Math.max(0, 4 - state.players.length) }, () => `<li class="player-chip ghost"><span class="avatar">?</span><span class="name">${L('čeka se…', 'waiting…')}</span></li>`).join('');

    return `
      <section class="lobby">
        <div class="lobby-join">
          <h1 class="logo small">Ludnica<span>!</span></h1>
          <p class="hint">${L('Uđi telefonom: skeniraj kod ili otvori sajt i upiši šifru', 'Join with your phone: scan the code or open the site and enter the code')}</p>
          <div class="room-code" aria-label="${L('Šifra sobe', 'Room code')}">${code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
          <div class="qr">${qr}</div>
          <p class="local-note">
            ${NET_MODE === 'local'
              ? `${L('Lokalni režim: igrači ulaze iz <b>istog browsera</b> (Firebase još nije podešen).', 'Local mode: players join from the <b>same browser</b> (Firebase not set up).')}<br>`
              : `<span class="join-url">${esc(url.replace(/^https?:\/\//, ''))}</span><br>`}
            ${isNative() ? '' : `<button class="link" data-action="open-player">➕ ${L('Otvori igrača u novoj kartici', 'Open a player in a new tab')}</button>`}
          </p>
        </div>

        <div class="lobby-players">
          <h2>${L('Igrači', 'Players')} <small>${state.players.length}/${MAX_PLAYERS}</small></h2>
          <ul class="player-grid">${slots}${empty}</ul>

          <h2 class="games-title">${L('Igre', 'Games')} <small class="muted">${only ? '' : L(`— izabrano ${state.selected.length}/${GAME_ORDER.length} · oko ${estMinutes(state.selected)} min · redosled je nasumičan 🎲`, `— ${state.selected.length}/${GAME_ORDER.length} picked · about ${estMinutes(state.selected)} min · random order 🎲`)}</small></h2>
          ${only ? '' : `<div class="quick-picks">
            <button class="btn" data-action="pick" data-game="min10">⏱️ 10 min</button>
            <button class="btn" data-action="pick" data-game="min20">⏱️ 20 min</button>
            <button class="btn" data-action="pick" data-game="min40">⏱️ 40 min</button>
            <button class="btn" data-action="pick" data-game="all">✅ ${L('Sve', 'All')}</button>
            <button class="btn" data-action="pick" data-game="blitz">⚡ ${L('Samo blic', 'Quick only')}</button>
            <button class="btn" data-action="pick" data-game="none">${L('Ništa', 'None')}</button>
          </div>`}
          <div class="game-cards compact">
            ${GAME_ORDER.map((gid, i) => {
              const meta = metaOf(gid);
              const on = state.selected.includes(gid);
              const few = active < (meta.min ?? MIN_PLAYERS);
              return `
                <button class="game-card ${on ? 'selected' : ''} ${few ? 'few' : ''}" style="--i:${i}" data-action="pick" data-game="${gid}" aria-pressed="${on}">
                  <span class="check">${on ? '☑' : '☐'}</span>
                  <span class="game-badge">${meta.emoji} ${meta.name}</span>
                  ${meta.min ? `<span class="min">${meta.min}+</span>` : ''}
                </button>`;
            }).join('')}
          </div>

          <p class="sound-line">${online ? '' : !isRunning()
            ? `<span class="sound-hint">🔇 ${L('Klikni bilo gde na ovom ekranu da uključiš zvuk i muziku', 'Click anywhere on this screen to turn on sound and music')}</span>`
            : `<button class="btn" data-action="music">${musicMuted() ? `🎵 ${L('Uključi muziku', 'Music on')}` : `🔇 ${L('Isključi muziku', 'Music off')}`}</button>`}</p>
          <p class="muted penalty-count">🎡 ${L(`Kazni za točak: <b>${state.penalties.length}</b> od društva + ${defaultPenalties().length} podrazumevanih · upisuju se sa telefona`, `Wheel forfeits: <b>${state.penalties.length}</b> from the group + ${defaultPenalties().length} built-in · add them from your phone`)}</p>

          <button class="btn primary big start-btn" data-action="start" ${active < MIN_PLAYERS || !state.selected.length ? 'disabled' : ''}>
            ${active < MIN_PLAYERS ? L(`Treba bar ${MIN_PLAYERS} igrača`, `Need at least ${MIN_PLAYERS} players`) : !state.selected.length ? L('Izaberi bar jednu igru', 'Pick at least one game') : only ? L('Počni igru ▶', 'Start game ▶') : L(`Počni žurku ▶ <small>(${state.selected.length} ${gamesWord(state.selected.length)} · oko ${estMinutes(state.selected)} min)</small>`, `Start the party ▶ <small>(${state.selected.length} ${gamesWord(state.selected.length)} · about ${estMinutes(state.selected)} min)</small>`)}
          </button>
        </div>
      </section>`;
  }

  function podiumHtml(ranked, key, crown = false) {
    const podium = [ranked[1], ranked[0], ranked[2]].filter(Boolean);
    const rest = ranked.slice(3);
    return `
      <div class="podium">
        ${podium.map((p) => {
          const place = ranked.filter((o) => (o[key] ?? 0) > (p[key] ?? 0)).length + 1; // nerešeno = isto mesto
          return `
            <div class="podium-spot place-${place}">
              <span class="avatar">${place === 1 ? '<i class="rays" aria-hidden="true"></i>' : ''}${place === 1 && crown ? `<i class="crown">${crownArt()}</i>` : ''}${p.avatar}</span>
              <span class="name">${esc(p.name)}</span>
              <span class="score">${p[key] ?? 0} p${key === 'score' && p.gain ? ` <em class="gain">+${p.gain}</em>` : ''}</span>
              <div class="block">${place}</div>
            </div>`;
        }).join('')}
      </div>
      ${rest.length ? `<ol class="rest">${rest.map((p, i) => `<li style="--i:${i}"><span class="pl">${ranked.filter((o) => (o[key] ?? 0) > (p[key] ?? 0)).length + 1}.</span> ${p.avatar} ${esc(p.name)} <b>${p[key] ?? 0} p</b>${key === 'score' && p.gain ? ` <em class="gain">+${p.gain}</em>` : ''}</li>`).join('')}</ol>` : ''}`;
  }

  function renderFinal() {
    const party = state.party;
    if (state.wheel) {
      return `
        ${renderWheelHost(state.wheel, ctx.player)}
        <div class="actions wheel-actions ${state.wheel.done ? '' : 'hidden'}">
          <button class="btn primary big" data-action="more">▶ ${L(`Još jedna runda <small>(~${MORE_MIN} min)</small>`, `One more round <small>(~${MORE_MIN} min)</small>`)}</button>
          <button class="btn big" data-action="lobby">${L('Nova žurka', 'New party')} 🎉</button>
        </div>`;
    }

    // Kraj cele žurke: ukupni poeni.
    if (party.done) {
      // Žurka od jedne igre: pokaži poene iz te igre (bodovi za žurku su samo mesto).
      const single = party.queue.length === 1;
      const key = single ? 'score' : 'total';
      const played = Math.max(1, party.played ?? party.index + 1);
      const ranked = [...state.players].sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0));
      return `
        <section class="final party-end">
          ${confetti(36)}${fireworks()}
          <h1>🎉 ${L('Kraj žurke!', 'Party over!')}</h1>
          <p class="muted">${single ? `${GAMES[state.gameId].meta.emoji} ${GAMES[state.gameId].meta.name}` : L(`Ukupno posle ${played} ${played === 1 ? 'igre' : gamesWord(played)}`, `Total after ${played} ${played === 1 ? 'game' : 'games'}`)}</p>
          ${podiumHtml(ranked, key, true)}
          <div class="actions">
            <button class="btn primary big" data-action="spin">🎡 ${L('Točak kazne za poslednjeg', 'Forfeit wheel for last place')}</button>
            <button class="btn big" data-action="more">▶ ${L(`Još jedna runda <small>(~${MORE_MIN} min)</small>`, `One more round <small>(~${MORE_MIN} min)</small>`)}</button>
            <button class="btn big" data-action="lobby">${L('Nova žurka', 'New party')} 🎉</button>
          </div>
        </section>`;
    }

    // Kraj jedne igre: poeni u igri + ukupno, pa sledeća igra sama kreće.
    const game = GAMES[state.gameId].meta;
    const next = GAMES[party.next].meta;
    const ranked = [...state.players].sort((a, b) => b.score - a.score);
    const totals = [...state.players].sort((a, b) => (b.total ?? 0) - (a.total ?? 0));
    return `
      <section class="final party-final">
        <h1>${game.emoji} ${game.name} — ${party.skipped ? L('preskočeno', 'skipped') : L('gotovo!', 'done!')}</h1>
        ${party.skipped ? `<p class="muted">${L('Preskočena igra ne nosi bodove za žurku.', 'A skipped game gives no party points.')}</p>` : party.finale ? `<p class="muted">🏆 ${L('Finale — bodovi za žurku duplo!', 'Final — double party points!')}</p>` : ''}
        <div class="final-split">
          <div>${podiumHtml(ranked, 'score')}</div>
          <div class="totals">
            <h2>${L('Žurka', 'Party')} <small>${L('posle igre', 'after game')} ${party.pos ?? party.index + 1}/${party.of ?? party.queue.length}</small></h2>
            <p class="muted small">${L('Za žurku: 1. mesto 10 · 2. 7 · 3. 5 · 4. 4 … · finale duplo', 'Party points: 1st 10 · 2nd 7 · 3rd 5 · 4th 4 … · final doubles')}</p>
            <ol>${totals.map((p, i) => `<li style="--i:${i}">${p.avatar} ${esc(p.name)} <b class="count-up" style="--from:${(p.total ?? 0) - (p.gain ?? 0)}; --to:${p.total ?? 0}"><span>${p.total ?? 0}</span></b>${p.gain ? `<em class="gain-fly">+${p.gain}</em>` : ''}</li>`).join('')}</ol>
          </div>
        </div>
        <div class="next-up">
          <span>${L('Sledeća', 'Next')}: <b>${next.emoji} ${next.name}</b></span>
          <div class="countdown"><div style="animation-duration:${NEXT_IN * speed}ms"></div></div>
          <button class="btn primary" data-action="next">${L('Dalje', 'Next')} ▶</button>
          ${endAsk
            ? `<span class="end-ask">${L('Završiti žurku?', 'End the party?')} <button class="btn primary" data-action="end">🏁 ${L('Da', 'Yes')}</button> <button class="btn" data-action="end-no">${L('Ne', 'No')}</button></span>`
            : `<button class="btn end-btn" data-action="end-ask">🏁 ${L('Završi žurku', 'End the party')}</button>`}
        </div>
      </section>`;
  }

  // Ekran koji vodi igru ne sme da se ugasi (laptop/TV bi inače zatamnio ekran usred žurke).
  let wakeLock = null;
  const keepAwake = async () => {
    try {
      if (!wakeLock && navigator.wakeLock && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch { /* nije podržano */ }
  };
  // TV sa kauča: ekran je napravljen za 1280×720 — na većem ekranu (1080p, 4K) sve se srazmerno uveća.
  const fitTv = () => {
    const z = Math.max(1, Math.min(innerWidth / 1280, innerHeight / 720, 2.4));
    document.documentElement.style.setProperty('--tvz', z.toFixed(3));
  };
  if (!online) { fitTv(); window.addEventListener('resize', fitTv); }

  if (!online) {
    keepAwake();
    document.addEventListener('visibilitychange', keepAwake);
    document.addEventListener('pointerdown', keepAwake, { once: true });
  }

  // Zatvaranje ovog ekrana briše sobu svima — pitaj pre nego što se slučajno zatvori.
  window.addEventListener('beforeunload', (event) => {
    if (state.players.some((p) => p.connected)) { event.preventDefault(); event.returnValue = ''; }
  });

  render();
  return code;
}
