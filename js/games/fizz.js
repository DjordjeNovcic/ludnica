// 🍾 Šampanjac
// Svi mućkaju telefon što jače mogu. Svakom na tabli raste pritisak u boci — kome prvom
// izleti čep, pobeđuje rundu.
// Raznolikost: koliko mućkova treba za čep i koliko traje runda su nasumični svake runde, a runde
// imaju preokrete: 🚦 crveno-zeleno, 🕳️ boca curi, 🏃 sprint, 🏔️ maraton, 🙈 naslepo, 🙃 naopako.
// Mućkanje broji sam telefon (senzor pokreta); bez senzora se tapka po ekranu (📳/👆 na TV-u).
// Pobednik runde: najkraće vreme do čepa koje izmeri SAM telefon. Kad prvi javi čep, glavni
// ekran čeka još GRACE ms na ostale javke (da sporija mreža ne odluči).
import { esc } from '../ui.js';
import { L } from '../i18n.js';
import { P, intro, introPhone, pickTwists, randStep, reactBar, startTimer, stopTimer, timerHost, twistBadge } from './common.js';
import { fakeShake, handlePerm, listenMotion, motion, onMotion, permButton, sensorNote } from './motion.js';
import { bottleArt, fizzleFx, gaugeArt, sprayFx } from '../art/fizz.js';
import { burstWord, flash, heroIntro } from '../art/c1fx.js';

// Pravila; u online sobi (bez TV-a) table nema — boca je na samom telefonu.
const rulesText = (online = false) => L(
  `<b>Mućkaj telefon</b> što jače možeš! ${online ? 'Raste ti' : 'Na tabli ti raste'} pritisak u boci — kome prvom <b>izleti čep</b>, dobija <b>+3</b>, drugi <b>+2</b>, treći <b>+1</b>. Drži telefon čvrsto! 😅`,
  `<b>Shake your phone</b> as hard as you can! Your bottle builds pressure${online ? '' : ' on the board'} — first to <b>pop the cork</b> gets <b>+3</b>, second <b>+2</b>, third <b>+1</b>. Hold on tight! 😅`,
);

export const meta = {
  id: 'fizz',
  emoji: '🍾',
  blitz: true,
  get name() { return L('Šampanjac', 'Champagne'); },
  get rules() { return rulesText(); },
};

const ROUNDS = 3;
const POINTS = [3, 2, 1];
const MAX_PER_MSG = 14; // zaštita od „čudnih“ skokova
const RATE = 13;        // najviše mućkova u sekundi (senzor broji najviše ~12/s, tapkanje ~7/s)
const BURST = 8;        // malo prostora preko toga (mreža zna da „zgusne“ poruke)
const GRACE = 300;      // ms posle prvog čepa — čekamo javke sa sporijih telefona
const TRUST = 1000;     // vreme sa telefona sme da bude najviše toliko bolje od onoga što vidi glavni ekran
const READY_MS = 2400;
const RED_GRACE = 400;  // 🚦 ms posle crvenog kad mućkanje još ne kažnjava (reakcija)
const LEAK = 4;         // 🕳️ koliko mućkova u sekundi iscuri kad ne mućkaš

export const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🍾', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'redlight', emoji: '🚦', get name() { return L('Crveno-zeleno', 'Red light, green light'); }, get hint() { return L('Na 🔴 NE mućkaj — svaki mućak tada ispušta pritisak', 'On 🔴 DON’T shake — every shake then loses pressure'); } },
  { id: 'leak', emoji: '🕳️', get name() { return L('Boca curi', 'Leaky bottle'); }, get hint() { return L('Čim staneš, pritisak pada', 'Stop for a moment and the pressure drops'); } },
  { id: 'sprint', emoji: '🏃', get name() { return L('Sprint', 'Sprint'); }, get hint() { return L('Mala boca — za par sekundi je gotovo', 'A tiny bottle — over in seconds'); } },
  { id: 'marathon', emoji: '🏔️', get name() { return L('Maraton', 'Marathon'); }, get hint() { return L('Ogromna boca — izdrži!', 'A huge bottle — keep going!'); } },
  { id: 'blind', emoji: '🙈', get name() { return L('Naslepo', 'Blind'); }, get hint() { return L('Ne vidi se koliko je ko napumpao', 'Nobody can see the pressure'); } },
  { id: 'upside', emoji: '🙃', get name() { return L('Naglavačke', 'Upside down'); }, get hint() { return L('Mućkaj sa telefonom okrenutim naopako (bez senzora: tapkaj)', 'Shake with your phone upside down (no sensors: tap)'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g.twist) ?? TWISTS[0];

let flush = null;


export function start(ctx) {
  const twists = pickTwists('fizz', TWISTS, ROUNDS).map((t) => t.id);
  ctx.state.game = { id: 'fizz', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds: ROUNDS, step: 'intro', _twists: twists };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

// 🚦 Raspored svetla: [od, do] ms crvenih perioda (isti za sve).
function lights(ms) {
  const red = [];
  let t = randStep(1500, 3000, 100);
  while (t < ms - 1000) {
    const len = randStep(1200, 2200, 100);
    red.push([t, Math.min(ms, t + len)]);
    t += len + randStep(1500, 3500, 100);
  }
  return red;
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g.ids = ctx.activePlayers().map((p) => p.id);
  const twist = g._twists[g.round - 1] ?? 'classic';
  const goal = twist === 'sprint' ? randStep(14, 22) : twist === 'marathon' ? randStep(110, 150) : randStep(35, 90);
  const ms = twist === 'sprint' ? 7000 : twist === 'marathon' ? 22000 : randStep(12000, 16000, 1000);
  Object.assign(g, { twist, goal, ms, red: twist === 'redlight' ? lights(ms) : null, n: {}, _n: {}, _up: {}, winner: null, result: null, closing: false, _times: {} });
  if (twist === 'classic') return go(ctx);
  g.step = 'ready';
  stopTimer(g);
  ctx.sound('count');
  ctx.broadcast();
  ctx.after(READY_MS, () => go(ctx));
  return undefined;
}

function go(ctx) {
  const g = ctx.state.game;
  g.step = 'shake';
  startTimer(ctx, g, g.ms);
  g._startedAt = performance.now();
  ctx.sound('go');
  ctx.broadcast();
  const round = g.round;
  // 🚦 Zvuk na promenu svetla (crveno = zujalica, zeleno = znak).
  for (const [a, b] of g.red ?? []) {
    ctx.after(a, () => { if (g.round === round && g.step === 'shake') { ctx.sound('fake'); ctx.broadcast(); } });
    ctx.after(b, () => { if (g.round === round && g.step === 'shake') { ctx.sound('go'); ctx.broadcast(); } });
  }
  ctx.after(g.ms, () => finishRound(ctx, round));
}

export const isRed = (g, t) => !!g.red?.some(([a, b]) => t >= a && t < b);

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (type !== 'fizz' || !g || g.step !== 'shake' || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids.includes(from)) return;
  const prev = g._n[from] ?? 0;
  const hostMs = performance.now() - g._startedAt;
  // Pritisak može i da padne (🚦 crveno, 🕳️ curenje), ali ne može da skoči: najviše MAX_PER_MSG po
  // poruci, i ukupno ne više rasta nego što se stigne izmućkati od početka runde (RATE/s + BURST).
  const budget = Math.max(0, Math.floor((hostMs / 1000) * RATE + BURST) - (g._up[from] ?? 0));
  const n = Math.max(0, Math.min(prev + Math.min(MAX_PER_MSG, budget), Math.round(Number(payload.n) || 0)));
  if (n > prev) g._up[from] = (g._up[from] ?? 0) + n - prev;
  g._n[from] = Math.max(n, g._times[from] != null ? g.goal : 0);
  // 🙈 Naslepo: pritisak ostaje samo kod glavnog ekrana do kraja runde.
  if (g.twist !== 'blind') g.n[from] = g._n[from];
  if (n >= g.goal && g._times[from] == null) {
    // Vreme do čepa sa telefona (bez kašnjenja mreže), ali ne „bolje“ od TRUST u odnosu na glavni ekran.
    const phoneMs = Math.max(0, Number(payload.ms) || hostMs);
    g._times[from] = Math.min(hostMs, Math.max(phoneMs, hostMs - TRUST));
    if (!g.closing) {
      g.closing = true;
      const round = g.round;
      setTimeout(() => { if (ctx.state.game === g && ctx.state.phase === 'game') finishRound(ctx, round); }, GRACE); // pravo vreme
    }
  }
  // Tabla se osvežava najviše ~6 puta u sekundi.
  flush ??= setTimeout(() => { flush = null; if (ctx.state.game === g && g.step === 'shake') ctx.broadcast(); }, 160);
  return undefined;
}

function finishRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'shake') return;
  ctx.clearTimers();
  stopTimer(g);
  g.n = { ...g._n }; // 🙈 sada se vidi i koliko je ko namućkao
  // Ko je stigao do čepa — po vremenu sa telefona; ostali po tome koliko su namućkali.
  const t = (id) => g._times[id] ?? Infinity;
  const ranked = [...g.ids].sort((a, b) => t(a) - t(b) || (g.n[b] ?? 0) - (g.n[a] ?? 0));
  g.winner = Number.isFinite(t(ranked[0])) ? ranked[0] : null;
  const same = (a, b) => t(a) === t(b) && (g.n[a] ?? 0) === (g.n[b] ?? 0);
  const gained = {};
  let place = 0;
  ranked.forEach((id, i) => {
    if (i > 0 && !same(id, ranked[i - 1])) place = i;
    const pts = (g.n[id] ?? 0) > 0 ? POINTS[place] ?? 0 : 0;
    gained[id] = pts;
    const p = ctx.player(id);
    if (p) p.score += pts;
  });
  g.result = { ranked, gained, times: Object.fromEntries(Object.entries(g._times).map(([id, ms]) => [id, Math.round(ms)])) };
  g.step = 'pop';
  ctx.sound(g.winner ? 'bang' : 'end');
  ctx.broadcast();
  ctx.after(4500, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Lice boce: što je pritisak veći, to je uplašenija; na kraju srećna (čep izleteo) ili tužna (izduvala se).
const moodOf = (v, done = false, popped = false) => (done ? (popped ? 'happy' : 'sad') : v >= 75 ? 'panic' : v >= 40 ? 'nervous' : '');
const pct = (g, id) => Math.min(100, Math.round(((g.n?.[id] ?? 0) / g.goal) * 100));
// Glavni ekran: da li je sad crveno (po vremenu od početka runde).
const hostRed = (g) => g.step === 'shake' && g.red && g._startedAt != null && isRed(g, performance.now() - g._startedAt);

// Vreme do čepa („3,42“ / “3.42”) i naslov kad čep nikome nije izleteo — isto na TV-u i na telefonu.
const sec = (ms) => L((ms / 1000).toFixed(2).replace('.', ','), (ms / 1000).toFixed(2));
const noPopText = () => L('Vreme! Niko nije izbacio čep 😮‍💨', 'Time! Nobody popped the cork 😮‍💨');

// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// (\u00A0 = razmak koji se ne lomi, da „s“ ne ostane samo u drugom redu.)
export function roundNote(g, p) {
  if (!g.ids?.includes(p.id)) return '';
  const ms = g.result?.times?.[p.id];
  if (ms != null) return L(`🍾 čep izleteo za ${sec(ms)}\u00A0s`, `🍾 popped in ${sec(ms)}\u00A0s`);
  if (!(g.goal > 0)) return '';
  const v = pct(g, p.id); // koliko je boca ostala napumpana (na TV-u: nivo pene u boci)
  return v > 0 ? L(`😮‍💨 ${v}% pritiska`, `😮‍💨 ${v}% pressure`) : L('💤 prazna boca', '💤 empty bottle');
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return heroIntro(intro(meta, L(`${g.rounds} runde · svaka boca je drugačija · i preokreti 🌀 · telefon čvrsto u šaku!`, `${g.rounds} rounds · every bottle is different · plus twists 🌀 · grip your phone!`)), `<span class="fz-hero" style="--p:.62">${bottleArt({ mood: 'nervous' })}</span>`);
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>${twistBadge(twistOf(g), g.step === 'ready')}`;
  const order = g.step === 'pop' ? g.result.ranked : g.ids;
  const hide = g.twist === 'blind' && g.step !== 'pop';
  const bottles = order.map((id, i) => {
    const pl = P(players, id);
    const done = g.step === 'pop';
    const popped = done && g.result.times?.[id] != null;
    const win = done && g.winner === id;
    const v = hide ? 0 : pct(g, id);
    return `
      <div class="fizz-bottle ${popped ? 'popped' : ''} ${win ? 'win' : ''} ${done && !popped ? 'flat' : ''}" data-key="${esc(id)}" style="--i:${i}; --p:${v / 100}">
        <div class="fz-stand">
          <div class="c1-jolt fz-jolt j${(g.n?.[id] ?? 0) % 4}">${bottleArt({ avatar: pl?.avatar ?? '', mood: moodOf(v, done, popped), blind: hide })}</div>
          ${popped ? sprayFx(win) : done ? fizzleFx() : ''}${win ? burstWord(L('PUF!', 'POP!'), 'fz-word') : ''}
        </div>
        <b>${pl?.avatar ?? ''} ${esc(pl?.name ?? '')} <span class="fizz-how" title="${pl?.sensor === 'ok' ? L('mućka', 'shakes') : L('tapka', 'taps')}">${pl?.sensor === 'ok' ? '📳' : '👆'}</span></b>
        ${done ? `<span class="pts ${g.result.gained[id] ? 'plus' : ''}">+${g.result.gained[id]}</span>${g.result.times?.[id] != null ? `<small>${sec(g.result.times[id])} s</small>` : ''}` : `<small>${hide ? '?' : `${v}%`}</small>`}
      </div>`;
  }).join('');
  const w = P(players, g.winner);
  const red = hostRed(g);
  const title = g.step === 'pop' ? (w ? `🍾 ${L('PUF!', 'POP!')} ${w.avatar} ${esc(w.name)}` : noPopText())
    : g.step === 'ready' ? L('Spremi se… 🍾', 'Get ready… 🍾') : red ? L('🔴 STANI!', '🔴 STOP!') : g.red ? L('🟢 MUĆKAJ!', '🟢 SHAKE!') : L('MUĆKAJ! 🍾', 'SHAKE! 🍾');
  return `
    <section class="talk-live fizz-live ${g.step === 'ready' ? 'ready' : g.step} ${red ? 'red' : ''} ${g.step === 'pop' && w ? 'boom' : ''}" data-twist="${g.twist}">${label}
      <h1>${title}</h1>
      ${g.step === 'shake' ? timerHost(g) : ''}
      ${g.step !== 'pop' && g.goal ? `<p class="muted">${hide ? L('Cilj: ❓ mućkova', 'Goal: ❓ shakes') : L(`Cilj: ${g.goal} mućkova`, `Goal: ${g.goal} shakes`)}</p>` : ''}
      <div class="fizz-row ${order.length > 8 ? 'crowd' : order.length > 6 ? 'many' : ''}">${bottles}</div>
      ${g.step === 'pop' && w ? flash() : ''}
    </section>`;
}

// --- telefon ----------------------------------------------------------------
let cur = null; // igrač koji trenutno mućka (za brojanje)
let wired = false;
let loop = null;

// Telefon crta sam (bez čekanja na stanje): nivo pene, kazaljka, lice boce i trzaj na svaki mućak.
const paint = (pc, jolt = false) => {
  const g = pc.state.game;
  const { local } = pc;
  const blind = g.twist === 'blind';
  const p = Math.min(1, (local.n ?? 0) / g.goal);
  const box = document.getElementById('fizz-me');
  if (box) {
    box.style.setProperty('--p', blind ? 0 : p.toFixed(3));
    const art = box.querySelector('.fz-bottle');
    const mood = blind ? '' : moodOf(p * 100);
    const was = art?.classList.contains('panic') ? 'panic' : art?.classList.contains('nervous') ? 'nervous' : '';
    if (art && was !== mood) { art.classList.remove('nervous', 'panic'); if (mood) art.classList.add(mood); }
    const j = box.querySelector('.fz-jolt');
    if (j && jolt) { local.jolt = ((local.jolt ?? 0) + 1) % 4; local.joltAt = performance.now(); j.className = `c1-jolt fz-jolt j${local.jolt}`; j.style.animationDelay = '0ms'; }
  }
  const num = document.getElementById('fizz-n');
  if (num) num.textContent = blind ? '❓' : `${Math.round(p * 100)}%`;
};

function report(pc, force = false) {
  const g = pc.state.game;
  const { local } = pc;
  const now = performance.now();
  if (local.n >= g.goal && local.doneMs == null) local.doneMs = Math.round(now - local.startAt); // vreme do čepa meri telefon
  if (force || now - (local.sentAt ?? 0) > 220 || (local.n >= g.goal && !local.doneSent)) {
    local.sentAt = now;
    if (local.n >= g.goal) local.doneSent = true;
    pc.send('fizz', { nonce: g.nonce, round: g.round, n: local.n, ms: local.doneMs });
  }
}

function wire() {
  if (wired) return;
  wired = true;
  onMotion((kind) => {
    if (kind !== 'shake' || !cur) return;
    const pc = cur;
    const g = pc.state?.game;
    if (!g || g.id !== 'fizz' || g.step !== 'shake' || !g.ids.includes(pc.id)) return;
    const { local } = pc;
    if (local.doneMs != null) return;
    const t = performance.now() - local.startAt;
    local.lastShake = performance.now();
    // 🙃 Naglavačke: sa senzorom se broji samo kad je telefon okrenut naopako.
    if (g.twist === 'upside' && motion.ok && motion.gravOk && motion.gy > -3) { local.wrong = (local.wrong ?? 0) + 1; return; }
    // 🚦 Crveno: mućkanje ispušta pritisak (posle kratke reakcije).
    if (g.red && isRed(g, t) && isRed(g, t - RED_GRACE)) local.n = Math.max(0, (local.n ?? 0) - 1);
    else local.n = (local.n ?? 0) + 1;
    paint(pc, true);
    report(pc);
  });
}

// Petlja telefona: 🚦 svetlo i 🕳️ curenje (zavise samo od vremena).
function startLoop() {
  if (loop) return;
  loop = setInterval(() => {
    const pc = cur;
    const g = pc?.state?.game;
    if (!g || g.id !== 'fizz' || g.step !== 'shake' || !g.ids.includes(pc.id)) { clearInterval(loop); loop = null; return; }
    const { local } = pc;
    const now = performance.now();
    const t = now - local.startAt;
    const zone = document.querySelector('.fizz-phone');
    const red = isRed(g, t);
    if (zone && zone.classList.contains('red') !== red) {
      zone.classList.toggle('red', red);
      const word = document.getElementById('fizz-word');
      if (word) word.textContent = red ? L('🔴 STANI!', '🔴 STOP!') : L('🟢 MUĆKAJ!', '🟢 SHAKE!');
      navigator.vibrate?.(red ? [60, 40, 60] : 40);
    }
    if (g.twist === 'leak' && local.doneMs == null && local.n > 0 && now - (local.lastShake ?? 0) > 400) {
      local.leak = (local.leak ?? 0) + LEAK * 0.1;
      if (local.leak >= 1) { local.n = Math.max(0, local.n - Math.floor(local.leak)); local.leak %= 1; paint(pc); report(pc); }
    }
  }, 100);
}

export function renderPlayer(pc) {
  listenMotion();
  wire();
  cur = pc;
  const g = pc.state.game;
  const { local, id } = pc;
  if (g.step === 'intro') {
    return heroIntro(introPhone(pc.state.online ? { ...meta, rules: rulesText(true) } : meta, L('Drži telefon čvrsto i mućkaj kao šejker!', 'Grip your phone and shake it like a cocktail shaker!')), `<span class="fz-hero" style="--p:.62">${bottleArt({ mood: 'nervous' })}</span>`)
      .replace('</section>', `${permButton()}${sensorNote()}</section>`);
  }
  if (!g.ids.includes(id)) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', "You're in from the next round")}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  const key = `${g.nonce}:${g.round}:${g.step === 'ready' ? 'r' : 'go'}`;
  if (local.key !== key) { local.key = key; local.n = 0; local.sentAt = 0; local.doneMs = null; local.doneSent = false; local.leak = 0; local.lastShake = 0; local.startAt = performance.now(); }
  const tw = twistOf(g);
  const mine = P(pc.state.players, id)?.avatar ?? '';
  if (g.step === 'pop') {
    const me = g.winner === id;
    const pts = g.result.gained[id] ?? 0;
    const popped = g.result.times?.[id] != null;
    return `
      <section class="tap-zone done fizz-done ${pts ? 'ok' : 'out'} ${me ? 'win' : ''}">
        <div class="huge fz-me ${popped ? 'popped' : 'flat'}" style="--p:${popped ? 1 : Math.min(1, (g.n?.[id] ?? 0) / g.goal).toFixed(2)}">${bottleArt({ avatar: mine, mood: popped ? 'happy' : 'sad' })}${popped ? sprayFx(me) : fizzleFx()}${me ? burstWord(L('PUF!', 'POP!'), 'fz-word') : ''}</div>
        <h2>${me ? L('Čep je izleteo!', 'The cork flew!') : L(`${g.result.ranked.indexOf(id) + 1}. mesto`, `Place #${g.result.ranked.indexOf(id) + 1}`)}</h2>
        ${pc.state.online && !g.winner ? `<p class="muted">${noPopText()}</p>` : ''}
        <p class="pts-big">+${pts}</p>
      </section>`;
  }
  if (g.step === 'ready') {
    return `<section class="tap-zone intro"><div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div><div class="huge">${tw.emoji}</div>${twistBadge(tw, true)}<h2>${L('Spremi se…', 'Get ready…')}</h2>${permButton()}</section>`;
  }
  startLoop();
  const blind = g.twist === 'blind';
  const p = Math.min(100, Math.round(((local.n ?? 0) / g.goal) * 100));
  const red = isRed(g, performance.now() - local.startAt);
  // Trzaj boce nastavlja tamo gde je stao (ekran se crta iznova na svako stanje).
  const joltAgo = Math.round((local.joltAt ?? -1e4) - performance.now());
  return `
    <section class="tap-zone fizz-phone ${red ? 'red' : ''}" data-twist="${g.twist}">
      <div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>
      ${twistBadge(tw)}
      <h2 id="fizz-word">${g.red ? (red ? L('🔴 STANI!', '🔴 STOP!') : L('🟢 MUĆKAJ!', '🟢 SHAKE!')) : g.twist === 'upside' ? L('🙃 NAOPAKO — MUĆKAJ!', '🙃 UPSIDE DOWN — SHAKE!') : L('MUĆKAJ!', 'SHAKE!')}</h2>
      <div class="fz-me" id="fizz-me" style="--p:${blind ? 0 : p / 100}">
        <div class="c1-jolt fz-jolt j${local.jolt ?? 0}" style="animation-delay:${joltAgo}ms">${bottleArt({ avatar: mine, mood: blind ? '' : moodOf(p), blind })}</div>
        <div class="fz-dial">${gaugeArt(blind)}<p class="pts-big" id="fizz-n">${blind ? '❓' : `${p}%`}</p></div>
      </div>
      ${motion.ok ? '' : `<p class="muted small">${L('Tapkaj po ekranu!', 'Tap the screen!')}</p>`}
      ${permButton()}
    </section>`;
}

export function playerTap(pc, event) {
  const g = pc.state.game;
  if (event?.target?.closest?.('[data-motion="perm"]')) return;
  if (g?.step === 'shake' && !motion.ok) { cur = pc; fakeShake(); }
}

export function playerRelease(pc, event) { handlePerm(pc, event); }
