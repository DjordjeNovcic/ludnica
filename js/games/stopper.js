// 🎯 Zaustavi u okviru
// Kvadratić leti levo-desno, a tapom ga zaustavljaš — cilj je da stane u zeleni okvir,
// što bliže sredini. Svaka runda ima nasumičnu brzinu, širinu i položaj okvira, način kretanja
// (ravnomerno, „klatno“ koje usporava na krajevima, ili samo s leva na desno) i početnu tačku —
// a često i preokret: 👻 nevidljiv kvadratić, 🎯🎯 dva okvira, 🏃 okvir beži, 🛑 slabe kočnice,
// 🔻 okvir se skuplja, 🔬 mini okvir.
// Poeni: srednja trećina okvira +2, ostatak okvira +1, van okvira 0 (🔬 mini: +3 / +2).
// Na kraju runde TV pokaže gde je stao SVAČIJI kvadratić, na jednoj traci (okvir u sredini).
// Traka za gledaoce (TV i tabla u online sobi) se animira samo CSS-om — kod glavnog ekrana
// nema petlje koja bi dirala `document` (u online sobi to je ekran telefona onoga ko vodi igru).
import { esc } from '../ui.js';
import { L } from '../i18n.js';
import { P, intro, introPhone, pickTwists, randPick, randStep, reactBar, resultsAttrs, revealSound, twistBadge } from './common.js';
import { puckArt } from '../art/stopper.js';
import { comicBurst, sparks } from '../art/c2-fx.js';

export const meta = {
  id: 'stopper',
  get name() { return L('Zaustavi u okviru', 'Stop in the Box'); },
  emoji: '🎯',
  blitz: true,
  get rules() {
    return L('Kvadratić leti — <b>tapni da stane u okvir</b>, što bliže sredini. Sredina okvira <b>+2</b>, ostatak okvira <b>+1</b>, promašaj <b>0</b>.',
      'A little square zips back and forth — <b>tap to stop it in the box</b>, as close to the middle as you can. Centre of the box <b>+2</b>, rest of the box <b>+1</b>, miss <b>0</b>.');
  },
};

const ROUNDS = 5;
const READY_MS = 2400; // najava preokreta
const GRACE = 1000;    // vreme tapa sa telefona sme da bude najviše toliko posle onoga što meri glavni ekran

export const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🎯', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'ghost', emoji: '👻', get name() { return L('Duh', 'Ghost'); }, get hint() { return L('Kvadratić nestane kad se približi okviru — tempiraj!', 'The square vanishes near the box — time it!'); } },
  { id: 'double', emoji: '🎯', get name() { return L('Dva okvira', 'Two boxes'); }, get hint() { return L('Važi bilo koji okvir, ali su uži', 'Either box counts, but they’re narrower'); } },
  { id: 'runaway', emoji: '🏃', get name() { return L('Okvir beži', 'Runaway box'); }, get hint() { return L('Okvir se šeta levo-desno', 'The box wanders left and right'); } },
  { id: 'brake', emoji: '🛑', get name() { return L('Slabe kočnice', 'Bad brakes'); }, get hint() { return L('Kvadratić staje tek malo POSLE tapa', 'The square stops a moment AFTER your tap'); } },
  { id: 'shrink', emoji: '🔻', get name() { return L('Okvir se skuplja', 'Shrinking box'); }, get hint() { return L('Što kasnije tapneš, okvir je uži', 'The later you tap, the narrower the box'); } },
  { id: 'mini', emoji: '🔬', get name() { return L('Mini okvir', 'Tiny box'); }, get hint() { return L('Sićušan okvir, ali nosi +3 / +2', 'A tiny box, but it pays +3 / +2'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g.twist) ?? TWISTS[0];

// Kretanje kvadratića: f = faza (0–2 tam-amo). Na TV-u isto ide CSS animacijom (vreme_funkcija).
const PATTERNS = {
  bounce: { css: 'linear', dir: 'alternate' },
  ease: { css: 'cubic-bezier(.37, 0, .63, 1)', dir: 'alternate' }, // ≈ sinus: sporo na krajevima, brzo u sredini
  wrap: { css: 'linear', dir: 'normal' },                         // samo s leva na desno, pa ispočetka
};

// Položaj kvadratića (0–1), sredine okvira k i širina okvira u trenutku t (ms od početka runde).
export function markerAt(r, t) {
  const f = (t / r.period + (r.phase ?? 0)) % 2;
  if (r.pattern === 'wrap') return f % 1;
  const x = f < 1 ? f : 2 - f;
  return r.pattern === 'ease' ? (1 - Math.cos(Math.PI * x)) / 2 : x;
}
export function widthAt(r, t) {
  return r.shrink ? r.width * Math.max(r.shrink, 1 - (t / r.ms) * (1 - r.shrink)) : r.width;
}
export function windowAt(r, t, k = 0) {
  const w = widthAt(r, t);
  const c = (r.centers ?? [r.center])[k] + (r.moving ? r.amp * Math.sin(t / r.wp) : 0);
  return Math.max(w / 2, Math.min(1 - w / 2, c));
}
// Najbliži okvir u trenutku t: { c, w, d }.
export function nearest(r, t) {
  const x = markerAt(r, t);
  const w = widthAt(r, t);
  return (r.centers ?? [r.center]).map((_, k) => windowAt(r, t, k)).map((c) => ({ c, w, d: Math.abs(x - c) })).sort((a, b) => a.d - b.d)[0];
}
export function scoreFor(r, t) {
  const { d, w } = nearest(r, t);
  if (d > w / 2) return 0;
  const [core, edge] = r.pays ?? [2, 1];
  return d <= w / 6 ? core : edge; // srednja trećina okvira = core, ostatak okvira = edge
}

// Parametri runde: sve nasumično (brzina raste kroz igru, ali sa velikim rasipanjem).
function makeCfg(round, twist) {
  const pattern = twist === 'ghost' || twist === 'brake' ? randPick(['bounce', 'bounce', 'ease']) : randPick(['bounce', 'bounce', 'ease', 'ease', 'wrap']);
  const cfg = {
    pattern,
    period: randStep(Math.max(750, 1850 - round * 170), Math.max(1000, 2200 - round * 170), 10),
    width: randStep(0.11, 0.2, 0.005),
    phase: randStep(0, 1.95, 0.05),
    ms: randStep(7000, 10000, 500),
    moving: false,
  };
  if (pattern === 'wrap') cfg.period = Math.round(cfg.period * 1.15);
  cfg.center = randStep(0.18, 0.82, 0.01);
  if (twist === 'ghost') cfg.period = Math.max(cfg.period, 1200);
  if (twist === 'double') {
    cfg.width = randStep(0.09, 0.13, 0.005);
    const a = randStep(0.12, 0.42, 0.01);
    cfg.centers = [a, randStep(Math.max(a + 0.32, 0.55), 0.88, 0.01)];
    if (Math.random() < 0.5) cfg.centers.reverse();
    cfg.center = cfg.centers[0];
  }
  if (twist === 'runaway') Object.assign(cfg, { moving: true, amp: randStep(0.14, 0.3, 0.01), wp: randStep(420, 820, 10), center: randStep(0.35, 0.65, 0.01) });
  if (twist === 'brake') cfg.brake = randStep(180, 320, 10);
  if (twist === 'shrink') Object.assign(cfg, { width: randStep(0.22, 0.28, 0.01), shrink: randStep(0.3, 0.4, 0.01) });
  if (twist === 'mini') Object.assign(cfg, { width: randStep(0.065, 0.085, 0.005), pays: [3, 2], period: Math.max(cfg.period, 1500) });
  return cfg;
}


export function start(ctx) {
  const twists = pickTwists('stopper', TWISTS, ROUNDS).map((t) => t.id);
  ctx.state.game = { id: 'stopper', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds: ROUNDS, step: 'intro', _twists: twists };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g.twist = g._twists[g.round - 1] ?? 'classic';
  g.ids = ctx.activePlayers().map((p) => p.id);
  Object.assign(g, { cfg: makeCfg(g.round, g.twist), stops: {}, result: null });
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
  ctx.after(g.cfg.ms + (g.cfg.brake ?? 0), () => endRound(ctx, round));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (type !== 'stop' || !g || g.step !== 'run' || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids.includes(from) || Object.hasOwn(g.stops, from)) return;
  // Vreme tapa meri telefon (bez kašnjenja mreže), ali ne sme da bude „kasnije“ nego što je stvarno prošlo
  // na glavnom ekranu (+ 🛑 kočenje i malo popuštanja) — inače bi se moglo izabrati najbolje mesto unapred.
  const hostMs = performance.now() - g._startedAt;
  const t = Math.max(0, Math.min(g.cfg.ms * 2, hostMs + (g.cfg.brake ?? 0) + GRACE, Number(payload.t) || 0));
  const near = nearest(g.cfg, t);
  g.stops[from] = { t, x: markerAt(g.cfg, t), c: near.c, w: near.w, pts: scoreFor(g.cfg, t) };
  ctx.sound(g.stops[from].pts ? 'cash' : 'out');
  // 🛑 Slabe kočnice: kvadratić na telefonu još klizi — rezultat tek kad i poslednji stane.
  if (g.ids.every((id) => Object.hasOwn(g.stops, id) || !ctx.player(id)?.connected)) {
    if (g.cfg.brake) { const round = g.round; ctx.broadcast(); ctx.after(g.cfg.brake + 150, () => endRound(ctx, round)); } else endRound(ctx, g.round);
  } else ctx.broadcast();
}

function endRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'run') return;
  ctx.clearTimers();
  for (const id of g.ids) {
    const p = ctx.player(id);
    if (p) p.score += g.stops[id]?.pts ?? 0;
  }
  g.step = 'result';
  revealSound(ctx, g.ids.length);
  ctx.broadcast();
  ctx.after(Math.max(5500, 3000 + g.ids.length * 380), () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Samo telefon (svoj ekran): kvadratić i okviri po tačnom vremenu telefona.
function paintTrack(doc, cfg, t, ghost = false) {
  const marker = doc.getElementById('stop-marker');
  const x = markerAt(cfg, t);
  if (marker) {
    marker.style.left = `${x * 100}%`;
    const dir = dirAt(cfg, t);
    if (marker.dataset.dir !== dir) marker.dataset.dir = dir; // lik gleda kuda juri
    if (ghost) marker.style.opacity = nearest(cfg, t).d < widthAt(cfg, t) / 2 + 0.09 ? '0' : '1';
  }
  const w = widthAt(cfg, t);
  (cfg.centers ?? [cfg.center]).forEach((_, k) => {
    const win = doc.getElementById(`stop-window-${k}`);
    if (!win) return;
    win.style.left = `${(windowAt(cfg, t, k) - w / 2) * 100}%`;
    win.style.width = `${w * 100}%`;
  });
}

// Kuda Kvadratić ide u trenutku t (1 = udesno, -1 = ulevo).
const dirAt = (cfg, t) => (cfg.pattern === 'wrap' || markerAt(cfg, t + 8) >= markerAt(cfg, t - 8) ? '1' : '-1');

// Kvadratić (crtež): linije brzine + lik. Na TV-u ga okreće CSS animacija, usklađena sa kretanjem.
const puck = (mood = 'run', flipStyle = '', extra = '') => `<span class="puck"><span class="puck-flip" style="${flipStyle}"><span class="puck-speed"><i></i><i></i><i></i></span>${extra}<span class="puck-body">${puckArt({ mood })}</span></span></span>`;
const MOOD = { perfect: 'star', hit: 'happy', miss: 'dizzy' };

// Traka („staza“). Na telefonu je pomera JS (tačno vreme telefona). Na TV-u/tabli (anim) ide CSS animacija,
// koja kreće kad se traka pojavi (data-key je nov svake runde).
// stop: { verdict: 'perfect' | 'hit' | 'miss', dir } — Kvadratić je stao (telefon): tragovi kočenja, prašina, prasak.
// fx: prasak iznad staze (TV, kad neko pogodi sredinu).
function track(cfg, t, stops = [], { anim = false, marker = true, key = '', ghost = false, stop = null, fx = '' } = {}) {
  const pct = (v) => `${(v * 100).toFixed(2)}%`;
  const centers = cfg.centers ?? [cfg.center];
  const w = anim ? cfg.width : widthAt(cfg, t);
  const clamp = (c) => Math.max(cfg.width / 2, Math.min(1 - cfg.width / 2, c)) - cfg.width / 2;
  const winStyle = (k) => (anim && cfg.moving
    ? `left:${pct(clamp(centers[k]))}; --a:${pct(clamp(centers[k] - cfg.amp))}; --b:${pct(clamp(centers[k] + cfg.amp))}; animation-duration:${Math.round(Math.PI * cfg.wp)}ms; animation-delay:${-Math.round(Math.PI * cfg.wp / 2)}ms;`
    : `left:${pct(windowAt(cfg, t, k) - w / 2)};`) + (anim && cfg.shrink ? ` --s:${cfg.shrink}; animation-duration:${cfg.ms}ms;` : '');
  const p = PATTERNS[cfg.pattern] ?? PATTERNS.bounce;
  const delay = -Math.round(((cfg.phase ?? 0) % (p.dir === 'normal' ? 1 : 2)) * cfg.period);
  const markerStyle = anim
    ? `left:0; animation-duration:${cfg.period}ms; animation-timing-function:${p.css}; animation-direction:${p.dir}; animation-delay:${delay}ms`
    : `left:${pct(markerAt(cfg, t))}`;
  // TV: lik se okrene na svakom kraju staze (isti takt kao kretanje: pun krug = 2 × period).
  const flip = anim && p.dir === 'alternate' ? `animation-duration:${cfg.period * 2}ms; animation-delay:${delay}ms` : '';
  const markerHtml = stop
    ? `<div class="stop-marker stopped ${stop.verdict}" id="stop-marker" data-dir="${stop.dir}" style="${markerStyle}">${puck(MOOD[stop.verdict], '', '<span class="puck-skid"><i></i><i></i></span><span class="puck-dust"><i></i><i></i><i></i></span>')}${stop.verdict === 'perfect' ? sparks(10, 'gold') : ''}</div>`
    : `<div class="stop-marker ${anim && p.dir === 'alternate' ? 'flips' : ''}" ${anim ? '' : `id="stop-marker" data-dir="${dirAt(cfg, t)}"`} style="${markerStyle}">${puck('run', flip)}</div>`;
  return `
    <div class="stop-track ${anim ? 'anim' : ''} ${anim && cfg.moving ? 'moving' : ''} ${anim && cfg.shrink ? 'shrink' : ''} ${ghost ? 'ghost' : ''}" ${key ? `data-key="${key}"` : ''}>
      ${centers.map((_, k) => `<div class="stop-window" ${anim ? '' : `id="stop-window-${k}"`} style="${winStyle(k)} width:${pct(w)}"><i class="stop-core"></i></div>`).join('')}
      ${marker ? markerHtml : ''}
      ${stops.map((s, i) => `<div class="stop-pin ${s.core ? 'hit core' : s.pts ? 'hit' : 'miss'}" style="left:${pct(Math.max(0, Math.min(1, s.x)))}; --row:${i % 3}; --i:${i}"><span>${s.label}</span><b class="pin-puck">${puckArt({ mood: s.core ? 'star' : s.pts ? 'happy' : 'dizzy' })}</b><i class="pin-dust"></i></div>`).join('')}
      ${fx ? `<div class="stop-fx">${fx}</div>` : ''}
    </div>`;
}

const roundLabel = (g) => `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;

// Šta je igrač uradio u rundi: red u rezultatima na TV-u i opis u spisku „posle runde“ na telefonu.
const whatOf = (r, core) => (r.x == null ? L('💤 nije tapnuo/la', '💤 didn’t tap') : r.pts === core ? L('🎯 savršeno!', '🎯 perfect!') : r.pts ? L('u okviru', 'in the box') : L('❌ promašaj', '❌ miss'));
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  if (!g.ids?.includes(p.id)) return '';
  return whatOf(g.stops?.[p.id] ?? { pts: 0 }, (g.cfg?.pays ?? [2, 1])[0]);
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return intro(meta, L(`${g.rounds} runde · svaka runda druga brzina, okvir i kretanje · i preokreti 🌀`, `${g.rounds} rounds · every round a new speed, box and movement · plus twists 🌀`));
  const tw = twistOf(g);
  const label = `${roundLabel(g)}${twistBadge(tw, g.step === 'ready')}`;
  if (g.step === 'ready') {
    return `<section class="talk-live" data-twist="${g.twist}">${label}<h1>${L('Spremi se… 🎯', 'Get ready… 🎯')}</h1>${track(g.cfg, 0, [], { marker: false })}</section>`;
  }
  if (g.step === 'run') {
    return `
      <section class="talk-live" data-twist="${g.twist}">${label}
        <h1>${L('Tapni da stane u okvir! 🎯', 'Tap to stop it in the box! 🎯')}</h1>
        ${track(g.cfg, 0, [], { anim: true, key: `r${g.round}`, ghost: g.twist === 'ghost' })}
        <ul class="player-row">${g.ids.map((id) => `<li class="player-chip ${id in g.stops ? 'cashed' : ''}"><span class="avatar">${P(players, id)?.avatar ?? ''}</span><span class="name">${esc(P(players, id)?.name ?? '')}</span><span>${id in g.stops ? '✋' : '⏳'}</span></li>`).join('')}</ul>
      </section>`;
  }
  // Rezultat: svi kvadratići na jednoj traci, u odnosu na svoj (najbliži) okvir — okvir je u sredini.
  const [core] = g.cfg.pays ?? [2, 1];
  const rows = g.ids.map((id) => ({ id, ...(g.stops[id] ?? { pts: 0 }) }))
    .sort((a, b) => b.pts - a.pts || (a.x == null) - (b.x == null) || Math.abs((a.x ?? 0) - (a.c ?? 0)) / (a.w || 1) - Math.abs((b.x ?? 0) - (b.c ?? 0)) / (b.w || 1));
  const pins = rows.filter((r) => r.x != null).map((r) => ({ x: 0.5 + (r.x - r.c) * (g.cfg.width / (r.w || g.cfg.width)), pts: r.pts, core: r.pts === core, label: P(players, r.id)?.avatar ?? '•' }));
  return `
    <section class="talk-live stop-result" data-twist="${g.twist}">${label}
      ${track({ ...g.cfg, center: 0.5, centers: null, moving: false, shrink: 0 }, 0, pins.reverse(), { marker: false, fx: pins.some((p) => p.core) ? `<span style="--bd:${pins.length * 260 + 350}ms">${comicBurst(L('SAVRŠENO!', 'PERFECT!'))}</span>` : '' })}
      <ol ${resultsAttrs(rows.length)}>${rows.map((r, i) => `
        <li class="result-row ${r.pts ? '' : 'is-out'}" style="--i:${i}">
          <span class="place">${i + 1}</span><span class="avatar">${P(players, r.id)?.avatar ?? ''}</span>
          <span class="name">${esc(P(players, r.id)?.name ?? '')}</span>
          <span class="ms">${whatOf(r, core)}</span>
          <span class="pts ${r.pts ? 'plus' : ''}">+${r.pts}</span>
        </li>`).join('')}</ol>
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
    const { local } = pc;
    if (!g || g.id !== 'stopper' || g.step !== 'run') { local.loop = false; return; }
    const now = performance.now() - local.startAt;
    // 🛑 Slabe kočnice: posle tapa kvadratić klizi još malo, pa staje.
    if (local.stopped != null && now >= local.stopped) {
      paintTrack(document, g.cfg, local.stopped, false);
      local.loop = false;
      pc.render();
      return;
    }
    paintTrack(document, g.cfg, now, g.twist === 'ghost' && local.stopped == null); // samo telefon (svoj ekran)
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const verdict = (cfg, t) => {
  const pts = scoreFor(cfg, t);
  const [core] = cfg.pays ?? [2, 1];
  return pts === core ? L(`🎯 U sredinu! +${pts}`, `🎯 Dead centre! +${pts}`) : pts ? L(`✅ U okviru +${pts}`, `✅ In the box +${pts}`) : L('❌ Promašaj', '❌ Miss');
};

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  if (g.step === 'intro') return introPhone(meta, L('Ceo ekran je dugme — imaš jedan tap po rundi!', 'The whole screen is the button — one tap per round!'));
  const key = `${g.nonce}:${g.round}:${g.step === 'ready' ? 'r' : 'go'}`;
  if (local.key !== key) { local.key = key; local.stopped = null; local.startAt = performance.now(); requestAnimationFrame(() => { local.startAt = performance.now(); }); }
  const tw = twistOf(g);

  if (g.step === 'result') {
    const s = g.stops?.[id];
    const [core] = g.cfg.pays ?? [2, 1];
    return `
      <section class="tap-zone result stop-res ${!s ? 'none' : s.pts === core ? 'perfect' : s.pts ? 'hit' : 'miss'}">
        <div class="huge stop-huge">${!s ? '💤' : puckArt({ mood: s.pts === core ? 'star' : s.pts ? 'happy' : 'dizzy' })}</div>
        <h2>${!s ? L('Nisi tapnuo/la', 'You didn’t tap') : s.pts ? (s.pts === core ? L('U sredinu! 🎯', 'Dead centre! 🎯') : L('U okviru', 'In the box')) : L('Promašaj', 'Miss')}</h2>
        <p class="pts-big">+${s?.pts ?? 0}</p>
      </section>`;
  }
  if (!g.ids.includes(id)) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', 'You play from next round')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  if (g.step === 'ready') {
    return `<section class="tap-zone intro stopper-ready">${roundLabel(g)}<div class="huge">${tw.emoji}</div>${twistBadge(tw, true)}<h2>${L('Spremi se…', 'Get ready…')}</h2></section>`;
  }
  const now = performance.now() - local.startAt;
  if ((local.stopped != null && now >= local.stopped) || (local.stopped == null && g.stops?.[id])) {
    const t = local.stopped ?? g.stops[id].t;
    const pts = scoreFor(g.cfg, t);
    const how = pts === (g.cfg.pays ?? [2, 1])[0] ? 'perfect' : pts ? 'hit' : 'miss';
    return `
      <section class="tap-zone stopper-phone stopped ${how}">
        ${roundLabel(g)}
        ${track(g.cfg, t, [], { stop: { verdict: how, dir: dirAt(g.cfg, t - 30) }, fx: how === 'perfect' ? comicBurst(L('SAVRŠENO!', 'PERFECT!')) : how === 'miss' ? comicBurst(L('JAO!', 'OOPS!'), { cls: 'red', n: 9 }) : '' })}
        <h2>${verdict(g.cfg, t)}</h2>
        <p class="muted">${L('Čekamo ostale…', 'Waiting for the others…')}</p>
      </section>`;
  }
  startPhoneLoop(pc);
  return `
    <section class="tap-zone stopper-phone" data-stopper="run" data-twist="${g.twist}">
      ${roundLabel(g)}
      ${twistBadge(tw)}
      ${track(g.cfg, now)}
      <h2>${local.stopped != null ? L('Koči… 🛑', 'Braking… 🛑') : L('TAPNI! ✋', 'TAP! ✋')}</h2>
    </section>`;
}

export function playerTap(pc) {
  const g = pc.state.game;
  const { local } = pc;
  if (!g || g.step !== 'run' || !g.ids.includes(pc.id) || local.stopped != null) return;
  local.stopped = Math.round(performance.now() - local.startAt) + (g.cfg.brake ?? 0);
  navigator.vibrate?.(30);
  pc.send('stop', { nonce: g.nonce, round: g.round, t: local.stopped });
  if (!g.cfg.brake) pc.render();
  else startPhoneLoop(pc);
}

// 🤖 Robot („Probaj sam“): bira trenutak — u 6 od 10 slučajeva takav da pogodi polje.
export function bot(ctx, id, act) {
  const g = ctx.state.game;
  if (g?.step !== 'run' || !g.ids.includes(id) || Object.hasOwn(g.stops, id)) return;
  const tries = Array.from({ length: 40 }, () => (0.2 + Math.random() * 0.7) * g.cfg.ms);
  const good = tries.filter((t) => scoreFor(g.cfg, t) > 0);
  const t = Math.random() < 0.6 && good.length ? good[Math.floor(Math.random() * good.length)] : tries[0];
  const round = g.round;
  act(`r${round}`, t * ctx.speed, () => onMessage(ctx, id, 'stop', { nonce: g.nonce, round, t }));
}
