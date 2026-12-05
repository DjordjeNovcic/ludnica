// 🪢 Konopac
// Dva tima se nadvlače. Na telefonu su dva dugmeta — LEVO i DESNO — i računa se samo
// naizmenično tapkanje (kao veslanje), pa jedan prst koji zuji ne pomaže.
// Timovi se mešaju svake runde. Pobednički tim +3 svako, najjače ruke runde +2.
// Runda traje nasumično 15–25 s (traka vremena + odbrojavanje poslednjih 5 s), glavni ekran ne prima
// više od ~20 tapova u sekundi po igraču.
// Preokreti: zlatnih 5 s (kraj vredi duplo), svako za sebe (trka, 3/2/1), sprint (8–11 s),
// nokaut (pobeda već na pola puta), izdajnik (usred runde po jedan iz svakog tima pređe na drugu stranu).
import { esc, shuffle } from '../ui.js';
import { L } from '../i18n.js';
import { pickTwists, randStep, reactBar, since, timerPhone, twistBadge } from './common.js';
import { burst } from '../art/a-fx.js';
import { bowArt, mudArt, mudSplash, pullerArt } from '../art/rope.js';

export const meta = {
  id: 'rope',
  get name() { return L('Konopac', 'Tug of War'); },
  emoji: '🪢',
  get rules() {
    return L('Dva tima, jedan konopac. Tapkaj <b>naizmenično levo-desno</b> što brže — samo tako se vuče. Pobednički tim <b>+3</b>, najjače ruke <b>+2</b>.',
      'Two teams, one rope. Tap <b>left-right, alternating</b>, as fast as you can — that’s the only way to pull. Winning team <b>+3</b>, strongest arms <b>+2</b>.');
  },
};

// 🌀 Preokreti (prvi je klasika). `min` = najmanje igrača, `teams` = samo kad se igra u timovima.
const POOL = [
  { id: 'classic', weight: 2, emoji: '🪢', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'gold5', emoji: '⭐', get name() { return L('Zlatnih 5 sekundi', 'Golden 5 seconds'); }, get hint() { return L('Poslednjih 5 s svaki tap vuče DUPLO', 'In the last 5 s every tap pulls DOUBLE'); } },
  { id: 'ffa', min: 3, emoji: '🏁', get name() { return L('Svako za sebe', 'Every one for themselves'); }, get hint() { return L('Nema timova — ko natapka najviše: +3, +2, +1', 'No teams — most taps wins: +3, +2, +1'); } },
  { id: 'sprint', emoji: '⏱️', get name() { return L('Sprint', 'Sprint'); }, get hint() { return L('Samo par sekundi — sve u startu!', 'Just a few seconds — go all out!'); } },
  { id: 'knock', emoji: '🥊', get name() { return L('Nokaut', 'Knockout'); }, get hint() { return L('Pobeda već na pola puta do linije!', 'You win at half the distance!'); } },
  { id: 'swap', min: 4, teams: true, emoji: '🔀', get name() { return L('Izdajnik', 'Traitor'); }, get hint() { return L('Usred runde po jedan iz svakog tima pređe na drugu stranu!', 'Mid-round, one player from each team switches sides!'); } },
];
const twistOf = (g) => POOL.find((t) => t.id === g.twist) ?? POOL[0];

const ROUNDS = 3;
const PULL_MS = 20000; // prosečna runda (stvarna dužina je nasumična: 15–25 s)
const pullMsFor = (twist) => (twist === 'sprint' ? randStep(8000, 11000, 1000) : randStep(15000, 25000, 1000));
const FFA_PTS = [3, 2, 1];
const STEP = 2;          // pomeraj po tapu (deli se veličinom tima)
const MAX_PER_MSG = 12;  // zaštita od „mašine“
const MAX_RATE = 20;     // tapova u sekundi po igraču (više ne može ni najbrži palac)
const BURST = 6;         // malo rezerve za poruke koje stignu zajedno
const COUNTDOWN = 5;     // poslednjih 5 s: veliko odbrojavanje uz pištanje
const WIN = 3;
const MVP = 2;
const TEAMS = {
  red: { get name() { return L('Crveni', 'Red'); }, emoji: '🔴', dir: -1 },
  blue: { get name() { return L('Plavi', 'Blue'); }, emoji: '🔵', dir: 1 },
};

let flushTimer = null;

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------

// Sa troje igrača timovi bi bili 2 na 1, pa umesto toga igraju dvoboji jedan na jedan,
// naizmenično (A–B, B–C, C–A), dok treći navija.
export function start(ctx) {
  const ids = shuffle(ctx.activePlayers().map((p) => p.id));
  const duels = ids.length === 3;
  ctx.state.game = {
    id: 'rope',
    nonce: Math.random().toString(36).slice(2, 7),
    round: 0,
    rounds: ROUNDS,
    duels,
    order: duels ? ids : null,
    step: 'intro',
    teams: { red: [], blue: [] },
    pos: 0,
    taps: {},
    result: null,
    twist: 'classic',
    ko: 100,
    _twists: pickTwists('rope', POOL.filter((t) => (!t.min || ids.length >= t.min) && !(t.teams && duels)), ROUNDS).map((t) => t.id),
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  const ids = shuffle(ctx.activePlayers().map((p) => p.id));
  g.twist = g._twists[g.round - 1] ?? 'classic';
  if ((g.twist === 'ffa' && ids.length < 3) || (g.twist === 'swap' && ids.length < 4)) g.twist = 'classic';
  const order = g.duels ? g.order.filter((id) => ctx.player(id)?.connected) : [];
  g.ffa = g.twist === 'ffa';
  if (g.ffa) {
    g.teams = { red: [], blue: [], all: ids };
  } else if (order.length === 3) {
    const a = order[(g.round - 1) % 3];
    const b = order[g.round % 3];
    g.teams = { red: [a], blue: [b] };
  } else {
    // Nasumični timovi; kad su neparni, nasumično koji tim ima jednog više (tap se deli veličinom tima).
    const half = Math.random() < 0.5 ? Math.ceil(ids.length / 2) : Math.floor(ids.length / 2);
    g.teams = { red: ids.slice(0, half), blue: ids.slice(half) };
  }
  g.ko = g.twist === 'knock' ? 50 : 100;
  g.swap = null;
  g.gold = false;
  g.pos = 0;
  g.taps = Object.fromEntries(ids.map((id) => [id, 0]));
  g.result = null;
  g.count = null;
  g.until = null;
  g.left = null;
  g.step = 'teams';
  ctx.broadcast();
  ctx.after(4500, () => pull(ctx, g.round));
}

function pull(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round) return;
  g.step = 'pull';
  // Vreme vučenja je stvarno (nasumično 15–25 s, sprint 8–11 s), ne skraćuje se u ubrzanom režimu.
  const total = pullMsFor(g.twist);
  g.total = total;
  g.until = performance.now() + total;
  g._startedAt = performance.now();
  g._lead = 0;
  ctx.sound('go');
  ctx.broadcast();
  ctx.after(total / ctx.speed, () => finishRound(ctx, round));
  // Poslednjih 5 s: 5-4-3-2-1 na TV-u i telefonima, uz pištanje. „Zlatnih 5 s“: tapovi vuku duplo.
  for (let k = COUNTDOWN; k >= 1; k--) {
    ctx.after((total - k * 1000) / ctx.speed, () => {
      if (g.round !== round || g.step !== 'pull') return;
      g.count = k;
      if (g.twist === 'gold5') g.gold = true;
      ctx.sound(g.gold && k === COUNTDOWN ? 'cash' : 'count');
      ctx.broadcast();
    });
  }
  // „Izdajnik“: usred runde po jedan iz svakog tima pređe na drugu stranu.
  if (g.twist === 'swap') {
    ctx.after((total * (0.4 + Math.random() * 0.2)) / ctx.speed, () => {
      if (g.round !== round || g.step !== 'pull' || g.teams.red.length < 2 || g.teams.blue.length < 2) return;
      const r = g.teams.red[Math.floor(Math.random() * g.teams.red.length)];
      const b = g.teams.blue[Math.floor(Math.random() * g.teams.blue.length)];
      g.teams = { red: [...g.teams.red.filter((id) => id !== r), b], blue: [...g.teams.blue.filter((id) => id !== b), r] };
      g.swap = { ids: [r, b], seq: (g.swap?.seq ?? 0) + 1 };
      ctx.sound('pass');
      ctx.broadcast();
    });
  }
  if (!g.ffa) heartbeat(ctx, round);
}

// Zvuk prati prednost: što je čvor bliže nečijoj liniji, to je „blip“ viši i češći.
function heartbeat(ctx, round) {
  const g = ctx.state.game;
  if (!g || g.id !== 'rope' || g.round !== round || g.step !== 'pull') return;
  const lead = Math.abs(g.pos);
  ctx.sound('blip', { freq: 260 + lead * 9 });
  // Prelazak 25/50/75: „fiju“ kao kad konopac krene.
  const level = Math.floor(lead / 25);
  if (level > g._lead) ctx.sound('pass');
  g._lead = level;
  ctx.after((700 - lead * 4.5) / ctx.speed, () => heartbeat(ctx, round));
}

const FALSE_START_MS = 1500;
const teamOf = (g, id) => (g.ffa ? (g.teams.all?.includes(id) ? 'ffa' : null) : g.teams.red.includes(id) ? 'red' : g.teams.blue.includes(id) ? 'blue' : null);

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (type !== 'pull' || !g || g.step !== 'pull' || payload?.nonce !== g.nonce || payload.round !== g.round) return;
  const team = teamOf(g, from);
  if (!team) return;
  // Najviše ~20 tapova u sekundi po igraču (računato od početka vučenja).
  const allowed = Math.floor(((performance.now() - g._startedAt) / 1000) * MAX_RATE) + BURST - (g.taps[from] ?? 0);
  const n = Math.max(0, Math.min(MAX_PER_MSG, allowed, Math.floor(Number(payload.n) || 0)));
  if (!n) return;
  g.taps[from] = (g.taps[from] ?? 0) + n;
  if (team !== 'ffa') {
    const mult = g.gold ? 2 : 1;
    g.pos += (n * mult * STEP * TEAMS[team].dir) / g.teams[team].length;
    if (Math.abs(g.pos) >= g.ko) {
      g.pos = Math.sign(g.pos) * g.ko;
      finishRound(ctx, g.round);
      return;
    }
  }
  if (!flushTimer) {
    const nonce = ctx.state.game?.nonce;
    flushTimer = setTimeout(() => { flushTimer = null; if (ctx.state.game?.id === 'rope' && ctx.state.game.nonce === nonce) ctx.broadcast(); }, 120);
  }
}

function finishRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'pull') return;
  ctx.clearTimers();
  clearTimeout(flushTimer);
  flushTimer = null;

  const gained = {};
  let winner = null;
  let mvp = null;
  let mvpTaps = 0;
  let ranking = null;
  if (g.ffa) {
    // Svako za sebe: po broju tapova 3/2/1 (isti broj tapova — isto mesto).
    ranking = g.teams.all.map((id) => [id, g.taps[id] ?? 0]).sort((a, b) => b[1] - a[1]);
    for (const [id, taps] of ranking) {
      const place = ranking.findIndex(([, t]) => t === taps);
      if (taps > 0 && FFA_PTS[place]) gained[id] = FFA_PTS[place];
    }
  } else {
    winner = g.pos < 0 ? 'red' : g.pos > 0 ? 'blue' : null;
    // U dvoboju jedan na jedan nema „najjačih ruku“ — pobednik je već najjači.
    const solo = g.teams.red.length === 1 && g.teams.blue.length === 1;
    [mvp, mvpTaps] = solo ? [] : Object.entries(g.taps).sort((a, b) => b[1] - a[1])[0] ?? [];
    for (const id of winner ? g.teams[winner] : []) gained[id] = (gained[id] ?? 0) + WIN;
    if (mvp && mvpTaps > 0) gained[mvp] = (gained[mvp] ?? 0) + MVP;
  }
  for (const [id, pts] of Object.entries(gained)) {
    const p = ctx.player(id);
    if (p) p.score += pts;
  }
  g.result = { winner, mvp: mvpTaps > 0 ? mvp : null, gained, knockout: !g.ffa && Math.abs(g.pos) >= g.ko, ranking: ranking?.map(([id]) => id) ?? null };
  g.step = 'result';
  g.count = null;
  g.until = null;
  g.left = null;
  ctx.sound('end');
  ctx.broadcast();
  ctx.after(6500, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Koliko se konopac trese: po tome koliko se tapka (tapova u sekundi po igraču), mereno između dva crtanja.
let tug = { key: '', at: 0, total: 0, level: 0 };
function tension(g) {
  const key = `${g.nonce}:${g.round}`;
  const now = performance.now();
  const total = Object.values(g.taps ?? {}).reduce((a, b) => a + b, 0);
  if (tug.key !== key) tug = { key, at: now, total, level: 0 };
  else if (now - tug.at >= 400) {
    const n = Math.max(1, g.teams.red.length + g.teams.blue.length);
    const rate = (((total - tug.total) / (now - tug.at)) * 1000) / n;
    tug = { key, at: now, total, level: rate > 6 ? 3 : rate > 3.5 ? 2 : rate > 0.8 ? 1 : 0 };
  }
  return tug.level;
}

// Scena: konopac sa mašnom, vukači oba tima nagnuti unazad, blato u sredini i zastavice do kojih treba dovući mašnu.
// Sve što se vuče je u jednoj „traci“ koja klizi levo-desno sa g.pos (mašna ide od 38% do 62% širine).
function ropeScene(ctx, g, lead) {
  const n = Math.max(g.teams.red.length, g.teams.blue.length, 1);
  const gap = n > 1 ? Math.min(7, 17 / (n - 1)) : 0;
  const r = g.result;
  const poseOf = (team) => (g.step === 'teams' ? 'idle' : g.step !== 'result' ? 'pull' : r.winner === team ? 'win' : r.winner ? 'lose' : 'idle');
  const side = (team) => g.teams[team].map((id, i) => `
        <span class="rf-slot ${team}" style="--off:${(9 + i * gap).toFixed(1)}; --k:${i}">${pullerArt(ctx.player(id)?.avatar ?? '❔', { team, pose: poseOf(team) })}</span>`).join('');
  const tense = g.step === 'pull' ? tension(g) : 0;
  return `
      <div class="rope-field rf ${n >= 4 ? 'crowd' : ''} lead-${lead} tense-${tense} ${g.ko < 100 ? 'ko-half' : ''} ${g.gold ? 'gold' : ''} ${r?.winner ? `won-${r.winner}` : ''}" style="--ko:${g.ko}; --pf:${n <= 2 ? 1 : n === 3 ? 0.9 : 0.8}">
        <div class="zone red"></div><div class="zone blue"></div>
        <div class="rf-ground"></div>
        <div class="rf-goal red"><i></i></div><div class="rf-goal blue"><i></i></div>
        <div class="rf-mud">${mudArt()}${r?.winner ? mudSplash() : ''}</div>
        <div class="rf-track" style="--pos:${g.pos.toFixed(1)}">
          <div class="rf-rope"><i></i></div>
          ${side('red')}${side('blue')}
          <div class="rf-bow"><b>${bowArt()}</b></div>
        </div>
        ${g.step === 'pull' ? `<div class="rf-go">${burst(L('VUCI!', 'PULL!'), { cls: 'go' })}</div>` : ''}
      </div>`;
}

function teamColumn(ctx, g, team) {
  const t = TEAMS[team];
  return `
    <div class="rope-team ${team} ${g.result?.winner === team ? 'won' : ''}">
      <h2>${t.emoji} ${t.name}</h2>
      <ul>
        ${g.teams[team].map((id) => {
          const p = ctx.player(id);
          const mvp = g.result?.mvp === id;
          return `<li><span class="avatar">${p?.avatar ?? '❔'}</span> ${esc(p?.name ?? '?')}
            ${g.step !== 'teams' ? `<b class="taps">${g.taps[id] ?? 0}</b>` : ''}${mvp ? ' 💪' : ''}</li>`;
        }).join('')}
      </ul>
    </div>`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;

  if (g.step === 'intro') {
    return `
      <section class="game-intro">
        <div class="huge">${meta.emoji}</div>
        <h1>${meta.name}</h1>
        <p class="rules">${meta.rules}</p>
        <p class="muted">${g.duels ? L(`${g.rounds} runde · sa troje: jedan na jedan, naizmenično — treći navija`, `${g.rounds} rounds · with three: one on one, taking turns — the third cheers`) : L(`${g.rounds} runde · timovi se mešaju svake runde`, `${g.rounds} rounds · teams reshuffle every round`)} · ${L('15–25 s po rundi, uz preokrete 🌀', '15–25 s per round, with twists 🌀')}</p>
      </section>`;
  }

  const label = `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;
  const lead = Math.min(3, Math.floor(Math.abs(g.pos) / 25)); // 0..3: koliko se čvor trese
  let title = g.duels ? `<h1>${L('Jedan na jedan!', 'One on one!')}</h1>` : `<h1>${L('Timovi!', 'Teams!')}</h1>`;
  if (g.step === 'pull') title = `<h1 class="rope-go">${L('VUCI! 💪', 'PULL! 💪')}</h1>`;
  if (g.step === 'result') {
    const r = g.result;
    title = r.winner
      ? `<h1>${TEAMS[r.winner].emoji} ${L(`${TEAMS[r.winner].name} pobeđuju${r.knockout ? ' — nokaut!' : '!'}`, `Team ${TEAMS[r.winner].name} wins${r.knockout ? ' — knockout!' : '!'}`)}</h1>`
      : `<h1>${L('Nerešeno 🤝', 'It’s a draw 🤝')}</h1>`;
  }

  // Traka vremena: kreće kad se pojavi (početak vučenja), ne računa se iznova pri osvežavanju.
  const timer = g.step === 'pull' ? `<div class="word-timer rope-timer" data-key="t${g.round}"><div style="animation-duration:${g.total ?? PULL_MS}ms"></div></div>` : '';
  const count = g.step === 'pull' && g.count ? `<div class="rope-count tv ${g.gold ? 'gold' : ''}" data-key="c${g.count}">${g.gold ? '×2 ' : ''}${g.count}</div>` : '';
  if (g.ffa) return renderFfa(ctx, g, label, timer, count);
  // „Izdajnik“: veliki natpis ko je prešao (jednom, za svaku zamenu).
  const sw = g.swap && g.step === 'pull' ? `<div class="statue-splash rope-swap" data-seq="sw${g.round}:${g.swap.seq}"><span class="drops">🔀</span><b>${g.swap.ids.map((id) => `${ctx.player(id)?.avatar ?? ''} ${esc(ctx.player(id)?.name ?? '?')}`).join(' ↔ ')}</b><span>${L('menjaju strane!', 'switch sides!')}</span></div>` : '';
  return `
    <section class="rope-live">
      ${label}
      ${twistBadge(twistOf(g), g.step === 'teams')}
      ${title}
      ${timer}
${ropeScene(ctx, g, lead)}
      ${count}
      <div class="rope-teams">${teamColumn(ctx, g, 'red')}${teamColumn(ctx, g, 'blue')}</div>
      ${g.step === 'result' && g.result.mvp ? `<p class="muted">💪 ${L('Najjače ruke', 'Strongest arms')}: ${ctx.player(g.result.mvp)?.avatar ?? ''} ${esc(ctx.player(g.result.mvp)?.name ?? '')} (+${MVP})</p>` : ''}
      ${sw}
    </section>`;
}

// 🏁 „Svako za sebe“: svako ima svoju stazu; traka ide do najboljeg (najviše tapova = 100%).
function renderFfa(ctx, g, label, timer, count) {
  const ids = g.teams.all ?? [];
  const best = Math.max(1, ...ids.map((id) => g.taps[id] ?? 0));
  const order = g.step === 'result' ? g.result.ranking : ids;
  const lanes = order.map((id) => {
    const p = ctx.player(id);
    const taps = g.taps[id] ?? 0;
    const pts = g.result?.gained?.[id];
    return `
      <li class="ffa-lane ${pts ? 'won' : ''}">
        <span class="avatar">${p?.avatar ?? '❔'}</span>
        <span class="name">${esc(p?.name ?? '?')}</span>
        <span class="ffa-track"><i style="width:${Math.round((taps / best) * 100)}%"></i></span>
        <b class="taps">${g.step === 'teams' ? '' : taps}</b>
        ${pts ? `<span class="pts plus">+${pts}</span>` : ''}
      </li>`;
  }).join('');
  const title = g.step === 'pull' ? `<h1 class="rope-go">${L('TAPKAJ! 💪', 'TAP! 💪')}</h1>`
    : g.step === 'result' ? `<h1>🏁 ${L('Najjače ruke', 'Strongest arms')}: ${ctx.player(g.result.ranking?.[0])?.avatar ?? ''} ${esc(ctx.player(g.result.ranking?.[0])?.name ?? '')}</h1>`
      : `<h1>${L('Svako za sebe!', 'Every one for themselves!')}</h1>`;
  return `
    <section class="rope-live ffa">
      ${label}
      ${twistBadge(twistOf(g), g.step === 'teams')}
      ${title}
      ${timer}
      ${count}
      <ol class="ffa-lanes">${lanes}</ol>
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

function flush(pc, key) {
  const { local } = pc;
  const g = pc.state?.game;
  // Igra (ili runda) je gotova — ugasi slanje.
  if (pc.state?.phase !== 'game' || !g || g.id !== 'rope' || `${g.nonce}:${g.round}` !== key || g.step === 'result') {
    clearInterval(local.sender);
    local.sender = null;
    return;
  }
  if (!local.pending || g.step !== 'pull') return;
  const n = Math.min(MAX_PER_MSG, local.pending);
  local.pending -= n;
  pc.send('pull', { nonce: g.nonce, round: g.round, n });
}

// Online soba (bez table): ko je sa mnom, a ko protiv mene.
function sidesView(g, players, team, me) {
  const chip = (id) => { const p = players.find((x) => x.id === id); return `<span class="rs-p ${id === me ? 'me' : ''}"><span class="avatar">${p?.avatar ?? '❔'}</span>${esc(p?.name ?? '?')}</span>`; };
  if (team === 'ffa') return `<div class="rope-sides"><div class="rs-row">${(g.teams.all ?? []).map(chip).join('')}</div></div>`;
  const other = team === 'red' ? 'blue' : 'red';
  return `
    <div class="rope-sides">
      <div class="rs-row ${team}"><b>${TEAMS[team].emoji} ${L('Tvoj tim', 'Your team')}</b>${g.teams[team].map(chip).join('')}</div>
      <div class="rs-row ${other}"><b>${TEAMS[other].emoji} ${L('Protiv', 'Against')}</b>${g.teams[other].map(chip).join('')}</div>
    </div>`;
}

// Tabela posle runde na telefonu (online soba): za koga je vukao i koliko.
export function roundNote(g, p) {
  const team = teamOf(g, p.id);
  if (!team) return L('📣 navija', '📣 cheering');
  const taps = g.taps?.[p.id] ?? 0;
  return `${TEAMS[team]?.emoji ?? '🏁'} ${L(`${taps} tapova`, `${taps} taps`)}${g.result?.mvp === p.id ? ' 💪' : ''}`;
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) {
    local.key = key;
    local.pending = 0;
    local.mine = 0;
    local.lastSide = null;
    clearInterval(local.sender);
    local.sender = setInterval(() => flush(pc, key), 150);
  }

  if (g.step === 'intro') {
    return `
      <section class="tap-zone intro">
        <div class="huge">${meta.emoji}</div>
        <h2>${meta.name}</h2>
        <p>${meta.rules}</p>
        <p class="muted">${L('Dva palca, levo-desno-levo-desno 🚣', 'Two thumbs, left-right-left-right 🚣')}</p>
      </section>`;
  }

  const team = teamOf(g, id);
  const tw = twistOf(g);
  if (!team) {
    const P = (pid) => pc.state.players.find((p) => p.id === pid);
    const [a] = g.teams.red;
    const [b] = g.teams.blue;
    return g.duels && g.step !== 'result'
      ? `<section class="tap-zone intro"><div class="huge">📣</div><h2>${L('Navijaj!', 'Cheer!')}</h2><p>${L(`Sad vuku ${P(a)?.avatar ?? ''} ${esc(P(a)?.name ?? '')} i ${P(b)?.avatar ?? ''} ${esc(P(b)?.name ?? '')}`, `Now pulling: ${P(a)?.avatar ?? ''} ${esc(P(a)?.name ?? '')} and ${P(b)?.avatar ?? ''} ${esc(P(b)?.name ?? '')}`)}</p><p class="muted">${L('Ti si u sledećoj rundi', 'You’re up next round')}</p>${reactBar()}</section>`
      : `<section class="tap-zone intro"><div class="huge">📣</div><h2>${L('Navijaj!', 'Cheer!')}</h2><p class="muted">${L('Igraš od sledeće runde', 'You play from next round')}</p>${reactBar()}</section>`;
  }
  const t = TEAMS[team] ?? { emoji: '🏁', name: '', dir: 0 };

  if (g.step === 'teams') {
    return `
      <section class="tap-zone rope-phone ${team} ready ${pc.state.online ? 'sided' : ''}">
        <div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>
        ${twistBadge(tw, true)}
        ${pc.state.online ? '' : `<div class="huge">${t.emoji}</div>`}
        <h2>${pc.state.online ? `${t.emoji} ` : ''}${team === 'ffa' ? L('Svako za sebe!', 'Every one for themselves!') : L(`Ti si u timu ${t.name}!`, `You’re on Team ${t.name}!`)}</h2>
        ${pc.state.online ? sidesView(g, pc.state.players, team, id) : ''}
        <p>${local.early === g.round ? L('⛔ Prerano! Kasniš na startu.', '⛔ Too early! You start late.') : L('Spremi oba palca — čekaj VUCI! 👍👍', 'Thumbs ready — wait for PULL! 👍👍')}</p>
        <div class="oars waiting">
          <button class="oar" data-rope="L" disabled>${L('LEVO', 'LEFT')}</button>
          <button class="oar" data-rope="R" disabled>${L('DESNO', 'RIGHT')}</button>
        </div>
      </section>`;
  }

  if (g.step === 'result') {
    const r = g.result;
    const won = r.winner === team;
    const pts = r.gained[id] ?? 0;
    if (team === 'ffa') {
      const place = (r.ranking ?? []).indexOf(id) + 1;
      return `
      <section class="tap-zone result">
        <div class="huge">${['🥇', '🥈', '🥉'][place - 1] ?? '😅'}</div>
        <h2>${L(`${place}. mesto`, `Place #${place}`)}</h2>
        <p>${L('Tvojih tapova', 'Your taps')}: <b>${g.taps[id] ?? 0}</b></p>
        <p class="pts-big">+${pts}</p>
      </section>`;
    }
    return `
      <section class="tap-zone result">
        <div class="huge rope-end ${!r.winner ? '' : won ? 'won' : 'lost'}">${!r.winner ? '🤝' : `${pullerArt(pc.state.players.find((p) => p.id === id)?.avatar ?? '🙂', { team: 'red', pose: won ? 'win' : 'lose' })}<i>${won ? '🏆' : mudArt()}</i>`}</div>
        <h2>${!r.winner ? L('Nerešeno', 'Draw') : won ? L('Pobeda!', 'Victory!') : L('Izvukli su vas…', 'They pulled you over…')}</h2>
        <p>${L('Tvojih tapova', 'Your taps')}: <b>${g.taps[id] ?? 0}</b>${r.mvp === id ? L(' — najjače ruke 💪', ' — strongest arms 💪') : ''}</p>
        <p class="pts-big">+${pts}</p>
      </section>`;
  }

  // pull
  // Ko je tapkao pre znaka (lažni start), prvih 1,5 s ne može da vuče.
  if (local.pullRound !== g.round) {
    local.pullRound = g.round;
    local.lockUntil = local.early === g.round ? performance.now() + FALSE_START_MS : 0;
    if (local.lockUntil) setTimeout(() => pc.render(), FALSE_START_MS + 30);
  }
  if (local.lockUntil > performance.now()) {
    return `
      <section class="tap-zone rope-phone ${team} ready">
        <div class="huge">⛔</div>
        <h2>${L('Lažni start!', 'False start!')}</h2>
        <p>${L('Sačekaj sekund…', 'Wait a second…')}</p>
      </section>`;
  }
  const mine = (g.pos * t.dir); // > 0 znači da moj tim vodi
  // „Izdajnik“: telefon onoga ko je upravo prešao zavibrira (nova boja ekrana kaže za koga sad vuče).
  if (g.swap?.ids.includes(id) && local.swapSeen !== `${key}:${g.swap.seq}`) { local.swapSeen = `${key}:${g.swap.seq}`; navigator.vibrate?.([200, 100, 200]); }
  const rank = team === 'ffa' ? [...g.teams.all].sort((a, b) => (g.taps[b] ?? 0) - (g.taps[a] ?? 0)).indexOf(id) + 1 : 0;
  const status = team === 'ffa' ? L(`Ti si ${rank}. 💪`, `You’re #${rank} 💪`)
    : mine > 5 ? L('Vodite! 💪', 'You’re winning! 💪') : mine < -5 ? L('Gubite — JAČE! 😤', 'You’re losing — HARDER! 😤') : L('Izjednačeno!', 'Neck and neck!');
  const swapped = g.swap?.ids.includes(id) ? `<p class="rope-swapped">🔀 ${L(`Sad vučeš za ${t.emoji} ${t.name}!`, `You now pull for ${t.emoji} ${t.name}!`)}</p>` : '';
  return `
    <section class="tap-zone rope-phone ${team} ${g.gold ? 'gold' : ''}" data-last="${local.lastSide ?? ''}">
      ${timerPhone(g, local)}
      ${g.count ? `<div class="rope-count phone" style="--since:${since(local, 'rope-count', `${key}:${g.count}`)}">${g.gold ? '×2 ' : ''}${g.count}</div>` : ''}
      ${g.twist !== 'classic' ? `<div class="statue-tw rope-tw">${tw.emoji} ${tw.name}</div>` : ''}
      ${team === 'ffa' ? '' : `<div class="rope-mini"><i class="rm-mud"></i><div class="knot" style="left:${50 + g.pos / 2}%">${bowArt()}</div></div>`}
      ${swapped}
      <p class="rope-status">${status}</p>
      <div class="rope-me ${team}">${pullerArt(pc.state.players.find((p) => p.id === id)?.avatar ?? '🙂', { team: 'red', pose: 'me' })}</div>
      <div class="oars">
        <button class="oar ${local.lastSide === 'L' ? 'used' : ''}" data-rope="L">${L('LEVO', 'LEFT')}</button>
        <button class="oar ${local.lastSide === 'R' ? 'used' : ''}" data-rope="R">${L('DESNO', 'RIGHT')}</button>
      </div>
      <p class="muted"><span id="my-taps">${local.mine}</span> ${L('tapova', 'taps')}</p>
    </section>`;
}

export function playerTap(pc, event) {
  const side = event?.target?.closest?.('[data-rope]')?.dataset.rope;
  const g = pc.state.game;
  const { local } = pc;
  // Tapkanje pre znaka „VUCI!“ = lažni start (kazna na početku runde).
  if (g?.step === 'teams' && teamOf(g, pc.id) && local.early !== g.round) {
    local.early = g.round;
    navigator.vibrate?.(200);
    pc.render();
    return;
  }
  if (!side || !g || g.step !== 'pull' || !teamOf(g, pc.id)) return;
  if (local.lockUntil > performance.now()) return;
  if (side === local.lastSide) {
    navigator.vibrate?.(60); // isti palac dvaput — ne računa se
    return;
  }
  local.lastSide = side;
  local.pending += 1;
  local.mine += 1;
  // Bez celog ponovnog crtanja: samo brojač i koje dugme je „potrošeno“.
  document.getElementById('my-taps')?.replaceChildren(String(local.mine));
  document.querySelectorAll('.oar').forEach((el) => el.classList.toggle('used', el.dataset.rope === side));
  document.querySelector('.rope-phone')?.setAttribute('data-last', side); // vukač na ekranu cimne pri svakom tapu
}
