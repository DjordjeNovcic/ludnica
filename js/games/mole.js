// 🔨 Krtica
// Na telefonu su rupe, a krtice iskaču — svima ISTIM redom i u isto vreme od početka runde,
// da bude fer. Tapni krticu 🐹 (+1) ili zlatnu ⭐ (+3), ali ne tapni bombu 💣 (−2). Retko iskoči i
// detelina 🍀 (+5, kratko). Na kraju (ili negde u rundi) je ⭐ ZLATNA GROZNICA.
// Raznolikost: broj rupa (6/9/12), dužina runde, tempo (sve brže, stalno, talasi, naleti),
// udeo bombi i zvezda — sve nasumično; runde imaju preokrete: 🌊 talasi, ⭐ groznica na početku, 👯 parovi.
// Na TV-u se poeni vide uživo. TV (i tabla u online sobi) crta krtice samo CSS animacijom —
// glavni ekran nema petlju koja dira `document` (u online sobi to je telefon onoga ko vodi igru).
import { esc } from '../ui.js';
import { P, intro, introPhone, pickTwists, randPick, randStep, reactBar, resultsAttrs, revealSound, twistBadge } from './common.js';
import { L } from '../i18n.js';
import { play } from '../sound.js';
import { hammerArt, moleArt, moleDefs, moleUse } from '../art/mole.js';
import { comicBurst, sparks } from '../art/c2-fx.js';

export const meta = {
  id: 'mole',
  get name() { return L('Krtica', 'Whack-a-Mole'); },
  emoji: '🔨',
  blitz: true,
  get rules() { return L('Tapni krticu 🐹 (1), zlatnu ⭐ (3) i detelinu 🍀 (5) — ali <b>ne bombu</b> 💣 (−2)! Svima iskaču istim redom, a negde u rundi je <b>⭐ zlatna groznica</b>. Ko skupi najviše u rundi: <b>+3</b>, drugi <b>+2</b>, treći <b>+1</b>.', 'Tap a mole 🐹 (1), a golden one ⭐ (3) and a clover 🍀 (5) — but <b>not the bomb</b> 💣 (−2)! They pop up in the same order for everyone, and somewhere in each round there\'s a <b>⭐ golden frenzy</b>. Best tally each round: <b>+3</b>, second <b>+2</b>, third <b>+1</b>.'); },
};

const ROUNDS = 2;
const READY_MS = 2400;
const KINDS = ['mole', 'gold', 'bomb', 'clover'];
const PTS = { mole: 1, gold: 3, bomb: -2, clover: 5 };
// Udarac se prima samo dok je lik gore (glavni ekran meri svoje vreme od početka runde):
// najviše EARLY ms pre iskakanja i LATE ms posle (kašnjenje mreže i telefona).
const EARLY = 500;
const LATE = 800;

export const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🔨', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'waves', emoji: '🌊', get name() { return L('Talasi', 'Waves'); }, get hint() { return L('Čas sporo, čas ludo brzo', 'Slow, then crazy fast, then slow again'); } },
  { id: 'early', emoji: '⭐', get name() { return L('Groznica odmah', 'Frenzy first'); }, get hint() { return L('Zlatna groznica je na POČETKU runde', 'The golden frenzy comes at the START'); } },
  { id: 'twins', emoji: '👯', get name() { return L('Parovi', 'Pairs'); }, get hint() { return L('Iskaču po dve odjednom', 'They pop up two at a time'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g.twist) ?? TWISTS[0];

// Plan runde: rupe, dužina, tempo, udeo bombi/zvezda i groznica — sve nasumično.
function makePlan(twist) {
  const holes = 9;
  const ms = randStep(18000, 26000, 1000);
  const frenzyLen = randStep(3000, 4500, 250);
  const frenzy = twist === 'early' ? [700, 700 + frenzyLen] : [ms - frenzyLen, ms - 300];
  const curve = twist === 'waves' ? 'waves' : randPick(['ramp', 'ramp', 'steady', 'bursts']);
  return { holes, ms, frenzy, curve, bomb: randStep(0.1, 0.2, 0.01), gold: randStep(0.05, 0.1, 0.01), wave: randStep(2600, 4200, 100) };
}

// Raspored iskakanja: [kada (ms), rupa, vrsta, koliko traje (ms)] — isti za sve.
function makeSchedule(plan, twist) {
  const events = [];
  const add = (t, kind, len) => {
    const busy = events.filter((e) => e[0] + e[3] > t).map((e) => e[1]);
    if (busy.length >= plan.holes) return;
    let hole;
    do { hole = Math.floor(Math.random() * plan.holes); } while (busy.includes(hole));
    events.push([Math.round(t), hole, kind, Math.round(len)]);
  };
  const inFrenzy = (t) => t >= plan.frenzy[0] && t < plan.frenzy[1];
  // Tempo: razmak između dve krtice (ms) u trenutku t.
  const gap = (t) => {
    const p = t / plan.ms;
    if (plan.curve === 'steady') return 340 + Math.random() * 260;
    if (plan.curve === 'waves') return Math.sin((t / plan.wave) * Math.PI * 2) > 0 ? 170 + Math.random() * 90 : 520 + Math.random() * 300;
    if (plan.curve === 'bursts') return Math.random() < 0.18 ? 110 + Math.random() * 60 : 420 + Math.random() * 380;
    return 380 + Math.random() * (520 - p * 300); // ramp: sve brže
  };
  const life = (t) => (plan.curve === 'steady' ? 850 : 1100 - (t / plan.ms) * 500);
  let t = twist === 'early' ? plan.frenzy[0] : 900;
  let clovers = randStep(0, 2);
  while (t < plan.ms - 500) {
    if (inFrenzy(t)) {
      // Zlatna groznica: zvezde iskaču gusto i kratko, a među njima poneka bomba.
      add(t, Math.random() < 0.22 ? 'bomb' : 'gold', 650);
      t += 170 + Math.random() * 70;
      continue;
    }
    const r = Math.random();
    let kind = r < plan.bomb ? 'bomb' : r < plan.bomb + plan.gold ? 'gold' : 'mole';
    if (clovers > 0 && t > 3000 && Math.random() < 0.05) { kind = 'clover'; clovers -= 1; }
    add(t, kind, kind === 'clover' ? 550 : life(t));
    if (twist === 'twins') add(t, Math.random() < plan.bomb ? 'bomb' : 'mole', life(t));
    t += gap(t) * (twist === 'twins' ? 1.6 : 1);
  }
  return events.sort((a, b) => a[0] - b[0]);
}

const visibleAt = (schedule, t) => schedule
  .map((e, i) => ({ i, at: e[0], hole: e[1], kind: e[2], len: e[3] }))
  .filter((e) => t >= e.at && t < e.at + e.len);

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------

let flush = null;


export function start(ctx) {
  const twists = pickTwists('mole', TWISTS, ROUNDS).map((t) => t.id);
  ctx.state.game = { id: 'mole', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds: ROUNDS, step: 'intro', _twists: twists };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g.ids = ctx.activePlayers().map((p) => p.id);
  g.twist = g._twists[g.round - 1] ?? 'classic';
  const plan = makePlan(g.twist);
  Object.assign(g, { holes: plan.holes, length: plan.ms, frenzy: plan.frenzy, pts: PTS, schedule: makeSchedule(plan, g.twist), hits: {}, scores: {}, gained: null });
  for (const id of g.ids) { g.hits[id] = []; g.scores[id] = 0; }
  if (g.twist === 'classic') return run(ctx);
  g.step = 'ready';
  ctx.sound('count');
  ctx.broadcast();
  ctx.after(READY_MS, () => run(ctx));
  return undefined;
}

function run(ctx) {
  const g = ctx.state.game;
  g.step = 'run';
  g._startedAt = performance.now();
  ctx.sound('go');
  ctx.broadcast();
  const round = g.round;
  ctx.after(g.frenzy[0] / ctx.speed, () => { if (g.step === 'run' && g.round === round) ctx.sound('cash'); });
  // Malo vremena posle kraja, da stignu poslednji tapovi.
  ctx.after((g.length + 800) / ctx.speed, () => endRound(ctx, round));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (type !== 'whack' || !g || g.step !== 'run' || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids.includes(from)) return;
  const i = Math.floor(Number(payload.i));
  const e = g.schedule[i];
  if (!e || g.hits[from].includes(i)) return;
  // Raspored je u pravim ms (ne zavisi od brzine igre), kao i sat glavnog ekrana.
  const t = performance.now() - g._startedAt;
  if (t < e[0] - EARLY || t > e[0] + e[3] + LATE) return;
  g.hits[from].push(i);
  g.scores[from] += g.pts[e[2]];
  flush ??= setTimeout(() => { flush = null; ctx.broadcast(); }, 200);
}

function endRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'run') return;
  ctx.clearTimers();
  clearTimeout(flush);
  flush = null;
  // Zbir sa krtica služi samo za poredak u rundi: 1. +3, 2. +2, 3. +1.
  const order = [...g.ids].sort((a, b) => g.scores[b] - g.scores[a]);
  g.gained = {};
  let place = 0;
  order.forEach((id, i) => {
    if (i > 0 && g.scores[id] !== g.scores[order[i - 1]]) place = i;
    g.gained[id] = g.scores[id] > 0 ? [3, 2, 1][place] ?? 0 : 0;
    const p = ctx.player(id);
    if (p) p.score += g.gained[id];
  });
  g.step = 'result';
  revealSound(ctx, g.ids.length);
  ctx.broadcast();
  ctx.after(Math.max(6000, 3000 + g.ids.length * 380), () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

const colsOf = (holes) => (holes === 12 ? 4 : 3);
const inFrenzy = (g, t) => t >= g.frenzy[0] && t < g.frenzy[1];

// Reč u prasku kad se nešto udari.
const hitWord = (kind, bad) => (bad
  ? (kind === 'bomb' ? L('BUM!', 'BOOM!') : L('JAO!', 'OUCH!'))
  : (kind === 'gold' ? L('DZIN!', 'DING!') : kind === 'clover' ? L('JUPI!', 'YAY!') : L('TRAS!', 'BONK!')));

// Samo telefon: crta svoje rupe po svom vremenu. Lik iskoči iz rupe (sa grumenjem zemlje), a udaren
// ostaje spljošten sa zvezdicama dok ne bi ionako nestao; čekić, prasak i poeni lete preko rupe.
// Svaka rupa nosi svoj „sat“ (--c): ekran se crta iznova kad stigne stanje, a animacija nastavlja gde je stala.
function paintHoles(g, t, hit, hitAt = {}) {
  const holes = document.querySelectorAll('.mole-hole');
  if (!holes.length) return;
  const now = visibleAt(g.schedule, t);
  holes.forEach((el, h) => {
    const e = now.find((x) => x.hole === h);
    const whacked = e && hit.includes(e.i);
    const kind = e && !whacked ? e.kind : '';
    const look = whacked ? `hit-${e.kind}` : kind;
    if (el.dataset.look !== look || el.dataset.i !== String(e?.i ?? '')) {
      const was = el.dataset.look;
      el.dataset.kind = kind;
      el.dataset.look = look;
      el.dataset.i = e?.i ?? '';
      const bad = e && g.pts[e.kind] < 0;
      el.className = `mole-hole ${kind} ${whacked ? (bad ? 'boom' : 'whacked') : ''}`;
      const clip = el.querySelector('.hole-clip');
      const fx = el.querySelector('.hole-fx');
      if (!e) {
        // Niko je nije udario: lik se uvuče nazad u rupu.
        const inner = clip.firstElementChild;
        if (inner && was && !was.startsWith('hit-')) inner.classList.add('duck'); else clip.innerHTML = '';
        fx.innerHTML = '';
        return;
      }
      if (whacked) {
        const pts = g.pts[e.kind];
        el.style.setProperty('--c', `${Math.round(Math.min(0, (hitAt[e.i] ?? t) - t))}ms`);
        clip.innerHTML = e.kind === 'bomb' && bad ? '' : `<span class="mole-in hit">${moleArt(e.kind, { hit: true })}</span>`;
        fx.innerHTML = `${bad ? '' : `<span class="hole-hammer">${hammerArt()}</span>`}${comicBurst(hitWord(e.kind, bad), { cls: bad ? 'red' : '', n: bad ? 10 : 12 })}${sparks(bad ? 12 : 8, bad ? 'debris' : '')}<b class="hole-pts ${pts > 0 ? 'plus' : 'minus'}">${pts > 0 ? '+' : ''}${pts}</b>`;
      } else {
        el.style.setProperty('--c', `${Math.round(Math.min(0, e.at - t))}ms`);
        clip.innerHTML = `<span class="mole-in up">${moleArt(kind)}</span>`;
        fx.innerHTML = sparks(6, 'dirt', { spread: 150, from: -165 });
      }
    }
  });
  const bar = document.getElementById('mole-time');
  if (bar) bar.style.transform = `scaleX(${Math.max(0, 1 - t / g.length)})`;
}

// ✨ Šljokice za zlatnu groznicu (isti raspored uvek).
const glitter = (n = 12) => `<div class="mole-glitter" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i style="left:${(i * 37 + 9) % 96}%; top:${(i * 53 + 7) % 92}%; --k:${i}"></i>`).join('')}</div>`;

// TV / tabla: sve krtice runde su u HTML-u, a svaka iskoči CSS animacijom u svoje vreme
// (kašnjenje = trenutak iskakanja). Crteži stoje jednom (moleDefs), svako iskakanje ih samo pozove.
// Tuđi udarci se na tabli NE prikazuju (ni zvukom ni praskom) — svako vidi samo svoje na telefonu, a zbir ide uživo.
function tvGrid(g) {
  const glow = `animation: mole-show 0s linear ${g.frenzy[0]}ms forwards, mole-gone 0s linear ${g.frenzy[1]}ms forwards`;
  return `
  <div class="mole-tv" data-key="mole-r${g.round}" style="--cols:${colsOf(g.holes)}">
    ${moleDefs()}
    <div class="mole-gold-bg" style="${glow}"></div>
    <div class="mole-glitter-wrap" style="${glow}">${glitter()}</div>
    <div class="mole-frenzy" style="animation: mole-frenzy .5s cubic-bezier(.2, 1.6, .4, 1) ${g.frenzy[0]}ms forwards, mole-gone 0s linear ${g.frenzy[1]}ms forwards">⭐ ${L('ZLATNA GROZNICA!', 'GOLDEN FRENZY!')} ⭐</div>
    <div class="mole-grid tv">${Array.from({ length: g.holes }, (_, h) => {
    const events = g.schedule.filter((e) => e[1] === h);
    return `<div class="mole-hole"><span class="hole-clip">${events.map((e) => `<span class="pop ${e[2]}" style="animation-delay:${e[0]}ms; animation-duration:${e[3]}ms"><b class="pop-in">${moleUse(e[2])}</b></span>`).join('')}</span></div>`;
  }).join('')}</div>
    <div class="mole-time tv"><div style="animation-duration:${g.length}ms"></div></div>
  </div>`;
}

const grid = (g) => `
  <div class="mole-grid" style="--cols:${colsOf(g.holes)}">${Array.from({ length: g.holes }, (_, h) => `<button class="mole-hole" data-hole="${h}"><span class="hole-clip"></span><i class="hole-fx"></i></button>`).join('')}</div>
  <div class="mole-time"><div id="mole-time"></div></div>`;

// Legenda: mali crteži i poeni. inline = ceo crtež (telefon); inače poziv na crteže iz moleDefs (TV).
const legend = (g, inline = true) => `<p class="mole-legend">${KINDS.map((k) => `<span><i class="mole-ico">${inline ? moleArt(k) : moleUse(k)}</i> ${g.pts[k] > 0 ? '+' : ''}${g.pts[k]}</span>`).join('')}</p>`;

// Zbir sa krtica: red na TV-u i opis u spisku „posle runde“ na telefonu.
const tallyText = (g, id) => `${L('zbir', 'tally')} ${g.scores?.[id] ?? 0}`;
const KIND_EMOJI = { mole: '🐹', gold: '⭐', bomb: '💣', clover: '🍀' };
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Uz zbir ide i šta je sve udario/la (iz javnog rasporeda i spiska pogodaka): „zbir 14 · 🐹×9 ⭐×2 💣×1“.
export function roundNote(g, p) {
  if (!g.ids?.includes(p.id)) return '';
  const n = {};
  for (const i of g.hits?.[p.id] ?? []) {
    const kind = g.schedule?.[i]?.[2];
    if (kind) n[kind] = (n[kind] ?? 0) + 1;
  }
  const hits = KINDS.filter((k) => n[k]).map((k) => `${KIND_EMOJI[k]}×${n[k]}`).join(' ');
  if (!hits && !g.scores?.[p.id]) return L('💤 nijedan pogodak', '💤 no hits');
  return `${tallyText(g, p.id)}${hits ? ` · ${hits}` : ''}`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return intro(meta, L(`${g.rounds} runde · svaka runda drugačija: rupe, tempo, groznica · pazi na 💣 i preokrete 🌀`, `${g.rounds} rounds · every round different: holes, pace, frenzy · watch out for 💣 and twists 🌀`));
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>`;
  const rows = [...g.ids].sort((a, b) => g.scores[b] - g.scores[a]);
  const board = `<ol ${g.step === 'result' ? resultsAttrs(rows.length) : 'class="results"'}>${rows.map((id, i) => `
    <li class="result-row" style="--i:${i}"><span class="place">${i + 1}</span><span class="avatar">${P(players, id)?.avatar ?? ''}</span><span class="name">${esc(P(players, id)?.name ?? '')}</span><span class="ms mole-tally" data-key="s${g.scores[id]}">${tallyText(g, id)}</span><span class="pts ${g.step === 'result' && g.gained?.[id] ? 'plus' : ''}">${g.step === 'result' ? `+${g.gained?.[id] ?? 0}` : ''}</span></li>`).join('')}</ol>`;
  const tw = twistOf(g);
  return `
    <section class="draw-live mole-live" data-twist="${g.twist}">
      <div class="draw-side">${g.step === 'ready' ? moleDefs() : ''}${label}${twistBadge(tw, g.step === 'ready')}<h2>${g.step === 'run' ? L('🔨 Udri krticu!', '🔨 Whack the mole!') : g.step === 'ready' ? L('Spremi se… 🔨', 'Get ready… 🔨') : L('🔨 Rezultat runde', '🔨 Round results')}</h2>${g.step !== 'result' ? legend(g, false) : ''}${board}</div>
      ${g.step === 'run' ? `<div class="mole-board">${tvGrid(g)}</div>` : ''}
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

function startPhoneLoop(pc) {
  if (pc.local.loop) return;
  pc.local.loop = true;
  const frame = () => {
    const g = pc.state?.game;
    if (!g || g.id !== 'mole' || g.step !== 'run') { pc.local.loop = false; return; }
    const t = performance.now() - pc.local.startAt;
    paintHoles(g, t, pc.local.hit, pc.local.hitAt);
    const score = document.getElementById('mole-score');
    if (score) score.textContent = pc.local.score;
    const phone = document.querySelector('.mole-phone');
    const fr = inFrenzy(g, t);
    if (phone && phone.classList.contains('frenzy') !== fr) {
      phone.classList.toggle('frenzy', fr);
      if (fr) navigator.vibrate?.(60);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  if (g.step === 'intro') return introPhone(meta, L('Krtice iskaču — svaka runda drugačije. Prst spreman! 🔨', 'The moles pop up — every round differently. Finger ready! 🔨'));
  const key = `${g.nonce}:${g.round}:${g.step === 'ready' ? 'r' : 'go'}`;
  if (local.key !== key) {
    local.key = key;
    local.hit = [];
    local.hitAt = {};
    local.score = 0;
    local.startAt = performance.now();
    requestAnimationFrame(() => { local.startAt = performance.now(); });
  }
  const tw = twistOf(g);
  if (g.step === 'result') {
    if (!g.ids.includes(id)) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', 'You\'re in from the next round')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
    const pts = g.gained?.[id] ?? 0;
    const rank = [...g.ids].sort((a, b) => g.scores[b] - g.scores[a]).indexOf(id) + 1;
    return `
      <section class="tap-zone result">
        <div class="huge mole-huge ${rank === 1 ? 'first' : pts > 0 ? 'ok' : 'none'}">${rank === 1 ? `${comicBurst('', { cls: 'stay back' })}${moleArt('gold')}` : pts > 0 ? hammerArt() : moleArt('mole', { hit: true })}</div>
        <h2>${L(`${rank}. mesto u rundi`, `${rank}${['st', 'nd', 'rd'][rank - 1] ?? 'th'} place this round`)}</h2>
        <p class="muted">${L('Zbir sa krtica', 'Mole tally')}: ${g.scores[id] ?? 0}</p>
        <p class="pts-big">+${pts}</p>
      </section>`;
  }
  if (!g.ids.includes(id)) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', 'You\'re in from the next round')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  if (g.step === 'ready') {
    return `<section class="tap-zone intro"><div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div><div class="huge">${tw.emoji}</div>${twistBadge(tw, true)}${legend(g)}<h2>${L('Spremi se…', 'Get ready…')}</h2></section>`;
  }
  startPhoneLoop(pc);
  const frenzy = inFrenzy(g, performance.now() - local.startAt);
  return `
    <section class="tap-zone mole-phone ${frenzy ? 'frenzy' : ''} ${performance.now() - (local.shakeAt ?? -1e9) < 450 ? 'shake' : ''}" data-twist="${g.twist}" style="--shake:${Math.round((local.shakeAt ?? 0) - performance.now())}ms">
      ${glitter(10)}
      <div class="mole-frenzy-phone">⭐ ${L('ZLATNA GROZNICA!', 'GOLDEN FRENZY!')} ⭐</div>
      <div class="mole-head"><span class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</span><b>${L('Zbir', 'Tally')}: <span id="mole-score">${local.score}</span></b></div>
      ${g.twist === 'classic' ? '' : `<p class="mole-tw">${tw.emoji} ${tw.name}</p>`}
      ${grid(g)}
    </section>`;
}

export function playerTap(pc, event) {
  const hole = event?.target?.closest?.('[data-hole]');
  const g = pc.state.game;
  if (!hole || g.step !== 'run') return;
  const { local } = pc;
  const t = performance.now() - local.startAt;
  const e = visibleAt(g.schedule, t).find((x) => x.hole === Number(hole.dataset.hole) && !local.hit.includes(x.i));
  if (!e) return;
  local.hit.push(e.i);
  (local.hitAt ??= {})[e.i] = t;
  local.score += g.pts[e.kind];
  const bad = g.pts[e.kind] < 0;
  navigator.vibrate?.(bad ? [120, 50, 120] : 15);
  play(bad ? 'out' : 'tick'); // zvuk udarca samo na svom telefonu
  hole.classList.add(bad ? 'boom' : 'whacked');
  // Pogrešan udarac: ceo ekran se zatrese (nov „sat“, da ponovno crtanje ne prekine tresak).
  if (bad) { local.shakeAt = performance.now(); document.querySelector('.mole-phone')?.style.setProperty('--shake', '0ms'); document.querySelector('.mole-phone')?.classList.add('shake'); }
  // Rezultat se vidi odmah (ne čeka se sledeća sličica): čekić, prasak i poeni.
  paintHoles(g, t, local.hit, local.hitAt);
  const score = document.getElementById('mole-score');
  if (score) { score.textContent = local.score; score.parentElement.classList.remove('bump'); requestAnimationFrame(() => score.parentElement.classList.add('bump')); }
  pc.send('whack', { nonce: g.nonce, round: g.round, i: e.i });
}
