// 🤠 Dvoboj
// Dva revolveraša drže telefon spušten niz telo (cev ka podu). Znake (lažne i pravi „PUC!“)
// svira SAM telefon revolveraša čim ih dobije; TV ih pokazuje i svira ~0,7 s kasnije, da onaj
// sa bržim internetom ne bude u prednosti. Ko se trgne pre PUC!, gubi. Ostali se klade.
//
// Telefon meri nagib uzdužne ose telefona (deviceorientation beta, ili gravitacija iz motion.js):
// u futroli = vrh telefona jasno ka podu (≤ −50°), izvučen = otprilike vodoravno ili više (≥ −10°).
// U dvoboj ulaze samo telefoni sa senzorima; ako ih nema bar dva, igra se preskače.
// Svaki dvoboj je drugačiji: broj, reči, boje i ZVUCI lažnjaka i dužina čekanja su nasumični,
// a preokreti menjaju pravila (brzo izvlačenje, dugo čekanje, trostruki dvoboj, kapisle, velika opklada, pucaj u nebo).
import { esc, shuffle } from '../ui.js';
import { L, byLang } from '../i18n.js';
import { phoneCue, pickTwists, randPick, reactBar, twistBadge } from './common.js';
import { handlePerm, motion, permButton } from './motion.js';
import { signalStack } from './reflex.js';
import { bits, burst, rays } from '../art/a-fx.js';
import { cactusArt, hatArt, revolverArt, tumbleArt } from '../art/duel.js';

export const meta = {
  id: 'duel',
  get name() { return L('Dvoboj', 'Duel'); },
  emoji: '🤠',
  get rules() {
    return L('Dvoje drže telefon spušten niz telo. Na <b>PUC!</b> ko prvi podigne telefon — pobeđuje. Trgneš se na lažni signal? <b>Gubiš.</b> Ostali se klade.',
      'Two players hold their phones down at their side. On <b>BANG!</b> the first to raise their phone wins. Flinch at a fake signal? <b>You lose.</b> Everyone else places bets.');
  },
};

// 🌀 Preokreti (prvi je klasika). `min` = najmanje revolveraša sa senzorom.
const POOL = [
  { id: 'classic', weight: 2, emoji: '🤠', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'quick', emoji: '⚡', get name() { return L('Brzo izvlačenje', 'Quick draw'); }, get hint() { return L('Bez lažnjaka — PUC! stiže za tren', 'No fakes — BANG! comes in a blink'); } },
  { id: 'long', emoji: '🌵', get name() { return L('Dugo čekanje', 'Long standoff'); }, get hint() { return L('Dugo, dugo… i mnogo lažnjaka', 'A long, long wait… and lots of fakes'); } },
  { id: 'triple', min: 3, emoji: '🔫🔫🔫', get name() { return L('Trostruki dvoboj', 'Three-way duel'); }, get hint() { return L('Troje odjednom: najbrži +3, drugi +1', 'Three at once: fastest +3, second +1'); } },
  { id: 'cap', emoji: '🧨', get name() { return L('Kapisle', 'Cap gun'); }, get hint() { return L('Mnogo škljocanja — pravi PUC! je samo duboki pucanj', 'Lots of clicking — only the deep BANG! is real'); } },
  { id: 'jackpot', emoji: '💰', get name() { return L('Velika opklada', 'Big bet'); }, get hint() { return L('Tačna opklada vredi +2', 'A right bet is worth +2'); } },
  { id: 'high', emoji: '☝️', get name() { return L('Pucaj u nebo', 'Shoot the sky'); }, get hint() { return L('Na PUC! podigni telefon VISOKO — vrh ka plafonu', 'On BANG! raise your phone HIGH — top to the ceiling'); } },
];
const twistOf = (g) => POOL.find((t) => t.id === g.twist) ?? POOL[0];

const WIN = 3;
const SECOND = 1; // trostruki dvoboj: drugi najbrži
const BET = 1;
const BIG_BET = 2;
const goWord = () => L('PUC!', 'BANG!');
const GO = () => ({ word: goWord(), color: 'red' });
// Lažnjaci su namerno sasvim druge reči — ništa što liči na „PUC“. Boja i zvuk se biraju nasumično.
const FAKE_WORDS = () => byLang({
  sr: ['ČEKAJ…', 'PIVO!', 'MAČKA!', 'NE JOŠ!', 'BURAZ!', 'KAFA!', 'PAZI…', 'MIRNO!', 'KONJ!', 'PRAŠINA', 'ŠERIF!', 'KAKTUS!', 'SALUN!', 'ZLATO!', 'TIŠINA…', 'VETAR', 'ORAO!', 'KOBRA!', 'ŠEŠIR!', 'MAMA!', 'PICA!', 'ČIZME!', 'BRKOVI!', 'JOŠ MALO…', 'DIŠI…', 'SAD? NE!', 'UŽINA!', 'BANANA!', 'KOKA!', 'SENO!', 'MUVA!', 'HM…'],
  en: ['WAIT…', 'BEER!', 'DUCK!', 'NOT YET!', 'PIZZA!', 'COFFEE!', 'STEADY…', 'FREEZE!', 'HORSE!', 'DUST', 'SHERIFF!', 'CACTUS!', 'SALOON!', 'GOLD!', 'SILENCE…', 'WIND', 'EAGLE!', 'COBRA!', 'HAT!', 'MOM!', 'BOOTS!', 'MUSTACHE!', 'ALMOST…', 'BREATHE…', 'NOW? NO!', 'SNACK!', 'BANANA!', 'CHICKEN!', 'HAY!', 'FLY!', 'HMM…', 'TACO!'],
});
const FAKE_COLORS = ['orange', 'blue', 'purple', 'pink', 'yellow', 'cyan', 'brown', 'green'];
const FAKE_SOUNDS = ['fake', 'tick', 'pass', 'count', 'join', 'ready', 'cash']; // nijedan ne liči na pucanj
const fakeLook = (snd = randPick(FAKE_SOUNDS)) => ({ word: randPick(FAKE_WORDS()), color: randPick(FAKE_COLORS), snd });
// Nagib uzdužne ose telefona (vrh telefona) u odnosu na vodoravno, u stepenima.
const HOLSTER_BELOW = -50; // jasno ka podu
const DRAWN_ABOVE = -10;   // otprilike vodoravno (ili više)
const SKY_ABOVE = 35;      // „Pucaj u nebo“: vrh telefona jasno ka plafonu
const VIBRATE = 120;       // ista vibracija za lažni i pravi znak
const SKIP_MS = 5000;
const MIN_MS = 80; // brže od ovoga niko ne reaguje

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------

// Ima senzor: telefon je javio (ping žurke ili poruka ove igre).
const hasSensor = (ctx, g, id) => ctx.player(id)?.sensor === 'ok' || Object.hasOwn(g._sensors ?? {}, id);
const shooters = (ctx, g) => ctx.activePlayers().map((p) => p.id).filter((id) => hasSensor(ctx, g, id));
// Sa 2–3 revolveraša 3 dvoboja; inače svako puca dvaput (onoliko dvoboja koliko ima revolveraša).
const duelsFor = (n) => (n <= 3 ? 3 : n);

export function start(ctx) {
  const ids = ctx.activePlayers().map((p) => p.id);
  ctx.state.game = {
    id: 'duel',
    nonce: Math.random().toString(36).slice(2, 7),
    step: 'intro',
    ids,
    n: 0,
    total: duelsFor(ids.filter((id) => ctx.player(id)?.sensor === 'ok').length || ids.length),
    count: Object.fromEntries(ids.map((id) => [id, 0])),
    last: [],
    duel: null,
    ready: {},
    signal: null,
    lastSig: null,
    seq: 0,
    draws: {},
    bets: {},
    result: null,
    twist: 'classic',
    drawAbove: DRAWN_ABOVE,
    _twists: pickTwists('duel', POOL, 12).map((t) => t.id),
    _sensors: {},
  };
  ctx.broadcast();
  ctx.after(8000, () => nextDuel(ctx));
}

// Biramo one koji su najmanje puta igrali, i ne isti par dvaput zaredom.
function choosePair(g, active, size = 2) {
  for (const id of active) g.count[id] ??= 0;
  const order = shuffle(active).sort((x, y) => g.count[x] - g.count[y]);
  if (size >= 3) return order.slice(0, 3);
  const [a] = order;
  const b = order.slice(1).find((id) => !(g.last.includes(a) && g.last.includes(id))) ?? order[1];
  return [a, b];
}
export const duelists = (g) => g.duel?.ids ?? [];

function nextDuel(ctx) {
  const g = ctx.state.game;
  const active = shooters(ctx, g);
  if (active.length < 2) {
    // Nema dovoljno telefona sa senzorima — ne glumimo dvoboje u kojima niko ne može da puca.
    // Pre prvog dvoboja: preskačemo igru. Posle — kraj igre (poeni ostaju).
    if (g.n === 0) return skip(ctx);
    return ctx.finish();
  }
  if (g.n === 0) g.total = duelsFor(active.length);
  g.n += 1;
  g.twist = g._twists[g.n - 1] ?? 'classic';
  if (g.twist === 'triple' && active.length < 3) g.twist = 'classic';
  g.drawAbove = g.twist === 'high' ? SKY_ABOVE : DRAWN_ABOVE;
  const ids = choosePair(g, active, g.twist === 'triple' ? 3 : 2);
  g.duel = { ids, a: ids[0], b: ids[1] };
  g.ids = ctx.activePlayers().map((p) => p.id);
  g.ready = Object.fromEntries(ids.map((id) => [id, false]));
  g.draws = {};
  g.bets = {};
  g._sigs = {};
  g.signal = null;
  g.lastSig = null;
  g.result = null;
  g.step = 'pair';
  g.pairAt = performance.now();
  ctx.broadcast();
  ctx.after(2000, () => maybeStandoff(ctx));
  ctx.after(15000, () => maybeStandoff(ctx, true)); // ne čekamo zauvek
}

function skip(ctx) {
  const g = ctx.state.game;
  g.step = 'skip';
  g.sensorCount = shooters(ctx, g).length;
  ctx.sound('out');
  ctx.broadcast();
  ctx.after(SKIP_MS, () => (ctx.skip ? ctx.skip() : ctx.finish()));
}

function maybeStandoff(ctx, force = false) {
  const g = ctx.state.game;
  if (g.step !== 'pair') return;
  const waited = (performance.now() - g.pairAt) / ctx.speed >= 2000;
  if (!force && !(waited && duelists(g).every((id) => g.ready[id]))) return;
  ctx.clearTimers();
  g.step = 'standoff';
  setSignal(ctx, 'wait');

  // Plan čekanja: broj lažnjaka, njihova dužina i razmaci su nasumični (i zavise od preokreta).
  let t = 0;
  let fakes;
  let gap = () => rand(800, 2000);
  let show = () => rand(600, 1100);
  let last = rand(700, 2800);
  if (g.twist === 'quick') { fakes = []; last = rand(450, 1400); }
  else if (g.twist === 'long') { fakes = Array.from({ length: randInt(2, 4) }, () => fakeLook()); gap = () => rand(1000, 2200); last = rand(1500, 3800); }
  else if (g.twist === 'cap') { fakes = Array.from({ length: randInt(2, 4) }, () => fakeLook('tick')); gap = () => rand(500, 1400); show = () => rand(350, 700); }
  else {
    const roll = Math.random();
    fakes = Array.from({ length: roll < 0.3 ? 0 : roll < 0.7 ? 1 : roll < 0.92 ? 2 : 3 }, () => fakeLook());
  }
  for (const fake of fakes) {
    t += gap();
    ctx.after(t, () => setSignal(ctx, 'fake', fake));
    t += show();
    ctx.after(t, () => setSignal(ctx, 'wait'));
  }
  t += last;
  ctx.after(t, () => {
    setSignal(ctx, 'go', GO());
    ctx.after(3000, () => resolve(ctx, g.n));
  });
}

// Zvuk znaka: telefon revolveraša ga svira sam (phoneCue), TV kasni (tvLate).
function setSignal(ctx, kind, look = {}) {
  const g = ctx.state.game;
  g.seq += 1;
  g.signal = { kind, seq: g.seq, ...look };
  // Domaćin pamti znakove dvoboja (vreme i reč) — da proveri šta telefon javi.
  g._sigs = { ...(g._sigs ?? {}), [g.seq]: { kind, at: performance.now(), word: look.word } };
  if (kind !== 'wait') {
    g.lastSig = g.signal;
    ctx.sound(kind === 'go' ? 'bang' : look.snd ?? 'fake', { tvLate: true });
    // „Kapisle“: škljoc-škljoc
    if (kind === 'fake' && look.snd === 'tick') ctx.after(110, () => ctx.sound('tick', { tvLate: true }));
  }
  ctx.broadcast();
}

const isDuelist = (g, id) => duelists(g).includes(id);

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (type === 'tilt-ok' && g && payload?.nonce === g.nonce) {
    g._sensors = { ...g._sensors, [from]: true };
    return;
  }
  if (!g || payload?.nonce !== g.nonce || payload.n !== g.n) return;

  if (type === 'pose' && g.step === 'pair' && isDuelist(g, from)) {
    g.ready[from] = !!payload.holstered;
    ctx.broadcast();
    maybeStandoff(ctx);
    return;
  }

  if (type === 'bet' && (g.step === 'pair' || (g.step === 'standoff' && g.signal?.kind !== 'go'))) {
    if (isDuelist(g, from) || !isDuelist(g, payload.on) || Object.hasOwn(g.bets, from)) return;
    g.bets[from] = payload.on;
    ctx.broadcast();
    return;
  }

  if (type === 'draw' && g.step === 'standoff' && isDuelist(g, from) && !(Object.hasOwn(g.draws, from))) {
    const still = () => duelists(g).filter((id) => !g.draws[id]?.early);
    if (payload.saw !== 'go' || g.signal?.kind !== 'go') {
      // Na TV ide samo reč koju je domaćin stvarno pokazao u ovom dvoboju.
      const seen = Object.hasOwn(g._sigs ?? {}, payload.seq) ? g._sigs[payload.seq] : g.signal?.kind === 'fake' ? g._sigs?.[g.signal.seq] : null;
      g.draws[from] = { early: payload.saw === 'fake' ? (seen?.kind === 'fake' ? String(seen.word || '').slice(0, 16) : L('lažnjak', 'a fake')) : 'prerano' };
      ctx.sound('out');
      // Dvoboj: odmah gotovo. Trostruki: ispada samo on — ostali i dalje čekaju PUC!
      if (still().length <= 1 || still().every((id) => Object.hasOwn(g.draws, id))) resolve(ctx, g.n);
      else ctx.broadcast();
      return;
    }
    // Vreme sa telefona: ne brže od ljudskog refleksa, ne duže nego što PUC! stvarno stoji (+1 s).
    const goAt = g._sigs?.[g.signal.seq]?.at ?? performance.now();
    const upTo = performance.now() - goAt + 1000;
    g.draws[from] = { ms: Math.round(Math.min(upTo, Math.max(MIN_MS, Number(payload.ms) || 0))) };
    if (still().every((id) => Object.hasOwn(g.draws, id))) resolve(ctx, g.n);
    else {
      ctx.broadcast();
      // Daj ostalima delić sekunde da im poruka stigne (telefoni mere sami, ne redosled poruka).
      if (!g.graceSet) { g.graceSet = true; ctx.after(1200, () => resolve(ctx, g.n)); }
    }
  }
}

function resolve(ctx, n) {
  const g = ctx.state.game;
  if (g.n !== n || g.step !== 'standoff') return;
  ctx.clearTimers();
  g.graceSet = false;
  const ids = duelists(g);
  // Ko se nije trgnuo, po brzini; ako niko nije pucao, a ostao je samo jedan „hladne glave“ — on pobeđuje.
  const calm = ids.filter((id) => !g.draws[id]?.early);
  const fired = calm.filter((id) => g.draws[id]?.ms != null).sort((x, y) => g.draws[x].ms - g.draws[y].ms);
  let winner = null;
  let reason = 'none';
  if (fired.length) {
    [winner] = fired;
    reason = calm.length < ids.length && fired.length === 1 && calm.length === 1 ? 'early' : 'faster';
  } else if (calm.length === 1 && ids.length > 1) {
    [winner] = calm;
    reason = 'early';
  }
  const second = ids.length > 2 && fired.length > 1 ? fired[1] : null;

  const betPts = g.twist === 'jackpot' ? BIG_BET : BET;
  const bettors = Object.entries(g.bets).filter(([, on]) => on === winner).map(([id]) => id);
  if (winner) ctx.player(winner).score += WIN;
  if (second && ctx.player(second)) ctx.player(second).score += SECOND;
  for (const id of bettors) { const p = ctx.player(id); if (p) p.score += betPts; }
  for (const id of ids) g.count[id] = (g.count[id] ?? 0) + 1;
  g.last = ids;

  g.result = { winner, second, loser: winner && ids.length === 2 ? ids.find((id) => id !== winner) : null, reason, bettors, betPts };
  g.step = 'result';
  g.signal = null;
  g.lastSig = null;
  ctx.sound(winner ? 'end' : 'out');
  ctx.broadcast();
  ctx.after(4500, () => (g.n < g.total ? nextDuel(ctx) : ctx.finish()));
}

// Ko je dobio dvoboj (jedna rečenica — za TV i za telefon u online sobi).
function verdict(g, P) {
  const r = g.result;
  const w = P(r?.winner);
  if (!w) return L('Niko nije pucao 🤷', 'Nobody fired 🤷');
  return r.reason === 'early' ? L(`${w.avatar} ${esc(w.name)} pobeđuje — protivnik se trgnuo! 💀`, `${w.avatar} ${esc(w.name)} wins — the opponent flinched! 💀`)
    : L(`${w.avatar} ${esc(w.name)} je brži/a! 🤠`, `${w.avatar} ${esc(w.name)} is quicker on the draw! 🤠`);
}

// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js) —
// revolveraši: vreme / prerano; ostali: na koga su se kladili.
export function roundNote(g, p, players) {
  const r = g.result;
  if (!r) return '';
  if (duelists(g).includes(p.id)) {
    const d = g.draws?.[p.id];
    const what = d?.early ? `💀 ${d.early === 'prerano' ? L('prerano', 'too early') : L(`pao/la na „${esc(d.early)}“`, `fell for “${esc(d.early)}”`)}`
      : d?.ms != null ? `🔫 ${d.ms} ms` : r.winner === p.id ? `😎 ${L('hladne glave', 'cool head')}` : `🤷 ${L('nije pucao/la', 'didn’t fire')}`;
    return `${r.winner === p.id ? '🏆 ' : ''}${what}`;
  }
  const bet = g.bets?.[p.id];
  if (!bet) return '';
  return `💰 → ${players.find((x) => x.id === bet)?.avatar ?? '?'} ${bet === r.winner ? '✅' : '❌'}`;
}

// Online soba (bez TV-a): ko gleda dvoboj prati ga na svom telefonu — ko je spreman, znak, ko je pucao.
function watchView(g, P) {
  const s = g.signal ?? { kind: 'wait' };
  const status = (pid) => {
    const d = g.draws?.[pid];
    if (g.step === 'pair') return g.ready?.[pid] ? `🔫 ${L('spreman', 'ready')}` : `⏳ ${L('sprema se', 'getting ready')}`;
    return d?.early ? `💀 ${L('ispao/la', 'out')}` : d?.ms != null ? `💨 ${L('pucao/la!', 'fired!')}` : '🤫';
  };
  const mid = g.step !== 'standoff' || s.kind === 'wait' ? '<b class="dw-vs">VS</b>' : `<b class="dw-vs dw-sig signal-${s.kind}">${esc(s.word)}</b>`;
  return `
    <div class="duel-watch">
      ${duelists(g).map((pid) => `<div class="dw-f ${g.draws?.[pid]?.early ? 'out' : ''}"><span class="av-wrap"><span class="avatar">${P(pid)?.avatar ?? '❔'}</span><span class="hat">${hatArt()}</span></span><b>${esc(P(pid)?.name ?? '?')}</b><small>${status(pid)}</small></div>`).join(mid)}
    </div>`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const P = (id) => ctx.player(id);

  if (g.step === 'intro') {
    return `
      <section class="game-intro">
        <div class="huge">${cactusArt({ hat: true })}</div>
        <h1>${meta.name}</h1>
        <p class="rules">${meta.rules}</p>
        <p class="muted">${L(`~${g.total} dvoboja · pobeda +${WIN} · tačna opklada +${BET} · svaki dvoboj je drugačiji 🌀<br>Igra se pomeranjem telefona — na iPhone-u dozvoli senzore.`, `~${g.total} duels · win +${WIN} · right bet +${BET} · every duel is different 🌀<br>You play by moving your phone — on iPhone, allow motion sensors.`)}</p>
      </section>`;
  }

  if (g.step === 'skip') {
    return `
      <section class="game-intro duel-skip">
        <div class="huge">${cactusArt()}</div>
        <h1>${L('Nema dvoboja 😢', 'No duel today 😢')}</h1>
        <p class="rules">${L(`Dvoboj traži senzore pokreta na bar dva telefona — imamo ${g.sensorCount}.`, `The duel needs motion sensors on at least two phones — we have ${g.sensorCount}.`)}</p>
        <p class="muted">${L('Na iPhone-u stisni „Uključi senzore“ sledeći put. Idemo dalje! ⏭', 'On iPhone, tap “Turn on motion sensors” next time. Moving on! ⏭')}</p>
      </section>`;
  }

  const ids = duelists(g);
  const label = `<div class="round-label">${L(`Dvoboj ${g.n}/${g.total}`, `Duel ${g.n}/${g.total}`)}</div>`;
  const betsOn = (id) => Object.values(g.bets).filter((on) => on === id).length;

  const fighter = (id, side) => {
    const p = P(id);
    const d = g.draws[id];
    let status = '';
    if (g.step === 'pair') status = g.ready[id] ? `<span class="ready yes">🔫 ${L('spreman', 'ready')}</span>` : `<span class="ready">⏳ ${L('spusti telefon', 'lower your phone')}</span>`;
    if (g.step === 'standoff') status = d?.ms != null ? `<span class="ready yes">💨 ${L('pucao/la!', 'fired!')}</span>` : '<span class="ready">🤫</span>';
    if (g.step === 'result') {
      const r = g.result;
      status = d?.early ? `<span class="ready no">💀 ${d.early === 'prerano' ? L('prerano', 'too early') : L(`pao/la na „${esc(d.early)}“`, `fell for “${esc(d.early)}”`)}</span>`
        : d?.ms != null ? `<span class="ready yes">${d.ms} ms</span>`
          : r.winner === id ? `<span class="ready yes">😎 ${L('hladne glave', 'cool head')}</span>` : '<span class="ready">—</span>';
      if (r.winner === id) status += '<span class="crown">🏆</span>';
      if (r.second === id) status += `<span class="ready yes">🥈 +${SECOND}</span>`;
    }
    if (g.step === 'standoff' && d?.early) status = `<span class="ready no">💀 ${L('ispao/la', 'out')}</span>`;
    const cls = g.step === 'result' ? (g.result.winner === id ? 'won' : g.result.second === id ? '' : g.result.winner ? 'lost' : '') : d?.early ? 'lost' : '';
    return `
      <div class="fighter ${side} ${cls}">
        <span class="av-wrap"><span class="avatar">${p?.avatar ?? '❔'}</span><span class="hat">${hatArt()}</span>${g.step === 'result' && g.result.winner === id && g.draws[id]?.ms != null ? `<span class="muzzle">${bits(6, { cls: 'muzzle-bits', arc: 70, from: 0, near: 1.5, far: 3 })}<b></b></span>` : ''}</span>
        <span class="name">${esc(p?.name ?? '?')}</span>
        ${status}
        ${betsOn(id) ? `<span class="bets">💰 ${betsOn(id)}</span>` : ''}
      </div>`;
  };

  let middle = '<div class="vs">VS</div>';
  if (g.step === 'standoff') {
    // Na TV-u znak kasni ~0,7 s (telefon revolveraša je uvek prvi).
    const s = g.signal ?? { kind: 'wait' };
    // Lažnjak iskoči kao stripovski oblačić, pravi znak kao eksplozija iz cevi („PUC!“).
    middle = signalStack(s, g.lastSig, (x) => (x.kind === 'go'
      ? `<div class="duel-signal signal-go bang">${rays(12, 'bang-rays')}${bits(10, { cls: 'bang-bits', near: 2, far: 4.4 })}${burst(x.word, { cls: 'bang' })}</div>`
      : `<div class="duel-signal signal-${x.kind} color-${x.color ?? 'none'} speech"><span>${esc(x.word)}</span></div>`),
    `<div class="duel-signal signal-wait color-none">${cactusArt()}</div>`);
  }
  if (g.step === 'result') {
    const r = g.result;
    middle = `<div class="duel-signal ${r.winner ? 'end-bang' : ''}">${r.winner ? burst(goWord(), { cls: 'bang' }) : '🤷'}</div>`;
  }

  let footer = '';
  if (g.step === 'pair') footer = `<p class="rules">${L('Telefon niz telo, cev ka podu 👇 · ostali: kladite se na telefonu!', 'Phone at your side, barrel to the floor 👇 · everyone else: bet on your phone!')}</p>`;
  const betPts = g.result?.betPts ?? (g.twist === 'jackpot' ? BIG_BET : BET);
  if (g.step === 'standoff') footer = `<p class="muted">${L('Tišina… ne mrdaj… 🤫', 'Quiet… don’t move… 🤫')}</p>`;
  if (g.step === 'result') {
    const r = g.result;
    const line = verdict(g, P);
    const bet = r.bettors.length
      ? `${L('Tačne opklade', 'Winning bets')} (+${betPts}): ${r.bettors.map((id) => `${P(id)?.avatar ?? ''} ${esc(P(id)?.name ?? '')}`).join(', ')}`
      : (Object.keys(g.bets).length ? L('Niko nije pogodio opkladu 😅', 'Nobody called it 😅') : '');
    footer = `<h1 class="duel-line">${line}</h1>${bet ? `<p class="muted">${bet}</p>` : ''}`;
  }

  const arena = ids.length > 2
    ? `<div class="arena three">${ids.map((id, i) => fighter(id, ['left', 'mid', 'right'][i])).join('')}<div class="arena-mid">${middle}</div>${g.step === 'standoff' ? tumbleArt() : ''}</div>`
    : `<div class="arena">${fighter(ids[0], 'left')}${middle}${fighter(ids[1], 'right')}${g.step === 'standoff' ? tumbleArt() : ''}</div>`;
  return `
    <section class="duel-live">
      ${label}
      ${twistBadge(twistOf(g), g.step === 'pair')}
      ${arena}
      ${footer}
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

let activePc = null;
let listening = false;

// Nagib vrha telefona: iz deviceorientation (beta) — brzo i bez kašnjenja; ako ga nema,
// iz gravitacije (motion.js). Oba daju isto: −90° = vrh ka podu, 0° = vodoravno, +90° = ka plafonu.
const pitchFromBeta = (beta) => (Math.asin(Math.sin((beta * Math.PI) / 180)) * 180) / Math.PI;
const pitchFromGravity = () => (Math.asin(Math.max(-1, Math.min(1, motion.gy / 9.81))) * 180) / Math.PI;
let tiltSeen = false;

function listen() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('deviceorientation', (event) => {
    if (event.beta == null) return;
    const first = !tiltSeen;
    tiltSeen = true;
    if (!activePc) return;
    if (first) { reportSensor(activePc); activePc.render(); }
    onPitch(activePc, pitchFromBeta(event.beta));
  });
  // Rezerva: telefon bez deviceorientation, ali sa gravitacijom.
  window.addEventListener('devicemotion', () => {
    if (!activePc || tiltSeen || !motion.gravOk) return;
    reportSensor(activePc);
    onPitch(activePc, pitchFromGravity());
  });
}
const sensorOk = () => tiltSeen || motion.ok;

// Javi glavnom ekranu da ovaj telefon ima senzore (samo takvi ulaze u dvoboj).
function reportSensor(pc) {
  const g = pc.state?.game;
  if (!sensorOk() || !g || g.id !== 'duel' || pc.local.sensorSent === g.nonce) return;
  pc.local.sensorSent = g.nonce;
  pc.send('tilt-ok', { nonce: g.nonce, n: g.n }); // ne „sensor“ — tu poruku hvata sama žurka
}

function onPitch(pc, pitch) {
  pc.local.pitch = pitch;
  const g = pc.state?.game;
  // „Pucaj u nebo“ traži jasno više od vodoravnog — samo za vreme dvoboja (u pripremi važi obično).
  const drawn = g?.step === 'standoff' ? g.drawAbove ?? DRAWN_ABOVE : DRAWN_ABOVE;
  if (pitch <= HOLSTER_BELOW) setHolstered(pc, true);
  else if (pitch >= drawn) setHolstered(pc, false);
}

// Promena položaja revolveraša: u futroli ↔ izvučen. Izvlačenje važi samo iz futrole
// (jasno ka podu) do otprilike vodoravno — mali trzaj zglobom nije „pucanj“.
function setHolstered(pc, holstered) {
  const g = pc.state?.game;
  const { local, id } = pc;
  if (!g || g.id !== 'duel' || !g.duel || !isDuelist(g, id)) return;
  if (local.holstered === holstered) return;
  const wasHolstered = local.holstered === true;
  local.holstered = holstered;

  if (g.step === 'pair') {
    pc.send('pose', { nonce: g.nonce, n: g.n, holstered });
    pc.render();
    return;
  }
  if (g.step === 'standoff' && !holstered && wasHolstered && !local.drew) {
    const sig = g.signal ?? { kind: 'wait' };
    const saw = sig.kind === 'go' && local.goSeq === sig.seq ? 'go' : sig.kind === 'fake' ? 'fake' : 'wait';
    const payload = { nonce: g.nonce, n: g.n, saw, seq: sig.seq };
    if (saw === 'go') payload.ms = Math.round(performance.now() - local.goAt);
    if (saw === 'fake') payload.word = sig.word;
    local.drew = saw === 'go' ? { ms: payload.ms } : { early: true };
    navigator.vibrate?.(saw === 'go' ? 30 : [200, 80, 200]);
    pc.send('draw', payload);
    pc.render();
  }
}

const noSensorText = () => (permButton()
  ? `${permButton()}<p class="muted small">${L('Bez senzora (npr. računar) samo se kladiš 🍿', 'Without sensors (e.g. a computer) you can only bet 🍿')}</p>`
  : `<p class="muted">${L('Ovaj uređaj nema senzore pokreta — u dvoboju se samo kladiš 🍿', 'This device has no motion sensors — you can only bet in this duel 🍿')}</p>`);

export function renderPlayer(pc) {
  listen();
  activePc = pc;
  const g = pc.state.game;
  const { local, id } = pc;
  const P = (pid) => pc.state.players.find((p) => p.id === pid);
  reportSensor(pc);

  if (g.step === 'intro') {
    return `
      <section class="tap-zone intro duel-intro">
        <div class="huge">${cactusArt({ hat: true })}</div>
        <h2>${meta.name}</h2>
        <p>${meta.rules}</p>
        ${sensorOk() ? `<p class="muted">${L('Senzori rade ✅ — telefon niz telo, vrh ka podu; na PUC! ga podigni do vodoravno.', 'Sensors working ✅ — phone at your side, top to the floor; on BANG! raise it to level.')}</p>` : noSensorText()}
      </section>`;
  }

  if (g.step === 'skip') {
    return `
      <section class="tap-zone intro">
        <div class="huge">${cactusArt()}</div>
        <h2>${L('Nema dvoboja 😢', 'No duel today 😢')}</h2>
        <p class="muted">${L('Premalo telefona sa senzorima pokreta. Idemo dalje!', 'Not enough phones with motion sensors. Moving on!')}</p>
      </section>`;
  }

  const key = `${g.nonce}:${g.n}`;
  if (local.key !== key) {
    local.key = key;
    local.holstered = null;
    local.drew = null;
    local.goSeq = null;
  }
  const ids = duelists(g);
  const me = ids.includes(id);
  const foes = ids.filter((x) => x !== id).map(P);
  const foe = foes[0];
  const tw = twistOf(g);

  if (g.step === 'result') {
    const r = g.result;
    let big = '🍿'; let line = L('Dvoboj je gotov', 'The duel is over');
    let pts = 0;
    if (me) {
      if (r.winner === id) { big = '🏆'; line = r.reason === 'early' ? L('Pobeda — protivnik se trgnuo!', 'You win — your opponent flinched!') : L(`Brži/a si! ${g.draws[id]?.ms ?? ''} ms`, `Fastest draw! ${g.draws[id]?.ms ?? ''} ms`); pts = WIN; }
      else if (r.second === id) { big = '🥈'; line = L(`Drugi/a! ${g.draws[id]?.ms ?? ''} ms`, `Second! ${g.draws[id]?.ms ?? ''} ms`); pts = SECOND; }
      else if (g.draws[id]?.early) { big = '💀'; line = L('Trgao/la si se prerano!', 'You flinched too early!'); }
      else if (r.winner) { big = '⚰️'; line = L(`${esc(P(r.winner)?.name ?? '')} je bio/la brži/a`, `${esc(P(r.winner)?.name ?? '')} was quicker`); }
      else { big = '🤷'; line = L('Niko nije pucao', 'Nobody fired'); }
    } else if (Object.hasOwn(g.bets, id)) {
      const ok = g.bets[id] === r.winner;
      big = ok ? '💰' : '💸';
      line = ok ? L('Pogodio/la si opkladu!', 'Your bet came in!') : L('Promašena opklada', 'Bet lost');
      pts = ok ? r.betPts ?? BET : 0;
    }
    return `
      <section class="tap-zone result">
        <div class="huge">${big}</div>
        <h2>${line}</h2>
        ${pc.state.online && !(me && r.winner === id) ? `<p class="muted">${verdict(g, P)}</p>` : ''}
        ${pts ? `<p class="pts-big">+${pts}</p>` : ''}
      </section>`;
  }

  // --- posmatrači: kladionica ---
  if (!me) {
    const myBet = g.bets?.[id];
    const open = g.step === 'pair' || g.signal?.kind !== 'go';
    if (myBet || !open) {
      const on = P(myBet);
      // Online soba (bez TV-a): dvoboj se prati na samom telefonu.
      if (pc.state.online) {
        return `
        <section class="tap-zone intro duel-spectator">
          <p class="muted">${L(`Dvoboj ${g.n}/${g.total}`, `Duel ${g.n}/${g.total}`)}</p>
          ${watchView(g, P)}
          <h2>${on ? L(`Tvoja opklada: ${on.avatar} ${esc(on.name)}`, `Your bet: ${on.avatar} ${esc(on.name)}`) : L('Gledaj dvoboj!', 'Watch the duel!')}</h2>
          ${reactBar(L('Navijaj:', 'Cheer:'))}
        </section>`;
      }
      return `
        <section class="tap-zone intro">
          <div class="huge">${on ? on.avatar : '🍿'}</div>
          <h2>${on ? L(`Tvoja opklada: ${esc(on.name)}`, `Your bet: ${esc(on.name)}`) : L('Gledaj dvoboj!', 'Watch the duel!')}</h2>
          <p class="muted">${L('Gledaj u TV 📺', 'Watch the TV 📺')}</p>
          ${reactBar(L('Navijaj:', 'Cheer:'))}
        </section>`;
    }
    return `
      <section class="tap-zone intro bet-zone">
        <p class="muted">${L(`Dvoboj ${g.n}/${g.total}`, `Duel ${g.n}/${g.total}`)}</p>
        ${twistBadge(tw)}
        <h2>${L('Ko će pobediti?', 'Who’ll win?')}</h2>
        <div class="throw-grid">
          ${ids.map((pid) => `
            <button class="throw-target" data-duel="bet" data-v="${esc(pid)}">
              <span class="av-wrap"><span class="avatar">${P(pid)?.avatar ?? '❔'}</span><span class="hat">${hatArt()}</span></span><span class="name">${esc(P(pid)?.name ?? '?')}</span>
            </button>`).join('')}
        </div>
        <p class="muted small">${L(`Tačna opklada +${g.twist === 'jackpot' ? BIG_BET : BET}`, `Right bet +${g.twist === 'jackpot' ? BIG_BET : BET}`)}</p>
      </section>`;
  }

  // --- revolveraš ---
  if (local.pitch != null && local.holstered == null) onPitch(pc, local.pitch);

  if (local.drew) {
    return `
      <section class="tap-zone done ${local.drew.early ? 'out' : 'ok'}">
        <div class="huge ${local.drew.early ? '' : 'gun-huge fired'}">${local.drew.early ? '💀' : revolverArt({ smoke: true })}</div>
        <h2>${local.drew.early ? L('Prerano!', 'Too early!') : `${local.drew.ms} ms`}</h2>
        <p>${local.drew.early ? L('Trgao/la si se pre PUC!', 'You flinched before BANG!') : pc.state.online ? L('Pucao/la si! Ko je bio brži…?', 'You fired! Who was quicker…?') : L('Pucao/la si! Gledaj TV…', 'You fired! Watch the TV…')}</p>
      </section>`;
  }

  if (g.step === 'standoff') {
    const s = g.signal ?? { kind: 'wait' };
    if (s.kind !== 'wait' && local.cueSeq !== s.seq) {
      // Telefon revolveraša SAM svira znak (TV kasni). Vibracija je ista i za lažnjak i za PUC!
      local.cueSeq = s.seq;
      phoneCue(pc, `duel:${key}:${s.seq}`, s.kind === 'go' ? 'bang' : s.snd ?? 'fake');
      if (s.kind === 'fake' && s.snd === 'tick' && !pc.state.online) setTimeout(() => phoneCue(pc, `duel:${key}:${s.seq}:2`, 'tick'), 110);
      navigator.vibrate?.(VIBRATE);
      if (s.kind === 'go') {
        local.goSeq = s.seq;
        local.goAt = performance.now();
      }
    }
    return `
      <section class="tap-zone duel-phone standoff signal-${s.kind} color-${s.kind === 'go' ? 'red' : s.kind === 'fake' ? s.color : 'none'}" data-duel-signal="${s.kind}">
        <div class="tap-word">${s.kind === 'wait' ? '🤫' : esc(s.word)}</div>
        ${s.kind === 'go' ? '' : `<p class="muted">${g.twist === 'high' ? L('Kad pukne — telefon VISOKO, ka plafonu ☝️', 'When it fires — phone HIGH, to the ceiling ☝️') : L('Podigni telefon kad pukne 🔫', 'Raise your phone when it fires 🔫')}</p>`}
      </section>`;
  }

  // pair: priprema
  const ready = local.holstered === true;
  return `
    <section class="tap-zone duel-phone ${ready ? 'ready' : ''}">
      <div class="round-label">${L(`Dvoboj ${g.n}/${g.total}`, `Duel ${g.n}/${g.total}`)}</div>
      ${twistBadge(tw)}
      <p class="muted">${L('Protiv', 'Versus')}: ${foes.map((f) => `${f?.avatar ?? ''} <b>${esc(f?.name ?? '?')}</b>`).join(L(' i ', ' & '))}</p>
      <div class="huge ${ready ? 'gun-huge holstered' : ''}">${ready ? revolverArt() : '👇'}</div>
      <h2>${ready ? L('Telefon je u futroli. Ne mrdaj…', 'Phone holstered. Don’t move…') : L('Spusti telefon niz telo, ekranom ka nozi, vrh ka podu 👇', 'Hold your phone down at your side, screen to your leg, top to the floor 👇')}</h2>
      ${ready ? `<p class="muted">${g.twist === 'high' ? L('Slušaj svoj telefon 👂 — kad pukne, podigni ga VISOKO, vrh ka plafonu ☝️', 'Listen to your phone 👂 — when it fires, raise it HIGH, top to the ceiling ☝️') : L('Slušaj svoj telefon 👂 — kad pukne, podigni ga do vodoravno', 'Listen to your phone 👂 — when it fires, raise it to level')}</p>` : sensorOk() ? '' : noSensorText()}
    </section>`;
}

// Pušten prst (pointerup) — dugmad; iOS dozvolu za senzore daje samo na „pravi“ dodir.
export function playerRelease(pc, event) {
  if (handlePerm(pc, event)) return undefined;
  const g = pc.state.game;
  const btn = event?.target?.closest?.('[data-duel]');
  if (!btn) return undefined;
  if (btn.dataset.duel === 'bet' && g?.duel) {
    pc.send('bet', { nonce: g.nonce, n: g.n, on: btn.dataset.v });
    g.bets = { ...g.bets, [pc.id]: btn.dataset.v }; // odmah pokaži, glavni ekran potvrđuje
    return pc.render();
  }
  return undefined;
}

// 🏅 Lični rekord (stats.js): najbrže potezanje posle pravog „PUC!“.
export function record(g, id) {
  if (g?.step !== 'result') return null;
  const ms = g.draws?.[id]?.ms;
  return ms > 0 ? { id: 'duel', v: ms, low: true } : null;
}
