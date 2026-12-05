// 🧨 Vruć krompir
// Svako ima svoj krompir koji se greje. Hladiš ga mućkanjem telefona — ali potreban tempo
// stalno raste. Ko uspori, krompir mu se usija i ispada. Poslednji koji mućka pobeđuje.
// Raznolikost: početni tempo, koliko brzo raste, kad krene „ludilo“ i oblik krive (ravnomerno,
// talasi, nagli skokovi) su nasumični, a igra često ima preokret: ❄️ hladni talasi, 🔥❄️ vruće-hladno,
// 🥔🥔 dupli krompir, 🛑 stani-kreni, ⚡ skokovi, 🙈 naslepo.
// Tempo meri sam telefon; bez senzora se tapka po ekranu.
// Tempo raste bez gornje granice (posle ~30 s ga ni tapkanje ni ruka ne prate), a ako vreme
// ipak istekne — pobeđuje najhladniji krompir.
import { esc } from '../ui.js';
import { L, ordinal } from '../i18n.js';
import { P, intro, introPhone, pickTwist, randPick, randStep, reactBar, twistBadge } from './common.js';
import { fakeShake, handlePerm, listenMotion, motion, onMotion, permButton, sensorNote } from './motion.js';
import { potatoArt, potatoMood } from '../art/potato.js';
import { burstWord, heroIntro } from '../art/c1fx.js';

export const meta = {
  id: 'potato',
  emoji: '🥔',
  blitz: true,
  get name() { return L('Vruć krompir', 'Hot Potato'); },
  get rules() {
    return L(
      'Krompir ti se greje! <b>Mućkaj telefon</b> da ga hladiš — a tempo koji treba <b>stalno raste</b>. Ko uspori, <b>izgori i ispada</b>. Svako ko te nadživi dobija <b>+1</b>, poslednji još <b>+3</b>.',
      'Your potato is heating up! <b>Shake your phone</b> to cool it — and the pace you need <b>keeps rising</b>. Slow down and you <b>burn out</b>. Everyone who outlasts you gets <b>+1</b>, the last one <b>+3</b> more.',
    );
  },
};

const MAX_MS = 45000;
const WIN_BONUS = 3;
const READY_MS = 2600;
const RED_GRACE = 400; // 🛑 ms posle crvenog kad mućkanje još ne greje (reakcija)

export const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🥔', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'coldwave', emoji: '❄️', get name() { return L('Hladni talasi', 'Cold waves'); }, get hint() { return L('S vremena na vreme ❄️ — predah, krompir se sam hladi', 'Every now and then ❄️ — a break, the potato cools down'); } },
  { id: 'hotcold', emoji: '🔥', get name() { return L('Vruće-hladno', 'Hot and cold'); }, get hint() { return L('Smenjuju se 🔥 (mućkaj brže) i ❄️ (lakše)', '🔥 (shake faster) and ❄️ (easier) take turns'); } },
  { id: 'double', emoji: '🥔', get name() { return L('Dupli krompir', 'Double potato'); }, get hint() { return L('Greje se DUPLO brže kad zaostaneš', 'Heats up TWICE as fast when you fall behind'); } },
  { id: 'redlight', emoji: '🛑', get name() { return L('Stani-kreni', 'Stop and go'); }, get hint() { return L('Na 🛑 NE mućkaj — tada tresenje greje krompir', 'On 🛑 DON’T shake — then shaking heats the potato'); } },
  { id: 'spikes', emoji: '⚡', get name() { return L('Skokovi', 'Spikes'); }, get hint() { return L('Tempo povremeno naglo skoči na par sekundi', 'Every so often the pace jumps for a few seconds'); } },
  { id: 'blind', emoji: '🙈', get name() { return L('Naslepo', 'Blind'); }, get hint() { return L('Ne vidiš koliki tempo treba — prati boju krompira', 'You can’t see the pace you need — watch your potato’s colour'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g.twist) ?? TWISTS[0];

// Plan tempa (mućkova u sekundi): nasumičan početak, nagib, „koleno“ posle kog kreće ludilo, i oblik.
function makePlan(twist) {
  const plan = {
    start: randStep(1.2, 2, 0.1), slope: randStep(0.12, 0.2, 0.01), knee: randStep(20, 30),
    shape: twist === 'spikes' ? 'spikes' : randPick(['steady', 'steady', 'waves', 'spikes']),
    period: randStep(6, 10), spikes: [],
    phases: [],
  };
  if (plan.shape === 'spikes') {
    let t = randStep(4, 8);
    while (t < 40) { plan.spikes.push(t); t += randStep(5, 9); }
  }
  // Faze (❄️ / 🔥 / 🛑): [od, do, vrsta] u sekundama.
  if (twist === 'coldwave') { let t = randStep(6, 9); while (t < 45) { plan.phases.push([t, t + randStep(2, 3), 'cold']); t += randStep(7, 10); } }
  if (twist === 'hotcold') { let t = randStep(3, 5); let hot = Math.random() < 0.5; while (t < 45) { const len = randStep(3, 5); plan.phases.push([t, t + len, hot ? 'hot' : 'cold']); hot = !hot; t += len + randStep(1, 3); } }
  if (twist === 'redlight') { let t = randStep(4, 7); while (t < 45) { const len = randStep(2, 3); plan.phases.push([t, t + len, 'red']); t += len + randStep(4, 7); } }
  return plan;
}

export function needAt(sec, plan) {
  let need = plan.start + sec * plan.slope + Math.max(0, sec - plan.knee) ** 2 / 60;
  if (plan.shape === 'waves') need += 1.1 * Math.sin((sec / plan.period) * Math.PI * 2);
  if (plan.shape === 'spikes' && plan.spikes.some((s) => sec >= s && sec < s + 2)) need += 2.5;
  const phase = phaseAt(sec, plan);
  if (phase === 'hot') need += 1.5;
  if (phase === 'cold') need = Math.max(0.5, need - 1.5);
  return Math.max(0.8, need);
}
const phaseAt = (sec, plan) => plan.phases.find(([a, b]) => sec >= a && sec < b)?.[2] ?? null;

let flush = null;

export function start(ctx) {
  const twist = pickTwist('potato', TWISTS).id;
  ctx.state.game = { id: 'potato', nonce: Math.random().toString(36).slice(2, 7), step: 'intro', speed: ctx.speed, twist };
  ctx.broadcast();
  ctx.after(6000, () => (twist === 'classic' ? go(ctx) : ready(ctx)));
}

function ready(ctx) {
  const g = ctx.state.game;
  g.step = 'ready';
  ctx.sound('count');
  ctx.broadcast();
  ctx.after(READY_MS, () => go(ctx));
}

function go(ctx) {
  const g = ctx.state.game;
  const ids = ctx.activePlayers().map((p) => p.id);
  g._plan = makePlan(g.twist);
  Object.assign(g, { step: 'hot', ids, alive: ids, out: [], heat: {}, sec: 0, need: needAt(0, g._plan), phase: null });
  ctx.sound('go');
  ctx.broadcast();
  tick(ctx, 0);
  ctx.after(MAX_MS, () => end(ctx));
}

function tick(ctx, sec) {
  const g = ctx.state.game;
  if (g.step !== 'hot') return;
  g.sec = sec;
  const phase = phaseAt(sec, g._plan);
  if (phase !== g.phase && phase) ctx.sound(phase === 'red' ? 'fake' : phase === 'cold' ? 'pass' : 'count');
  g.phase = phase;
  g.need = phase === 'red' ? 0 : needAt(sec, g._plan);
  // Ko je otišao iz igre — izgoreo je.
  for (const id of g.alive) if (!ctx.player(id)?.connected) burn(ctx, id);
  if (g.step !== 'hot') return;
  ctx.sound('tick');
  ctx.broadcast();
  ctx.after(1000, () => tick(ctx, sec + 1));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || g.step !== 'hot' || payload?.nonce !== g.nonce || !g.alive.includes(from)) return;
  if (type === 'heat') {
    g.heat[from] = Math.max(0, Math.min(1, Number(payload.h) || 0));
    flush ??= setTimeout(() => { flush = null; if (ctx.state.game === g && g.step === 'hot') ctx.broadcast(); }, 200);
  } else if (type === 'burn') burn(ctx, from);
}

function burn(ctx, id) {
  const g = ctx.state.game;
  if (g.step !== 'hot' || !g.alive.includes(id)) return;
  g.alive = g.alive.filter((x) => x !== id);
  g.out = [...g.out, id];
  g.heat[id] = 1;
  // Svi koji su ga nadživeli dobijaju poen.
  for (const other of g.alive) { const p = ctx.player(other); if (p) p.score += 1; }
  ctx.sound('out');
  if (g.alive.length <= 1) return end(ctx);
  ctx.broadcast();
  return undefined;
}

function end(ctx) {
  const g = ctx.state.game;
  if (g.step !== 'hot') return;
  ctx.clearTimers();
  // Poslednji preživeli — ili, ako je vreme isteklo, najhladniji krompir (nerešeno: svi najhladniji).
  const coolest = Math.min(...g.alive.map((id) => g.heat[id] ?? 0));
  g.winners = g.alive.length === 1 ? [...g.alive] : g.alive.filter((id) => (g.heat[id] ?? 0) === coolest);
  g.timeUp = g.alive.length > 1;
  g.winner = g.winners[0] ?? null;
  for (const id of g.winners) { const p = ctx.player(id); if (p) p.score += WIN_BONUS; }
  g.step = 'winner';
  ctx.sound('end');
  ctx.broadcast();
  ctx.after(4500, () => ctx.finish());
}

// Kad vreme istekne pre nego što ostane jedan — isto na TV-u i na telefonu.
const timeUpText = () => `⏱️ ${L('Vreme je isteklo — pobeđuje najhladniji krompir!', 'Time is up — the coolest potato wins!')}`;

// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  if (!g.ids?.includes(p.id)) return '';
  if ((g.winners ?? [g.winner]).includes(p.id)) return L('🏆 najhladniji krompir', '🏆 coolest potato');
  if (g.alive?.includes(p.id)) return L('🥔 izdržao/la, ali topliji krompir', '🥔 lasted, but a hotter potato');
  const k = (g.out ?? []).indexOf(p.id);
  return k < 0 ? '' : L(`🔥 izgoreo/la ${ordinal(k + 1)} po redu`, `🔥 ${ordinal(k + 1)} to burn out`);
}

const PHASE = () => ({ cold: L('❄️ HLADNI TALAS — predah!', '❄️ COLD WAVE — breather!'), hot: L('🔥 VRUĆE — brže!', '🔥 HOT — faster!'), red: L('🛑 STANI — ne mućkaj!', "🛑 STOP — don't shake!") });
const fmt = (n) => n.toFixed(1).replace('.', L(',', '.'));

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return heroIntro(intro(meta, L('Jedna runda do poslednjeg · tempo raste — svaki put drugačije 🔥', 'One round, last one standing · the pace rises — differently every time 🔥')), `<span class="pt-stand warm" style="--h:.5">${potatoArt()}</span>`);
  const tw = twistOf(g);
  if (g.step === 'ready') {
    return `<section class="talk-live potato-live" data-twist="${g.twist}"><div class="huge">${tw.emoji}</div>${twistBadge(tw, true)}<h1>${L('Spremi se…', 'Get ready…')}</h1></section>`;
  }
  const wins = g.step === 'winner' ? (g.winners ?? [g.winner]) : [];
  const cell = (id) => {
    const h = g.heat?.[id] ?? 0;
    const dead = !g.alive.includes(id);
    return `
      <div class="potato-cell ${dead ? 'dead' : ''}" data-key="${esc(id)}">
        <div class="pt-stand ${wins.includes(id) ? 'cool' : potatoMood(h, dead)}" style="--h:${dead ? 1 : wins.includes(id) ? 0 : h}">${potatoArt()}${dead ? burstWord('TSSS!', 'pt-word') : ''}</div>
        <div class="potato-bar"><i style="width:${Math.round(h * 100)}%"></i></div>
        <b>${P(players, id)?.avatar ?? ''} ${esc(P(players, id)?.name ?? '')}</b>
      </div>`;
  };
  const rowCls = `potato-row ${g.ids?.length > 6 ? 'many' : ''}`;
  if (g.step === 'winner') {
    const w = P(players, g.winner);
    return `
      <section class="talk-live potato-live" data-twist="${g.twist}">
        ${w ? `<div class="pt-hero"><div class="pt-stand cool">${potatoArt()}</div><span>🏆</span></div>` : '<div class="huge">🥵</div>'}
        ${g.timeUp ? `<p class="rules">${timeUpText()}</p>` : ''}
        <h1>${w ? `${(g.winners ?? [g.winner]).map((id) => `${P(players, id)?.avatar ?? ''} ${esc(P(players, id)?.name ?? '')}`).join(', ')} ${L('ima najhladniji krompir!', 'has the coolest potato!')}` : L('Svi su izgoreli! 🔥', 'Everyone burned! 🔥')}</h1>
        ${w ? `<p class="rules"><span class="pts plus">+${WIN_BONUS}</span> ${L('bonus za pobedu', 'winner bonus')}</p>` : ''}
        <div class="${rowCls}">${g.ids.map(cell).join('')}</div>
      </section>`;
  }
  return `
    <section class="talk-live potato-live live ${g.phase ?? ''}" data-twist="${g.twist}">
      <div class="round-label">${L('Tempo', 'Pace')}: ${g.twist === 'blind' ? '❓' : g.phase === 'red' ? '🛑' : `${fmt(g.need)} ${L('mućka/s', 'shakes/s')}`}</div>
      ${twistBadge(tw)}
      <h1>${g.phase ? PHASE()[g.phase] : L('MUĆKAJ — NE STAJ! 🔥', "SHAKE — DON'T STOP! 🔥")}</h1>
      <div class="${rowCls}">${g.ids.map(cell).join('')}</div>
      <p class="muted">${L(`Još u igri: ${g.alive.length}`, `Still in: ${g.alive.length}`)}</p>
    </section>`;
}

// --- telefon ----------------------------------------------------------------
let cur = null;
let wired = false;
let loop = null;
const stamps = []; // vremena poslednjih mućkova

function active(pc) {
  const g = pc?.state?.game;
  return g && g.id === 'potato' && g.step === 'hot' && g.alive.includes(pc.id) && !pc.local.burned;
}

function wire() {
  if (wired) return;
  wired = true;
  onMotion((kind) => {
    if (kind !== 'shake' || !active(cur)) return;
    stamps.push(performance.now());
    // Krompir se trzne na svaki mućak (odmah, bez čekanja na stanje).
    const j = document.querySelector('#potato-me .c1-jolt');
    const { local } = cur;
    if (j) { local.jolt = ((local.jolt ?? 0) + 1) % 4; local.joltAt = performance.now(); j.className = `c1-jolt j${local.jolt}`; j.style.animationDelay = '0ms'; }
  });
}

function startLoop() {
  if (loop) return;
  loop = setInterval(() => {
    const pc = cur;
    if (!active(pc)) { clearInterval(loop); loop = null; return; }
    const g = pc.state.game;
    const { local } = pc;
    const now = performance.now();
    // 🛑 Kad je telefon prvi put video crveno (za kratku reakciju).
    if (g.phase === 'red' && local.phase !== 'red') local.redAt = now;
    if (local.phase !== g.phase) { local.phase = g.phase; if (g.phase) navigator.vibrate?.(g.phase === 'red' ? [60, 40, 60] : 40); }
    const fresh = stamps.filter((t) => t > (local.lastLoop ?? 0)).length;
    local.lastLoop = now;
    while (stamps.length && now - stamps[0] > 1000) stamps.shift();
    const rate = stamps.length; // mućkova u poslednjoj sekundi
    const slow = (g.speed || 1); // probe ubrzavaju igru
    let dh;
    if (g.phase === 'red') dh = now - (local.redAt ?? 0) > RED_GRACE ? fresh * 0.06 - 0.02 : -0.02;
    else if (rate >= g.need) dh = g.phase === 'cold' ? -0.08 : -0.05;
    else dh = (0.034 / slow) * (g.twist === 'double' ? 2 : 1);
    local.heat = Math.max(0, Math.min(1, (local.heat ?? 0) + dh));
    const bar = document.getElementById('potato-fill');
    if (bar) bar.style.width = `${Math.round(local.heat * 100)}%`;
    const face = document.getElementById('potato-me');
    if (face) {
      face.style.setProperty('--h', local.heat);
      const cls = `pt-stand pt-me ${potatoMood(local.heat)}`;
      if (face.className !== cls) face.className = cls;
    }
    const r = document.getElementById('potato-rate');
    if (r) r.textContent = g.twist === 'blind' ? `${rate} / ❓` : g.phase === 'red' ? `${rate} / 🛑` : `${rate} / ${Math.ceil(g.need)}`;
    if (local.heat >= 1) {
      local.burned = true;
      navigator.vibrate?.(400);
      pc.send('burn', { nonce: g.nonce });
      pc.render();
    } else if (now - (local.sentAt ?? 0) > 350) {
      local.sentAt = now;
      pc.send('heat', { nonce: g.nonce, h: Number(local.heat.toFixed(2)) });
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
    return heroIntro(introPhone(meta, L('Kreni lagano — biće sve brže!', 'Start easy — it only gets faster!')), `<span class="pt-stand warm" style="--h:.5">${potatoArt()}</span>`)
      .replace('</section>', `${permButton()}${sensorNote()}</section>`);
  }
  const tw = twistOf(g);
  if (g.step === 'ready') {
    return `<section class="tap-zone intro"><div class="huge">${tw.emoji}</div>${twistBadge(tw, true)}<h2>${L('Spremi se…', 'Get ready…')}</h2>${permButton()}</section>`;
  }
  if (local.key !== g.nonce) { local.key = g.nonce; local.heat = 0; local.burned = false; local.sentAt = 0; local.phase = null; stamps.length = 0; }
  if (g.step === 'winner') {
    const me = (g.winners ?? [g.winner]).includes(id);
    return `<section class="tap-zone result"><div class="huge pt-huge"><div class="pt-stand ${me ? 'cool' : g.alive?.includes(id) ? '' : 'dead'}" style="--h:${me || g.alive?.includes(id) ? 0 : 1}">${potatoArt()}</div></div><h2>${me ? L('Pobeda! Najhladniji krompir!', 'You win! Coolest potato!') : L('Kraj!', 'Game over!')}</h2>${pc.state.online && g.timeUp ? `<p class="muted">${timeUpText()}</p>` : ''}${me ? `<p class="pts-big">+${WIN_BONUS}</p>` : ''}</section>`;
  }
  if (!g.ids.includes(id)) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće igre', "You're in from the next game")}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  if (!g.alive.includes(id) || local.burned) {
    // Online soba (bez TV-a): nema šta da se „gleda“ — piše čiji se krompiri još hlade.
    const others = g.alive.filter((x) => x !== id);
    return `<section class="tap-zone done out potato-burnt"><div class="huge pt-huge"><div class="pt-stand dead" style="--h:1">${potatoArt()}${burstWord('TSSS!', 'pt-word')}</div></div><h2>${L('Izgoreo ti je krompir!', 'Your potato burned!')}</h2><p class="muted">${pc.state.online ? `${L('Još u igri', 'Still in')}: ${others.map((x) => P(pc.state.players, x)?.avatar ?? '').join(' ')}` : L('Gledaj ko će izdržati…', 'Watch who lasts…')}</p>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  }
  startLoop();
  return `
    <section class="tap-zone potato-phone ${g.phase ?? ''}" data-twist="${g.twist}">
      <div class="round-label">${g.phase ? PHASE()[g.phase] : L('Tempo raste!', 'The pace is rising!')}</div>
      ${twistBadge(tw)}
      <div class="pt-stand pt-me ${potatoMood(local.heat ?? 0)}" id="potato-me" style="--h:${local.heat ?? 0}"><div class="c1-jolt j${local.jolt ?? 0}" style="animation-delay:${Math.round((local.joltAt ?? -1e4) - performance.now())}ms">${potatoArt()}</div></div>
      <h2>${g.phase === 'red' ? L('🛑 STANI!', '🛑 STOP!') : L('MUĆKAJ!', 'SHAKE!')}</h2>
      <div class="potato-bar big"><i id="potato-fill" style="width:${Math.round((local.heat ?? 0) * 100)}%"></i></div>
      <p class="muted">${L('Tvoj tempo / potrebno', 'Your pace / needed')}: <b id="potato-rate">0 / ${g.twist === 'blind' ? '❓' : g.phase === 'red' ? '🛑' : Math.ceil(g.need)}</b></p>
      ${motion.ok ? '' : `<p class="muted small">${L('Tapkaj po ekranu!', 'Tap the screen!')}</p>`}
      ${permButton()}
    </section>`;
}

export function playerTap(pc, event) {
  if (event?.target?.closest?.('[data-motion="perm"]')) return;
  if (active(pc) && !motion.ok) { cur = pc; fakeShake(); }
}

export function playerRelease(pc, event) { handlePerm(pc, event); }
