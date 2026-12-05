// 💣 Bomba
// Jedan igrač drži bombu. Da bi je se rešio, mora da reši mali zadatak na telefonu
// (9 vrsta: preseci žicu, izračunaj, istapkaj, napumpaj, nađi uljeza, šifra, strelica,
// prebroj, najveći broj), pa da izabere kome je baca. Ko prenapumpa — puca odmah!
// Fitilj je tajan i svaka runda ima drugu „raspodelu“ (nekad kratak, nekad dug, nekad bilo šta),
// a „vrućina“ (tresenje, brže tiktakanje) raste u nasumičnim trenucima, pa se kraj ne može izračunati.
// Preokreti: dve bombe (5+ igrača), samo u krug, kratak fitilj, vruć krompir (bez zadatka), tihi fitilj.
// Kod koga eksplodira: −2. Svi ostali: +1.
import { esc, shuffle } from '../ui.js';
import { L } from '../i18n.js';
import { pickTwists, reactBar, since, twistBadge } from './common.js';
import { bombArt, boomArt, snapArt, sootFace } from '../art/bomb.js';

export const meta = {
  id: 'bomb',
  get name() { return L('Bomba', 'Bomb'); },
  emoji: '💣',
  get rules() {
    return L(
      'Kod koga je bomba, reši zadatak na telefonu i <b>baci je nekom drugom</b>. Fitilj je tajan. Kod koga pukne: <b>−2</b>, svi ostali <b>+1</b>. Pazi — ko <b>prenapumpa</b> bombu, puca odmah! 🎈',
      'Got the bomb? Solve the task on your phone and <b>throw it to someone else</b>. The fuse is secret. Whoever’s holding it when it blows: <b>−2</b>, everyone else <b>+1</b>. Careful — <b>overpump</b> the bomb and it goes off instantly! 🎈',
    );
  },
};

// 🌀 Preokreti (prvi je klasika). `min` = najmanje igrača.
const POOL = [
  { id: 'classic', weight: 2, emoji: '💣', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'two', min: 5, emoji: '💣💣', get name() { return L('Dve bombe', 'Two bombs'); }, get hint() { return L('Dve bombe odjednom, svaka sa svojim fitiljem — ne možeš držati obe', 'Two bombs at once, each with its own fuse — nobody can hold both'); } },
  { id: 'ring', emoji: '🔁', get name() { return L('Samo u krug', 'Pass it on'); }, get hint() { return `${ringHint()} ${L('(redosled je na TV-u)', '(order on the TV)')}`; } },
  { id: 'short', emoji: '🧨', get name() { return L('Kratak fitilj', 'Short fuse'); }, get hint() { return L('Fitilj je baš kratak — zadaci su laki, BRZO!', 'A really short fuse — easy tasks, be QUICK!'); } },
  { id: 'potato', emoji: '🥔', get name() { return L('Vruć krompir', 'Hot potato'); }, get hint() { return L('Bez zadatka — samo je baci što pre!', 'No task — just throw it, fast!'); } },
  { id: 'silent', emoji: '🤫', get name() { return L('Tihi fitilj', 'Silent fuse'); }, get hint() { return L('Nema tiktakanja ni tresenja — ne znaš koliko je ostalo', 'No ticking, no shaking — no idea how long is left'); } },
];
const twistOf = (g) => POOL.find((t) => t.id === g.twist) ?? POOL[0];
function ringHint() { return L('Bomba ide samo sledećem u krugu', 'The bomb only goes to the next player in the circle'); }

const ROUNDS = 3;
// Fitilj: svaka runda (klasika) bira nasumičnu „raspodelu“, pa se ni ona ne može naučiti.
const FUSES = [[14000, 32000], [6000, 12000], [8000, 40000], [20000, 36000], [10000, 24000]];
const FUSE_WEIGHTS = [3, 2, 2, 1, 2];
function pickFuse(twist) {
  if (twist === 'short') return rand(5000, 10000);
  if (twist === 'potato') return rand(7000, 18000);
  if (twist === 'two') return rand(12000, 34000);
  const total = FUSE_WEIGHTS.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  const i = FUSE_WEIGHTS.findIndex((w) => (roll -= w) < 0);
  return rand(...FUSES[Math.max(0, i)]);
}

const WIRES = [
  { color: 'red', word: () => L('CRVENU', 'RED') },
  { color: 'blue', word: () => L('PLAVU', 'BLUE') },
  { color: 'green', word: () => L('ZELENU', 'GREEN') },
  { color: 'yellow', word: () => L('ŽUTU', 'YELLOW') },
  { color: 'purple', word: () => L('LJUBIČASTU', 'PURPLE') },
  { color: 'orange', word: () => L('NARANDŽASTU', 'ORANGE') },
];
// Parovi koji liče — „nađi drugačiji“.
const ODD = [['😀', '😃'], ['🐶', '🐕'], ['🍏', '🍐'], ['🌕', '🌝'], ['🔴', '🟠'], ['⏰', '⏲️'], ['😺', '😸'], ['🌲', '🌳'],
  ['😐', '😑'], ['🐭', '🐹'], ['🍋', '🍌'], ['⭐', '🌟'], ['🐢', '🦎'], ['🚗', '🚙'], ['🔵', '🟣'], ['🙂', '🙃'], ['🌸', '🌺'], ['🐻', '🐨']];
// „Prebroj bombe“: slične okrugle stvari između bombi.
const LOOKALIKES = ['⚫', '🎱', '🥥', '🫐', '🍒', '🌑', '🖤'];
const ARROWS = { up: '⬆️', down: '⬇️', left: '⬅️', right: '➡️' };
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
const PUMP_MAX = 12;
const MIN_HOLD_MS = 800; // najkraće držanje bombe pre bacanja (niko ne reši zadatak brže)

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Žive bombe (one koje još nisu pukle).
const liveBombs = (g) => (g.bombs ?? []).filter((b) => !b.gone);
export const bombOf = (g, id) => liveBombs(g).find((b) => b.holder === id) ?? null;

// Kome sme da se baci: povezani igrači iz runde, osim sebe i onih koji već drže (drugu) bombu —
// i osim onoga ko ti ju je upravo dao, ALI samo ako postoji još neko (isto pravilo na telefonu i na glavnom ekranu).
// „Samo u krug“: jedino sledeći u krugu (preskaču se oni koji nisu tu).
export function throwTargets(g, players, holder) {
  const bomb = bombOf(g, holder);
  const ok = players.filter((p) => p.connected && p.id !== holder && g.ids.includes(p.id) && !bombOf(g, p.id));
  if (g.twist === 'ring' && g.ring?.length) {
    const start = g.ring.indexOf(holder);
    for (let k = 1; k <= g.ring.length; k++) {
      const next = ok.find((p) => p.id === g.ring[(start + k) % g.ring.length]);
      if (next) return { targets: [next], blocked: null };
    }
    return { targets: [], blocked: null };
  }
  const from = bomb?.from;
  const blocked = ok.length > 1 && ok.some((p) => p.id === from) ? from : null;
  return { targets: ok.filter((p) => p.id !== blocked), blocked };
}

// Pragovi „vrućine“ (deo fitilja) — nasumični svake runde, da se kraj ne može izračunati.
function heatSteps() {
  const a = rand(0.15, 0.4);
  const b = a + rand(0.15, 0.3);
  const c = Math.min(0.92, b + rand(0.1, 0.25));
  return [a, b, c];
}
const TICK_MS = [900, 650, 420, 240]; // razmak tiktakanja po vrućini (uz malo nasumičnosti)

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------

export function start(ctx) {
  const ids = ctx.activePlayers().map((p) => p.id);
  const pool = POOL.filter((t) => !t.min || ids.length >= t.min);
  ctx.state.game = {
    id: 'bomb',
    nonce: Math.random().toString(36).slice(2, 7),
    round: 0,
    rounds: ROUNDS,
    step: 'intro',
    ids,
    first: pick(ids),
    twist: 'classic',
    bombs: [],
    heat: 0,
    passes: {},
    booms: [],
    ring: null,
    _twists: pickTwists('bomb', pool, ROUNDS).map((t) => t.id),
    _fuses: [], // tajna: početak, dužina, pragovi vrućine — za svaku bombu
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g.ids = ctx.activePlayers().map((p) => p.id);
  g.twist = g._twists[g.round - 1] ?? 'classic';
  if (g.twist === 'two' && g.ids.length < 5) g.twist = 'classic';
  // Prva runda: onaj najavljen na uvodu. Posle: nasumično, ali ne poslednja žrtva.
  const lastVictims = g.booms.map((b) => b.id);
  const fresh = shuffle(g.ids.filter((id) => !lastVictims.includes(id)));
  const holders = [];
  if (g.round === 1 && g.ids.includes(g.first)) holders.push(g.first);
  for (const id of [...fresh, ...shuffle(g.ids)]) if (holders.length < (g.twist === 'two' ? 2 : 1) && !holders.includes(id)) holders.push(id);
  // Niko nije tu (svi otišli) — nema kome da se da bomba: kraj igre umesto večne petlje.
  if (!holders.length) return ctx.finish();
  g.bombs = holders.map((holder, k) => ({ k, holder, from: null, seq: 1, heat: 0 }));
  g.ring = g.twist === 'ring' ? shuffle(g.ids) : null;
  g.heat = 0;
  g.passes = {};
  g.booms = [];
  g.step = 'live';
  g.token = `${g.nonce}:${g.round}`;
  const now = performance.now();
  g._fuses = g.bombs.map(() => ({ start: now, length: pickFuse(g.twist) * ctx.speed, nextTick: now, steps: heatSteps(), heldAt: now }));
  ctx.broadcast();
  loop(ctx, g.token);
}

function loop(ctx, token) {
  const g = ctx.state.game;
  if (!g || g.step !== 'live' || g.token !== token) return;
  const now = performance.now();
  let changed = false;

  for (const bomb of liveBombs(g)) {
    // Ako je onaj sa bombom otišao, bomba skače na nekog drugog.
    if (!ctx.player(bomb.holder)?.connected) {
      const others = ctx.activePlayers().map((p) => p.id).filter((id) => g.ids.includes(id) && !bombOf(g, id));
      if (others.length) {
        bomb.holder = pick(others);
        bomb.from = null;
        bomb.seq += 1;
        g._fuses[bomb.k].heldAt = now;
        changed = true;
      }
    }
    const fuse = g._fuses[bomb.k];
    const progress = (now - fuse.start) / fuse.length;
    if (progress >= 1) {
      explode(ctx, bomb.k);
      if (g.step !== 'live') return;
      changed = true;
      continue;
    }
    // „Tihi fitilj“: bez vrućine i bez tiktakanja.
    const heat = g.twist === 'silent' ? 0 : fuse.steps.filter((at) => progress >= at).length;
    if (heat !== bomb.heat) { bomb.heat = heat; changed = true; }
    if (g.twist !== 'silent' && now >= fuse.nextTick) {
      ctx.sound('tick');
      fuse.nextTick = now + TICK_MS[heat] * rand(0.8, 1.2) * ctx.speed;
    }
  }
  const heat = Math.max(0, ...liveBombs(g).map((b) => b.heat));
  if (heat !== g.heat) { g.heat = heat; changed = true; }
  if (changed) ctx.broadcast();
  ctx.after(80, () => loop(ctx, token));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!['pass', 'overload'].includes(type) || !g || g.step !== 'live') return;
  if (payload?.nonce !== g.nonce || payload.round !== g.round) return;
  const bomb = liveBombs(g).find((b) => b.k === payload.k);
  if (!bomb || bomb.holder !== from || payload.seq !== bomb.seq) return;
  if (type === 'overload') return explode(ctx, bomb.k, 'overload'); // prenapumpao/la — puca odmah
  // Isto pravilo kao na telefonu: nema vraćanja odmah nazad, osim ako nema nikog drugog.
  if (!throwTargets(g, ctx.state.players, from).targets.some((p) => p.id === payload.to)) return;
  const target = ctx.player(payload.to);
  // Bacanje bez rešavanja zadatka: bomba mora da se drži bar MIN_HOLD_MS (osim „Vruć krompir“ — bez zadatka).
  // Prerano bacanje se ne odbacuje, samo se izvrši kad istekne to vreme.
  const fuse = g._fuses[bomb.k];
  const wait = g.twist === 'potato' ? 0 : MIN_HOLD_MS * ctx.speed - (performance.now() - (fuse?.heldAt ?? 0));
  if (wait > 0) {
    if (!payload.late) ctx.after(wait / ctx.speed + 10, () => onMessage(ctx, from, type, { ...payload, late: true }));
    return;
  }

  g.passes[from] = (g.passes[from] ?? 0) + 1;
  bomb.from = from;
  bomb.holder = target.id;
  bomb.seq += 1;
  if (fuse) fuse.heldAt = performance.now();
  ctx.sound('pass');
  ctx.broadcast();
}

// Bomba `k` puca kod onoga ko je drži: on −2, svi ostali +1. Kad puknu sve bombe — kraj runde.
function explode(ctx, k, why = 'fuse') {
  const g = ctx.state.game;
  const bomb = g.bombs[k];
  if (!bomb || bomb.gone || g.step !== 'live') return;
  bomb.gone = true;
  g.booms.push({ id: bomb.holder, why, k });
  for (const p of ctx.state.players) {
    if (!g.ids.includes(p.id)) continue;
    p.score += p.id === bomb.holder ? -2 : 1;
  }
  ctx.sound('boom');
  if (liveBombs(g).length) { ctx.broadcast(); return; }
  ctx.clearTimers();
  g.step = 'boom';
  g.heat = 0;
  ctx.broadcast();
  ctx.after(5500, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Ko je najviše puta bacio bombu u rundi: [id, koliko] („Najbrže ruke“).
const topThrower = (g) => Object.entries(g.passes ?? {}).sort((a, b) => b[1] - a[1])[0] ?? [];
const thrownText = (n) => L(`${n}× bacio/la`, `${n}× thrown`);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  const boom = g.booms?.find((b) => b.id === p.id);
  if (boom) return boom.why === 'overload' ? L('🎈 prenapumpao/la bombu 💥', '🎈 overpumped the bomb 💥') : L('💥 ostao/la sa bombom', '💥 left holding the bomb');
  if (!g.ids?.includes(p.id)) return '';
  const n = g.passes?.[p.id] ?? 0;
  if (!n) return L('😌 nije ni dobio/la bombu', '😌 never got the bomb');
  return `${topThrower(g)[0] === p.id ? `⚡ ${L('najbrže ruke', 'fastest hands')} · ` : ''}${thrownText(n)}`;
}

export function renderHost(ctx) {
  const { state } = ctx;
  const g = state.game;

  if (g.step === 'intro') {
    const first = ctx.player(g.first);
    return `
      <section class="game-intro">
        <div class="huge">${bombArt({ heat: 1 })}</div>
        <h1>${meta.name}</h1>
        <p class="rules">${meta.rules}</p>
        <p class="muted">${L(`${g.rounds} runde · fitilj je svaki put drugačiji · prvu bombu dobija`, `${g.rounds} rounds · a different fuse every time · first bomb goes to`)} ${first?.avatar ?? ''} <b>${esc(first?.name ?? '?')}</b> 😬</p>
      </section>`;
  }

  const roundLabel = `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;

  if (g.step === 'boom') {
    const victims = g.booms.map((b) => ({ ...b, p: ctx.player(b.id) }));
    const [topId, topCount] = topThrower(g);
    const top = ctx.player(topId);
    const ranked = [...state.players].sort((a, b) => b.score - a.score);
    // Žrtve: čađava lica (avatar pocrni i dimi se).
    const names = victims.map((v) => `<span class="boom-victim">${sootFace(v.p?.avatar ?? '❔')} ${esc(v.p?.name ?? '?')}</span>`).join(`<small>${L(' i ', ' and ')}</small>`);
    return `
      <section class="bomb-boom">
        <div class="flash"></div>
        ${roundLabel}
        <div class="boom-emoji">${boomArt(L('BUM!', 'BOOM!'))}</div>
        <h1 class="boom-names">${names}</h1>
        ${victims.some((v) => v.why === 'overload') ? `<p class="rules">${L('🎈 Prenapumpao/la je bombu! 😂', '🎈 Overpumped the bomb! 😂')}</p>` : ''}
        <p class="rules">${victims.length > 1 ? L('svako', 'each') : esc(victims[0]?.p?.name ?? '?')} <span class="pts minus">−2</span> · ${L('svi ostali', 'everyone else')} <span class="pts plus">+${victims.length}</span></p>
        ${top ? `<p class="muted">${L('Najbrže ruke', 'Fastest hands')}: ${top.avatar} ${esc(top.name)} (${thrownText(topCount)})</p>` : ''}
        <div class="scoreboard">
          ${ranked.map((p) => `<span class="score-chip">${p.avatar} ${esc(p.name)} <b>${p.score}</b></span>`).join('')}
        </div>
      </section>`;
  }

  const live = liveBombs(g);
  // Igrači stoje u jednom redu (jednake kolone), pa se zna gde je ko — bomba može da PRELETI od jednog do drugog.
  const order = g.ring ?? g.ids;
  const at = (id) => `${(((order.indexOf(id) + 0.5) / order.length) * 100).toFixed(2)}%`;
  const chips = order.map((id) => {
    const p = ctx.player(id);
    const mine = live.find((b) => b.holder === id);
    const boomed = g.booms.some((b) => b.id === id);
    return `
      <li class="player-chip ${mine ? 'has-bomb' : ''} ${boomed ? 'sooty' : ''} ${p?.connected ? '' : 'away'}">
        <span class="avatar">${p?.avatar ?? '❔'}</span>
        <span class="name">${esc(p?.name ?? '?')}</span>
        ${mine ? `<span class="bomb-mini" data-key="m${mine.k}:${mine.seq}">${bombArt({ heat: mine.heat })}</span>` : boomed ? '<span class="chip-soot" aria-hidden="true"><i></i><i></i><i></i></span>' : ''}
      </li>`;
  }).join('');
  // Let bombe: od onoga ko je bacio do onoga ko je uhvatio (nov element za svako bacanje → animacija krene jednom).
  // Na početku runde (ili kad bomba „skoči“ jer je neko otišao) pada odozgo.
  const flights = live.filter((b) => order.includes(b.holder)).map((b) => {
    const thrown = b.from && order.includes(b.from);
    const hop = thrown ? Math.abs(order.indexOf(b.holder) - order.indexOf(b.from)) : 0;
    return `<div class="bomb-fly ${thrown ? '' : 'drop'}" data-key="f${g.round}:${b.k}:${b.seq}" style="--fx:${at(thrown ? b.from : b.holder)}; --tx:${at(b.holder)}; --hop:${hop}"><i><b>${bombArt({ heat: b.heat })}</b></i></div>`;
  }).join('');
  const giver = live.length === 1 ? ctx.player(live[0].from) : null;
  // Prva bomba je pukla, druga još gori („Dve bombe“).
  const last = g.booms[g.booms.length - 1];
  const splash = last ? `<div class="statue-splash bomb-splash" data-seq="b${g.booms.length}"><span class="drops">${boomArt(L('BUM!', 'BOOM!'))}</span><b>${sootFace(ctx.player(last.id)?.avatar ?? '')} ${esc(ctx.player(last.id)?.name ?? '?')}</b><span>−2 · ${L('druga bomba još gori!', 'the other bomb is still lit!')}</span></div>` : '';
  // Velika bomba: lice i fitilj prate „vrućinu“; pri svakom bacanju poskoči (nov element po bacanju). Ispod nje piše kod koga je.
  const big = live.map((b) => {
    const holder = ctx.player(b.holder);
    return `
      <div class="bm-col">
        <div class="bm-toss h${b.heat}" data-key="t${g.round}:${b.k}:${b.seq}" aria-hidden="true"><div class="bm-wob"><div class="bm-sq">${bombArt({ heat: b.heat })}</div></div></div>
        <h1 class="bomb-holder" data-key="${b.k}:${b.seq}">${L('Kod', 'Holding')}: ${holder?.avatar ?? ''} ${esc(holder?.name ?? '?')}</h1>
      </div>`;
  }).join('');

  return `
    <section class="bomb-live heat-${g.heat} ${live.length > 1 ? 'two-bombs' : ''}">
      ${roundLabel}
      ${twistBadge(twistOf(g), true)}
      <div class="bomb-big bm-row">${big}</div>
      <p class="muted">${giver ? `← ${L('dobio/la od', 'got it from')} ${giver.avatar} ${esc(giver.name)}` : L('Bacaj, bacaj!', 'Throw it, throw it!')}</p>
      <div class="bomb-table" style="--cols:${order.length}">
        <ul class="player-row bomb-chips ${g.ring ? 'bomb-ring' : ''}">${chips}</ul>
        ${flights}
      </div>
      ${splash}
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

// Zadatak: `level` 'easy' (kratak fitilj) ili 'normal'.
const TASKS = ['wire', 'wire', 'math', 'taps', 'taps', 'pump', 'pump', 'odd', 'code', 'arrow', 'count', 'max'];
const EASY = ['taps', 'arrow', 'wire', 'odd', 'max', 'math'];
function makeTask(level = 'normal') {
  const type = pick(level === 'easy' ? EASY : TASKS);
  if (type === 'pump') {
    // Pumpaj do zelenog polja. Svaki tap doda 1 ili 2 — ne znaš koliko. Preko vrha: BUM.
    const lo = randInt(5, 8);
    return { type, lo, hi: lo + 2, level: 0 };
  }
  if (type === 'odd') {
    const [same, other] = shuffle(pick(ODD));
    const cells = 12;
    return { type, same, other, cells, at: randInt(0, cells - 1) };
  }
  if (type === 'code') {
    return { type, digits: Array.from({ length: randInt(3, 4) }, () => randInt(1, 9)), typed: 0 };
  }
  if (type === 'arrow') {
    const dir = pick(Object.keys(ARROWS));
    const flip = Math.random() < 0.6;
    return { type, dir, flip, ans: flip ? OPPOSITE[dir] : dir };
  }
  if (type === 'wire') {
    const set = shuffle(WIRES).slice(0, randInt(4, 5));
    const target = pick(set);
    const ink = pick(set.filter((w) => w !== target)); // reč je jedna boja, a napisana drugom 😈
    return { type, target: target.color, word: target.word(), ink: ink.color, order: shuffle(set).map((w) => w.color) };
  }
  if (type === 'math') {
    const a = randInt(3, 15); const b = randInt(2, 9);
    const plus = Math.random() < 0.55;
    const text = `${a} ${plus ? '+' : '−'} ${b}`;
    const ans = plus ? a + b : a - b;
    const options = new Set([ans]);
    while (options.size < 3) options.add(ans + pick([-3, -2, -1, 1, 2, 3, 10]));
    return { type, text, ans, options: shuffle([...options]) };
  }
  if (type === 'count') {
    const bombs = randInt(3, 8);
    const others = randInt(3, 7);
    const items = shuffle([...Array(bombs).fill('💣'), ...Array.from({ length: others }, () => pick(LOOKALIKES))]);
    const options = shuffle([...new Set([bombs, bombs + pick([-2, -1]), bombs + pick([1, 2])])]);
    return { type, items, ans: bombs, options };
  }
  if (type === 'max') {
    const nums = new Set();
    while (nums.size < 6) nums.add(randInt(10, 99));
    const list = shuffle([...nums]);
    return { type, nums: list, ans: Math.max(...list) };
  }
  return { type: 'taps', need: randInt(6, 10), count: 0 };
}
const levelOf = (g) => (g.twist === 'short' ? 'easy' : 'normal');

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const players = pc.state.players;
  const find = (pid) => players.find((p) => p.id === pid);

  if (g.step === 'intro') {
    const mine = g.first === id;
    return `
      <section class="tap-zone intro">
        <div class="huge">${bombArt({ heat: mine ? 2 : 0 })}</div>
        <h2>${meta.name}</h2>
        <p>${meta.rules}</p>
        <p class="${mine ? 'error' : 'muted'}">${mine ? L('Prva bomba je TVOJA. Spremi se! 😬', 'The first bomb is YOURS. Get ready! 😬') : L('Drži telefon u ruci!', 'Keep your phone in hand!')}</p>
      </section>`;
  }

  if (g.step === 'boom') {
    const me = g.booms.find((b) => b.id === id);
    const gain = g.booms.filter((b) => b.id !== id).length;
    // Online soba (bez TV-a): kod koga je puklo piše i ovde (na TV-u je to naslov).
    const victims = pc.state.online && !me ? g.booms.map((b) => find(b.id)).filter(Boolean) : [];
    return `
      <section class="tap-zone result ${me ? 'boom-me' : ''}">
        <div class="huge">${me ? boomArt(L('BUM!', 'BOOM!')) : '😅'}</div>
        <h2>${me ? (me.why === 'overload' ? L('BUM! Prenapumpao/la si! 🎈', 'BOOM! You overpumped it! 🎈') : L('BUM! Kod tebe je puklo.', 'BOOM! It blew up on you.')) : L('Preživeo/la si!', 'You survived!')}</h2>
        <p class="pts-big">${me ? `${gain ? `+${gain} ` : ''}−2` : `+${gain}`}</p>${victims.length ? `
        <p class="muted">💥 ${L('Puklo kod', 'It blew up on')}: ${victims.map((p) => `${p.avatar} <b>${esc(p.name)}</b>`).join(', ')}</p>` : ''}
      </section>`;
  }

  // --- traje runda ---
  const bomb = bombOf(g, id);
  // Online soba (bez TV-a), „Samo u krug“: redosled kruga stoji u samom natpisu, ne „na TV-u“.
  const tw = pc.state.online && g.twist === 'ring' && g.ring?.length
    ? { ...twistOf(g), hint: `${ringHint()}: ${g.ring.map((pid) => find(pid)?.avatar ?? '❔').join(' → ')}` }
    : twistOf(g);
  if (!bomb) {
    const live = liveBombs(g);
    const watched = live.map((b) => find(b.holder));
    const gave = live.some((b) => b.from === id);
    return `
      <section class="tap-zone bomb-watch">
        <div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>
        ${twistBadge(tw)}
        <p class="muted">${live.length > 1 ? L('Bombe su kod', 'The bombs are with') : L('Bomba je kod', 'The bomb is with')}</p>
        <div class="huge watch-bombs">${live.map((b, i) => `<span class="wb">${watched[i]?.avatar ?? '❔'}<i class="wb-bomb h${b.heat}">${bombArt({ heat: b.heat })}</i></span>`).join(' ')}</div>
        <h2>${watched.map((p) => esc(p?.name ?? '?')).join(L(' i ', ' & '))}</h2>
        <p class="muted">${gave ? L('Rešio/la si je se! 😎', 'Got rid of it! 😎') : L('Samo da ne dođe kod tebe…', 'Just pray it doesn’t come to you…')}</p>
        ${reactBar(L('Zezaj onoga sa bombom:', 'Tease the bomb holder:'))}
      </section>`;
  }

  // Bomba je kod mene. Novi zadatak za svako novo primanje bombe.
  const key = `${g.nonce}:${g.round}:${bomb.k}:${bomb.seq}`;
  if (local.key !== key) {
    local.key = key;
    local.task = g.twist === 'potato' ? null : makeTask(levelOf(g));
    local.solved = g.twist === 'potato'; // „Vruć krompir“: odmah biraš kome
    local.thrown = false;
    local.lockUntil = 0;
    navigator.vibrate?.([120, 60, 120]);
  }
  if (local.heat !== bomb.heat) {
    local.heat = bomb.heat;
    if (bomb.heat > 0) navigator.vibrate?.(Array.from({ length: bomb.heat * 2 }, () => 90));
  }

  let body;
  let view = 'task'; // za animaciju: koji deo zadatka se vidi
  if (local.thrown) {
    view = 'thrown';
    body = local.task?.level > PUMP_MAX ? `<div class="huge">${boomArt(L('BUM!', 'BOOM!'))}</div><h2>${L('Prenapumpano!', 'Overpumped!')}</h2>`
      : `<div class="huge fly bomb-away"><i>${bombArt({ heat: bomb.heat })}</i></div><h2>${L('Leti…', 'Flying…')}</h2>`;
  } else if (local.solved) {
    view = 'solved';
    const { targets, blocked } = throwTargets(g, players, id);
    body = `
      ${local.task ? snapArt(L('KLIK!', 'CLICK!')) : ''}
      <h2>${g.twist === 'ring' ? L('Dodaj sledećem!', 'Pass it on!') : L('Kome je baciš?', 'Who gets it?')}</h2>
      <div class="throw-grid ${targets.length === 1 ? 'one' : ''}">
        ${targets.map((p) => `
          <button class="throw-target" data-bomb="throw" data-v="${esc(p.id)}">
            <span class="avatar">${p.avatar}</span><span class="name">${esc(p.name)}</span>
          </button>`).join('')}
      </div>
      ${blocked ? `<p class="muted small">${L(`${esc(find(blocked)?.name ?? '')} ti je baš dao/la bombu — ne može nazad.`, `${esc(find(blocked)?.name ?? '')} just gave you the bomb — no throwing it back.`)}</p>` : ''}`;
  } else if (local.lockUntil > performance.now()) {
    view = 'lock';
    body = `<div class="huge lock">🔒</div><h2>${L('Pogrešno!', 'Wrong!')}</h2><p>${L('Sekund kazne…', 'Penalty second…')}</p>`;
  } else {
    body = renderTask(local.task, bomb.heat, local);
  }

  return `
    <section class="tap-zone bomb-holder-phone heat-${bomb.heat}">
      <div class="bomb-banner"><i class="bb-bomb">${bombArt({ heat: bomb.heat })}</i> ${L('BOMBA JE KOD TEBE!', 'YOU’VE GOT THE BOMB!')}</div>
      ${g.twist !== 'classic' ? `<div class="bomb-tw">${tw.emoji} ${tw.name}</div>` : ''}
      <div class="bomb-task view-${view}" style="--since:${since(local, 'bomb-task', `${key}:${view}:${view === 'task' ? local.task?.type : ''}`)}">${body}</div>
    </section>`;
}

function renderTask(task, heat = 0, local = {}) {
  if (task.type === 'wire') {
    return `
      <h2>${L('Preseci', 'Cut the')} <span class="ink ink-${task.ink}">${task.word}</span> ${L('žicu', 'wire')}</h2>
      <div class="wires">
        ${task.order.map((c) => `<button class="wire wire-${c}" data-bomb="wire" data-v="${c}" aria-label="${L('žica', 'wire')}"></button>`).join('')}
      </div>`;
  }
  if (task.type === 'math') {
    return `
      <h2 class="math">${task.text} = ?</h2>
      <div class="options">
        ${task.options.map((o) => `<button class="option" data-bomb="opt" data-v="${esc(o)}">${esc(o)}</button>`).join('')}
      </div>`;
  }
  if (task.type === 'pump') {
    const pct = (v) => `${(v / PUMP_MAX) * 100}%`;
    return `
      <h2>${L('Napumpaj do <span class="pump-green">zelenog</span>', 'Pump to the <span class="pump-green">green</span>')}</h2>
      <p class="muted small">${L('Svaki tap: +1 ili +2 · preko vrha = 💥 kod tebe!', 'Each tap: +1 or +2 · over the top = 💥 on you!')}</p>
      <div class="pump-row">
        <div class="pump-gauge" data-level="${task.level}" data-lo="${task.lo}" data-hi="${task.hi}">
          <div class="pump-zone" style="bottom:${pct(task.lo - 0.5)};height:${pct(task.hi - task.lo + 1)}"></div>
          <div class="pump-fill ${task.level > task.hi ? 'over' : ''}" style="height:${pct(task.level)}"></div>
        </div>
        <div class="pump-buttons">
          <button class="pump-btn" data-bomb="pump">🎈<span>${L('Pumpaj', 'Pump')}</span></button>
          <button class="btn primary" data-bomb="pump-done">${L('Gotovo', 'Done')} ✅</button>
        </div>
      </div>`;
  }
  if (task.type === 'odd') {
    return `
      <h2>${L('Tapni drugačiji!', 'Tap the odd one!')}</h2>
      <div class="odd-grid">
        ${Array.from({ length: task.cells ?? 12 }, (_, i) => `<button class="odd-cell" data-bomb="odd" data-v="${i}">${i === task.at ? task.other : task.same}</button>`).join('')}
      </div>`;
  }
  if (task.type === 'code') {
    return `
      <h2>${L('Šifra', 'Code')}: <span class="code-digits">${task.digits.map((d, i) => `<b class="${i < task.typed ? 'done' : ''}">${d}</b>`).join('')}</span></h2>
      <div class="keypad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button class="key" data-bomb="key" data-v="${d}">${d}</button>`).join('')}
      </div>`;
  }
  if (task.type === 'arrow') {
    return `
      <h2>${task.flip ? L('<span class="ink ink-red">SUPROTNO</span> od', '<span class="ink ink-red">OPPOSITE</span> of') : L('<span class="ink ink-green">ISTO</span> kao', '<span class="ink ink-green">SAME</span> as')} <span class="arrow-big">${ARROWS[task.dir]}</span></h2>
      <div class="arrow-pad">
        ${['up', 'left', 'right', 'down'].map((d) => `<button class="arrow-btn arrow-${d}" data-bomb="arrow" data-v="${d}">${ARROWS[d]}</button>`).join('')}
      </div>`;
  }
  if (task.type === 'count') {
    return `
      <h2>${L('Koliko ima 💣?', 'How many 💣?')}</h2>
      <div class="count-grid">${task.items.map((e) => `<span>${e}</span>`).join('')}</div>
      <div class="options">${task.options.map((o) => `<button class="option" data-bomb="opt" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  }
  if (task.type === 'max') {
    return `
      <h2>${L('Tapni NAJVEĆI broj', 'Tap the BIGGEST number')}</h2>
      <div class="options max-grid">${task.nums.map((o) => `<button class="option" data-bomb="opt" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  }
  return `
    <h2>${L(`Tapni bombu ${task.need}×`, `Tap the bomb ${task.need}×`)}</h2>
    <button class="tap-bomb" data-bomb="tap"><i class="tb-art" style="--fx0:${since(local, 'bomb-tap', task.count)}">${bombArt({ heat })}</i><span>${task.count}/${task.need}</span></button>`;
}

export function playerTap(pc, event) {
  const el = event?.target?.closest?.('[data-bomb]');
  const g = pc.state.game;
  const bomb = g && bombOf(g, pc.id);
  if (!el || !g || g.step !== 'live' || !bomb) return;
  const { local } = pc;
  if (local.thrown || local.lockUntil > performance.now()) return;
  const task = local.task;
  const value = el.dataset.v;
  const msg = { nonce: g.nonce, round: g.round, k: bomb.k, seq: bomb.seq };

  const solved = () => { local.solved = true; navigator.vibrate?.(30); pc.render(); };
  const wrong = () => {
    local.lockUntil = performance.now() + 1200;
    local.task = makeTask(levelOf(g));
    navigator.vibrate?.(300);
    pc.render();
    setTimeout(pc.render, 1250);
  };

  switch (el.dataset.bomb) {
    case 'wire':
      return value === task.target ? solved() : wrong();
    case 'opt':
      return Number(value) === task.ans ? solved() : wrong();
    case 'pump': {
      task.level += randInt(1, 2);
      navigator.vibrate?.(15 + task.level * 4);
      if (task.level > PUMP_MAX) {
        // Prenapumpano — bomba puca odmah, kod tebe.
        local.thrown = true;
        navigator.vibrate?.(500);
        pc.send('overload', msg);
      }
      return pc.render();
    }
    case 'pump-done':
      return task.level >= task.lo && task.level <= task.hi ? solved() : wrong();
    case 'odd':
      return Number(value) === task.at ? solved() : wrong();
    case 'key':
      if (Number(value) !== task.digits[task.typed]) return wrong();
      task.typed += 1;
      navigator.vibrate?.(10);
      return task.typed >= task.digits.length ? solved() : pc.render();
    case 'arrow':
      return value === task.ans ? solved() : wrong();
    case 'tap':
      task.count += 1;
      navigator.vibrate?.(10);
      return task.count >= task.need ? solved() : pc.render();
    case 'throw': {
      local.thrown = true;
      pc.send('pass', { ...msg, to: value });
      pc.render();
      // Ako glavni ekran odbije bacanje (npr. meta je upravo otišla), vrati izbor.
      const key = local.key;
      setTimeout(() => {
        if (local.key === key && bombOf(pc.state.game ?? {}, pc.id)) {
          local.thrown = false;
          pc.render();
        }
      }, 1500);
      return undefined;
    }
    default:
      return undefined;
  }
}
