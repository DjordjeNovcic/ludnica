// ⏱️ Unutrašnji sat
// Svi istovremeno pokreću štopericu i pokušavaju da je zaustave TAČNO na zadatom vremenu.
// Ciljevi su nasumični (2,5–10 s, na 0,05 s), sat se vidi samo na početku (nasumično dugo, sve kraće),
// a poneka runda ima „preokret“ (unazad, tihi start, zapamti).
// Poeni: „vrlo blizu“ +2, „blizu“ +1 — tolerancija raste sa dužinom cilja (duže je teže). Najbliži u rundi +1.
// Ko je već stao je tajna do kraja runde (bez zvuka i bez oznake na TV-u). Vreme meri SAM telefon.
// Sat na TV-u (i na tabli online sobe) je čist CSS — broji sam, bez JS petlje.
import { esc } from '../ui.js';
import { L } from '../i18n.js';
import { play } from '../sound.js';
import { phoneCue, pickTwists, randStep, reactBar, resultsAttrs, revealSound, twistBadge } from './common.js';
import { bits, burst, rays } from '../art/a-fx.js';
import { bullseyeArt, dartArt, stopwatchArt } from '../art/clock.js';

export const meta = {
  id: 'clock',
  get name() { return L('Unutrašnji sat', 'Inner Clock'); },
  emoji: '⏱️',
  blitz: true,
  get rules() {
    return L(
      'Zaustavi štopericu <b>tačno</b> na zadatom vremenu. Sat se vidi samo na početku — posle broji u sebi. Vrlo blizu: <b>+2</b>, blizu: <b>+1</b>, najbliži u rundi još <b>+1</b>.',
      'Stop the stopwatch <b>exactly</b> on the target time. The clock only shows at the start — after that, count in your head. Very close: <b>+2</b>, close: <b>+1</b>, closest of the round another <b>+1</b>.',
    );
  },
};

// 🌀 Preokreti (prvi je klasika). Tekst preko gettera — L() ne sme na vrhu modula.
const POOL = [
  { id: 'classic', weight: 3, emoji: '⏱️', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'down', emoji: '⏳', get name() { return L('Unazad', 'Countdown'); }, get hint() { return L('Sat odbrojava ka nuli — stani tačno na 0', 'The clock counts down — stop exactly at zero'); } },
  { id: 'blind', emoji: '🔇', get name() { return L('Tihi start', 'Silent start'); }, get hint() { return L('Bez zvuka — sat kreće kad ti telefon blesne', 'No sound — the clock starts when your phone flashes'); } },
  { id: 'memo', emoji: '🧠', get name() { return L('Zapamti', 'Memorize'); }, get hint() { return L('Cilj se vidi samo na tren — zapamti ga!', 'The target only flashes for a moment — remember it!'); } },
];
const twistOf = (g) => POOL.find((t) => t.id === g.twist) ?? POOL[0];

// Klasičan raspored (za probe: ?clockfixed). U igri se sve mešaju svaki put — vidi makeRounds().
const CLASSIC = [
  { twist: 'classic', target: 5000, visible: 2000 },
  { twist: 'classic', target: 10000, visible: 3000 },
  { twist: 'classic', target: 7500, visible: 1000 },
  { twist: 'classic', target: 12000, visible: 0 },
  { twist: 'fake', target: 10000, visible: 0, fakeTv: 0.85 }, // sat na TV-u ide sporije
];
const ROUNDS = 5;
// Koliko se sat vidi, po rundi (od lakog ka teškom) — svaki put nasumično u tom opsegu.
const VISIBLE = [[2500, 4000], [2000, 3500], [1500, 3000], [1500, 2500], [1000, 2500]];
const MEMO_MS = 1600; // „Zapamti“: koliko se cilj vidi na ekranu „spremi se“

// Nov cilj koji nije preblizu već izabranim (da partija nema „iste“ runde).
function freshTarget(used, min, max, step = 50) {
  let best = randStep(min, max, step);
  for (let i = 0; i < 40; i++) {
    const t = randStep(min, max, step);
    if (used.every((u) => Math.abs(u - t) >= 1100)) return t;
    if (used.every((u) => Math.abs(u - t) > Math.min(...used.map((x) => Math.abs(x - best))))) best = t;
  }
  return best;
}

// Svaka partija: drugi ciljevi, druga vidljivost sata i drugi preokreti.
function makeRounds() {
  if (new URLSearchParams(location.search).has('clockfixed')) return CLASSIC.map((r) => ({ ...r, readyMs: 3500 }));
  const twists = pickTwists('clock', POOL, ROUNDS);
  const used = [];
  return twists.map((tw, i) => {
    const [vMin, vMax] = VISIBLE[i];
    let visible = randStep(vMin, vMax, 250);
    const r = { twist: tw.id, readyMs: randStep(3000, 4200, 100) };
    if (tw.id === 'half') {
      r.shown = freshTarget(used.map((u) => u * 2), 5000, 16000, 100);
      r.target = r.shown / 2;
    } else if (tw.id === 'two') {
      const a = randStep(1800, 5000, 50);
      r.goals = [a, Math.min(14500, a + randStep(2500, 7500, 50))];
      r.target = r.goals[1];
      visible = Math.min(visible, a - 500);
    } else if (tw.id === 'rhythm') {
      r.beat = randStep(550, 1300, 50);
      r.target = r.beat * 7; // 1. otkucaj je na startu, 8. je posle 7 razmaka
      visible = 0;
    } else if (tw.id === 'fake') {
      r.target = freshTarget(used, 5000, 13000);
      r.fakeTv = Math.random() < 0.5 ? randStep(0.72, 0.9, 0.01) : randStep(1.12, 1.32, 0.01);
      visible = 0;
    } else {
      r.target = freshTarget(used, 2500, 10000);
    }
    if (tw.id === 'blind') r.readyMs = randStep(3000, 6500, 100); // ne zna se kad kreće
    if (tw.id === 'memo') r.readyMs = randStep(3500, 5000, 100);
    if (tw.id === 'down') visible = Math.max(visible, randStep(1000, 2500, 250)); // odbrojavanje mora malo da se vidi
    used.push(r.target);
    r.visible = Math.max(0, Math.min(visible, Math.round((r.target * 0.5) / 250) * 250));
    return r;
  });
}
let ROUND_LIST = CLASSIC;
const BEST_BONUS = 1;
const GRACE = 4000; // koliko posle cilja čekamo one koji nisu stali

const dec = (s) => s.replace('.', L(',', '.')); // decimalni zarez / tačka po jeziku
export const fmt = (ms) => `${dec((ms / 1000).toFixed(2))} s`;
// Tolerancija raste sa ciljem (2,5 s: 0,33/0,78 · 10 s: 0,55/1,30); „dva cilja“ prašta malo više.
function tolerance(g) {
  const k = g.goals ? 1.4 : 1;
  return { two: Math.round((250 + 0.03 * g.target) * k / 10) * 10, one: Math.round((600 + 0.07 * g.target) * k / 10) * 10 };
}
const pointsFor = (g, diff) => (diff <= g.tol.two ? 2 : diff <= g.tol.one ? 1 : 0);
// „sat na TV-u je išao 15% sporije / 20% brže“
const cheatText = (rate) => (rate < 1
  ? L(`sat na TV-u je išao ${Math.round((1 - rate) * 100)}% sporije 😈`, `the TV clock ran ${Math.round((1 - rate) * 100)}% slow 😈`)
  : L(`sat na TV-u je išao ${Math.round((rate - 1) * 100)}% brže 😈`, `the TV clock ran ${Math.round((rate - 1) * 100)}% fast 😈`));
const need = (g) => (g.goals ? 2 : 1);

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------


export function start(ctx) {
  ROUND_LIST = makeRounds();
  ctx.state.game = {
    id: 'clock',
    nonce: Math.random().toString(36).slice(2, 7),
    round: 0,
    rounds: ROUND_LIST.length,
    step: 'intro',
    ids: [],
    _stops: {}, // tajna: ko je stao i kad
    result: null,
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  const r = ROUND_LIST[g.round - 1];
  Object.assign(g, { twist: 'classic', shown: null, goals: null, beat: null, fakeTv: null }, r);
  g._target = g.target;
  g.tol = tolerance(g);
  g.ids = ctx.activePlayers().map((p) => p.id);
  g._stops = {};
  g.result = null;
  g.step = 'ready';
  ctx.broadcast();
  if (g.twist === 'memo') {
    // „Zapamti“: cilj (i tolerancija, iz koje bi se izračunao) javni su samo dok bljesne — posle samo kod domaćina.
    const round = g.round;
    ctx.after((MEMO_MS + 800) / ctx.speed, () => {
      if (g.round !== round || g.step === 'result') return;
      g.target = null;
      g.tol = null;
      ctx.broadcast();
    });
  }
  // „Tihi start“: nasumično dugo čekanje, pa se ne zna kad kreće.
  ctx.after(r.readyMs ?? 3500, () => run(ctx, g.round));
}

function run(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round) return;
  g.step = 'run';
  // Znak za start svira SAM telefon kad iscrta sat (phoneCue) — TV ćuti, da ne bi bio prvi.
  // Online: zvuk ide uz stanje, tačno kad i sat na telefonu. „Tihi start“ i „Ritam“: bez tog zvuka.
  if (ctx.online && !['blind', 'rhythm'].includes(g.twist)) ctx.sound('go');
  ctx.broadcast();
  // Pravilo igre je stvarno vreme, pa ga ne skraćujemo ni u ubrzanom režimu.
  g._runAt = performance.now();
  ctx.after((g._target + GRACE) / ctx.speed, () => finishRound(ctx, round));
}

const cleanStops = (ms, n) => (Array.isArray(ms) ? ms : [ms]).slice(0, n).map((x) => Math.max(0, Math.round(Number(x) || 0)));

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!['stop', 'ask'].includes(type) || !g || g.step !== 'run') return;
  if (payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids.includes(from)) return;
  const have = g._stops[from] ?? [];
  if (type === 'ask' || have.length >= need(g)) {
    // Telefon posle osvežavanja ne zna da je već stao — kažemo samo njemu.
    if (have.length) ctx.sendTo(from, 'stopped', { nonce: g.nonce, round: g.round, ms: have });
    return;
  }
  // Vreme sa telefona ne može biti veće od stvarno proteklog (+1 s za mrežu).
  const upTo = performance.now() - (g._runAt ?? performance.now()) + 1000;
  const next = cleanStops(payload.ms, need(g)).map((ms) => Math.min(ms, Math.round(upTo)));
  if (next.length <= have.length) return;
  g._stops[from] = [...have, ...next.slice(have.length)];
  // Bez zvuka i bez oznake — niko ne sme da zna da je neko već stao.
  if (g.ids.every((id) => (g._stops[id]?.length ?? 0) >= need(g))) finishRound(ctx, g.round);
}

function finishRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'run') return;
  ctx.clearTimers();
  g.target = g._target;
  g.tol = tolerance(g);

  const rows = g.ids.map((id) => {
    const stops = g._stops[id] ?? [];
    if (stops.length < need(g)) return { id, miss: true, half: stops.length > 0, pts: 0 };
    // err: sa predznakom (rano −, kasno +), diff: ukupna greška
    if (g.goals) {
      const errs = stops.map((ms, i) => ms - g.goals[i]);
      const diff = Math.abs(errs[0]) + Math.abs(errs[1]);
      return { id, ms: stops[1], stops, err: errs[0] + errs[1], diff, pts: pointsFor(g, diff) };
    }
    const ms = stops[0];
    const diff = Math.abs(ms - g.target);
    return { id, ms, err: ms - g.target, diff, pts: pointsFor(g, diff) };
  }).sort((a, b) => (a.miss ? 1 : 0) - (b.miss ? 1 : 0) || (a.diff ?? 0) - (b.diff ?? 0));

  const best = rows.find((r) => !r.miss);
  if (best) { best.best = true; best.pts += BEST_BONUS; }
  for (const r of rows) {
    const p = ctx.player(r.id);
    if (p) p.score += r.pts;
  }
  g.result = rows;
  g.step = 'result';
  ctx.broadcast();
  revealSound(ctx, rows.length);
  ctx.after(6000 + rows.length * 380, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Sat od čistog CSS-a: sekunde i stotinke su brojači (@property, vidi games-a.css) koji teku od
// trenutka kad se element pojavi. Vidi se `visible` ms, pa „??,?? s“. U rundi sa lažnim satom
// teče brzinom `rate` (sporije ili brže) i vidi se sve vreme. „Unazad“: isti brojači, unazad od cilja.
function cssClock(g) {
  const rate = g.fakeTv ?? 1;
  const down = g.twist === 'down';
  // „Zapamti“: cilj je tajna — brojač ide do najvećeg mogućeg cilja (da dužina ne oda cilj).
  const secs = down ? Math.ceil(g.target / 1000) : Math.ceil(((g.target ?? 16000) + GRACE) / 1000) + 2;
  const vis = g.fakeTv ? 600000 : g.visible;
  const off = down ? Math.round(secs * 1000 - g.target) : 0;
  // Uz brojke ide štoperica: kazaljka se vrti istom brzinom kao sat (i nestaje kad i on — tada dobije povez preko očiju).
  return `
    <div class="clk-stage ${down ? 'down' : ''}" data-key="c${g.round}" style="--sep:'${L(',', '.')}'; --secs:${secs}; --sec-dur:${Math.round((secs * 1000) / rate)}ms; --cs-dur:${Math.round(1000 / rate)}ms; --vis:${vis}ms; --off:${-off}ms">
      <div class="clk-watch">${stopwatchArt()}</div>
      <div class="tv-clock css-clock ${down ? 'down' : ''}">
        <span class="clk-run"></span><span class="clk-hid hidden-clock">${L('??,?? s', '??.?? s')}</span>
      </div>
    </div>`;
}

// Šta se traži (veliko, na ekranu „spremi se“) — zavisi od preokreta.
function goalHtml(g) {
  const cls = 'clock-goal';
  if (g.twist === 'half') return `<p class="clock-goal-label">${L('Zaustavi na POLA od', 'Stop at HALF of')}</p><div class="${cls}">${fmt(g.shown)}</div>`;
  if (g.twist === 'down') return `<p class="clock-goal-label">${L('Odbrojava od', 'Counting down from')}</p><div class="${cls}">${fmt(g.target)} → 0</div>`;
  if (g.twist === 'two') return `<p class="clock-goal-label">${L('Prvo na, pa na', 'First at, then at')}</p><div class="${cls} two-goals">${fmt(g.goals[0])}<small>+</small>${fmt(g.goals[1])}</div>`;
  if (g.twist === 'rhythm') return `<p class="clock-goal-label">${L('Slušaj telefon', 'Listen to your phone')}</p><div class="${cls} beats-goal">🥁 1·2·3·4 · · · <b>8!</b></div>`;
  if (g.twist === 'memo' && g.target == null) return `<p class="clock-goal-label">${L('Zapamti', 'Remember')}</p><div class="${cls}"><span class="muted">🤔 ??,??</span></div>`;
  if (g.twist === 'memo') return `<p class="clock-goal-label">${L('Zapamti', 'Remember')}</p><div class="${cls} memo-goal" style="--memo:${MEMO_MS}ms"><span>${fmt(g.target)}</span><span class="memo-q">🤔 ??,??</span></div>`;
  return `<p class="clock-goal-label">${L('Zaustavi na', 'Stop at')}</p><div class="${cls}">${fmt(g.target)}</div>`;
}

// Kratko o cilju za vreme runde (posle se otkriva sve).
function goalShort(g) {
  if (g.twist === 'half') return L(`½ od ${fmt(g.shown)}`, `½ of ${fmt(g.shown)}`);
  if (g.twist === 'down') return L(`od ${fmt(g.target)} do 0`, `${fmt(g.target)} down to 0`);
  if (g.twist === 'two') return `${fmt(g.goals[0])} + ${fmt(g.goals[1])}`;
  if (g.twist === 'rhythm') return L('8. otkucaj', 'beat 8');
  if (g.twist === 'memo') return '🤔';
  return fmt(g.target);
}

const tolText = (g) => (g.twist === 'memo' ? L('🎯 vrlo blizu +2 · blizu +1', '🎯 very close +2 · close +1') : `🎯 ±${dec((g.tol.two / 1000).toFixed(2))} s → +2 · ±${dec((g.tol.one / 1000).toFixed(2))} s → +1`);

function visibleText(g, phone) {
  if (g.twist === 'fake') return phone ? L('Na telefonu sata nema 🙈', 'No clock on your phone 🙈') : L('Sat se vidi sve vreme. Veruj sebi, ne satu 😈', 'The clock is visible the whole time. Trust yourself, not the clock 😈');
  if (g.twist === 'rhythm') return L('Sat se ne vidi — broji otkucaje 🥁', 'No clock — count the beats 🥁');
  if (!g.visible) return phone ? L('Sat ne vidiš uopšte 🙈', 'You won’t see the clock at all 🙈') : L('Sat se ne vidi uopšte 🙈', 'No clock at all this time 🙈');
  const s = dec(String(g.visible / 1000));
  return phone ? L(`Sat vidiš prve ${s} s`, `You see the clock for the first ${s} s`) : L(`Sat se vidi prve ${s} s`, `The clock shows for the first ${s} s`);
}

// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  const r = g.result?.find((x) => x.id === p.id);
  if (!r) return '';
  if (r.miss) return `💤 ${r.half ? L('stao/la samo jednom', 'stopped only once') : L('nije stao/la', 'didn’t stop')}`;
  const sec = (ms) => dec((ms / 1000).toFixed(2));
  const time = g.goals ? `${r.stops?.map(fmt).join(' · ')} (Σ ${sec(r.diff)})` : `${fmt(r.ms)} (${r.err > 0 ? '+' : '−'}${sec(r.diff)})`;
  return `${r.best ? '🎯 ' : ''}${time}`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;

  if (g.step === 'intro') {
    return `
      <section class="game-intro">
        <div class="huge">${stopwatchArt()}</div>
        <h1>${meta.name}</h1>
        <p class="rules">${meta.rules}</p>
        <p class="muted">${L(`${g.rounds} rundi · svaki put drugo vreme i neki preokret 🌀 · ćuti i broji 🤫`, `${g.rounds} rounds · a different time and a twist every round 🌀 · shh, keep counting 🤫`)}</p>
      </section>`;
  }

  const roundLabel = `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;
  const tw = twistOf(g);

  if (g.step === 'ready') {
    return `
      <section class="clock-live">
        ${roundLabel}
        ${twistBadge(tw, true)}
        <div class="clk-hero">${stopwatchArt()}</div>
        ${goalHtml(g)}
        <p class="rules">${visibleText(g, false)}</p>
        <p class="muted">${tolText(g)} · ${L('Spremi palac…', 'Thumbs ready…')}</p>
      </section>`;
  }

  if (g.step === 'result') return renderResult(ctx, roundLabel);

  // Ko je stao — tajna do kraja runde: svi izgledaju isto.
  const chips = g.ids.map((id) => {
    const p = ctx.player(id);
    return `<li class="player-chip"><span class="avatar">${p?.avatar ?? '❔'}</span><span class="name">${esc(p?.name ?? '?')}</span><span>⏳</span></li>`;
  }).join('');
  // „Ritam“: 4 tačke se pale u ritmu (samo za gledaoce — zvuk dolazi sa telefona).
  const beats = g.twist === 'rhythm'
    ? `<div class="clock-beats" data-key="b${g.round}" style="--beat:${g.beat}ms">${[0, 1, 2, 3].map((k) => `<span style="--k:${k}">${k + 1}</span>`).join('')}<span class="later">5</span><span class="later">6</span><span class="later">7</span><span class="later last">8?</span></div>`
    : '';
  return `
    <section class="clock-live">
      ${roundLabel}
      ${twistBadge(tw)}
      <p class="clock-goal-label">${L('Cilj', 'Target')}: <b>${goalShort(g)}</b></p>
      ${g.twist === 'rhythm' ? `<div class="clk-stage rhythm"><div class="clk-watch">${stopwatchArt({ cls: 'blind' })}</div>${beats}</div>` : cssClock(g)}
      <p class="muted">${visibleText(g, false)}</p>
      <ul class="player-row">${chips}</ul>
    </section>`;
}

// Kako je cilj nastao (posle runde): „pola od 13,70 s“, „8. otkucaj = 7 × 0,85 s“…
function goalStory(g) {
  if (g.fakeTv) return cheatText(g.fakeTv);
  if (g.twist === 'half') return L(`pola od ${fmt(g.shown)}`, `half of ${fmt(g.shown)}`);
  if (g.twist === 'rhythm') return L(`8. otkucaj = 7 × ${fmt(g.beat)}`, `beat 8 = 7 × ${fmt(g.beat)}`);
  if (g.twist === 'down') return L('nula na odbrojavanju', 'zero on the countdown');
  return '';
}

function renderResult(ctx, roundLabel) {
  const g = ctx.state.game;
  const span = g.goals ? 3000 : 2000; // vremenska linija: greška ± 2 s (dva cilja: ± 3 s)
  const pos = (err) => Math.max(0, Math.min(100, 50 + (err / span) * 50));
  const sec = (ms) => dec((ms / 1000).toFixed(2));

  const n = g.result.length;
  const marks = g.result.map((r, i) => ({ r, i })).filter(({ r }) => !r.miss).map(({ r, i }) => {
    const p = ctx.player(r.id);
    const off = Math.abs(r.err) > span;
    // Oznaka na liniji pada u istom trenutku kad i njen red u listi (od najdaljeg ka najbližem).
    // Strelica: pera iza avatara, igla do linije. Najbliža dobija „eksploziju“ kad se zabode.
    const cheer = r.best ? `<span class="bull-fx">${rays(10, 'bull-rays')}${bits(10, { cls: 'bull-bits', arc: 200, from: -90, near: 1.6, far: 3.6 })}${burst(r.diff <= g.tol.two ? L('U CENTAR!', 'BULLSEYE!') : L('NAJBLIŽE!', 'CLOSEST!'), { cls: 'bull', points: 12 })}</span>` : '';
    return `
      <div class="mark clk-dart ${r.best ? 'best' : ''} ${off ? 'off' : ''}" style="left:${pos(r.err)}%; --row:${i % 3}; --i:${i}; --n:${n}">
        <span class="clkd-top">${dartArt()}<span class="avatar">${p?.avatar ?? '❔'}</span></span>
        <span class="t">${g.goals ? `Σ ${sec(r.diff)}` : fmt(r.ms)}</span>
        <i class="clkd-pin"></i>
        ${cheer}
      </div>`;
  }).join('');

  const rows = g.result.map((r, i) => {
    const p = ctx.player(r.id);
    const sign = r.err > 0 ? '+' : '−';
    const shown = g.goals
      ? `${r.stops?.map(fmt).join(' · ')} <small class="muted">(Σ ${sec(r.diff)})</small>`
      : `${fmt(r.ms)} <small class="muted">(${sign}${sec(r.diff)})</small>`;
    return `
      <li class="result-row ${r.miss ? 'is-out' : ''}" style="--i:${i}">
        <span class="place">${r.miss ? '–' : i + 1}</span>
        <span class="avatar">${p?.avatar ?? '❔'}</span>
        <span class="name">${esc(p?.name ?? '?')} ${r.best ? `<span class="tag-pill lion">🎯 +${BEST_BONUS}</span>` : ''}</span>
        ${r.miss ? `<span class="bad">💤 ${r.half ? L('stao/la samo jednom', 'stopped only once') : L('nije stao/la', 'didn’t stop')}</span>` : `<span class="ms">${shown}</span>`}
        <span class="pts ${r.pts > 0 ? 'plus' : ''}">+${r.pts}</span>
      </li>`;
  }).join('');

  const story = goalStory(g);
  const title = g.goals ? `${fmt(g.goals[0])} + ${fmt(g.goals[1])}` : fmt(g.target);
  return `
    <section class="game-result">
      ${roundLabel}
      <h1 class="pop-title clk-title"><i class="clk-mini">${stopwatchArt({ cls: 'pressed' })}</i>${L('Cilj', 'Target')}: <b>${title}</b>${story ? ` <small class="muted">(${story})</small>` : ''}</h1>
      <div class="timeline clock-reveal clk-darts" style="--n:${n}">
        <div class="axis"></div>
        <div class="target-line"><span>${bullseyeArt()}</span></div>
        <span class="edge left">−${span / 1000} s</span><span class="edge right">+${span / 1000} s</span>
        ${marks}
      </div>
      <ol ${resultsAttrs(n)}>${rows}</ol>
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
    const el = document.getElementById('p-clock');
    if (!g || g.id !== 'clock' || g.step !== 'run' || !el || (pc.local.stops?.length ?? 0) >= need(g)) {
      pc.local.loop = false;
      return;
    }
    const real = performance.now() - pc.local.startAt;
    if (g.twist === 'rhythm') {
      const beat = Math.floor(real / g.beat) + 1;
      el.textContent = beat <= 4 ? String(beat) : '🤫';
      el.classList.toggle('hidden-clock', beat > 4);
    } else {
      const visible = real < g.visible;
      el.textContent = !visible ? '🙈' : g.twist === 'down' ? fmt(Math.max(0, g.target - real)) : fmt(real);
      el.classList.toggle('hidden-clock', !visible);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// „Ritam“: telefon sam kucne 4 puta (od svog starta), da kašnjenje mreže ne kvari ritam.
function scheduleBeats(pc, g) {
  const key = `${g.nonce}:${g.round}`;
  for (let k = 0; k < 4; k++) {
    setTimeout(() => {
      if (pc.local.key !== key || pc.state?.game?.step !== 'run') return;
      play('blip', { freq: k === 0 ? 1320 : 880 });
      navigator.vibrate?.(35);
    }, Math.max(0, pc.local.startAt + k * g.beat - performance.now()));
  }
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) { local.key = key; local.startAt = null; local.stops = []; local.asked = false; }

  if (g.step === 'intro') {
    return `
      <section class="tap-zone intro">
        <div class="huge">${stopwatchArt()}</div>
        <h2>${meta.name}</h2>
        <p>${meta.rules}</p>
        <p class="muted">${L('Ceo ekran je STOP dugme.', 'The whole screen is the STOP button.')}</p>
      </section>`;
  }

  const tw = twistOf(g);
  const label = `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;

  if (g.step === 'ready') {
    return `
      <section class="tap-zone clock-phone ready">
        ${label}
        ${twistBadge(tw, true)}
        ${goalHtml(g)}
        <p>${visibleText(g, true)}</p>
        <p class="muted small">${tolText(g)}</p>
        <p class="muted">${g.twist === 'blind' ? L('Gledaj u telefon — nema zvuka! 👀', 'Watch your phone — no sound! 👀') : L('Kreće za trenutak…', 'Starting in a moment…')}</p>
      </section>`;
  }

  if (g.step === 'result') {
    const r = g.result.find((x) => x.id === id);
    if (!r) return `<section class="tap-zone result"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', 'You’re in from next round')}</h2></section>`;
    const big = r.miss ? '💤' : r.best ? '🎯' : r.pts >= 2 ? '👌' : r.pts ? '🤏' : '🫠';
    const sec = dec(((r.diff ?? 0) / 1000).toFixed(2));
    const line = r.miss ? ''
      : g.goals ? L(`Ciljevi ${fmt(g.goals[0])} + ${fmt(g.goals[1])} · ukupna greška ${sec} s`, `Targets ${fmt(g.goals[0])} + ${fmt(g.goals[1])} · total error ${sec} s`)
        : L(`Cilj ${fmt(g.target)} · ${r.err > 0 ? 'kasno' : 'rano'} za ${sec} s`, `Target ${fmt(g.target)} · ${sec} s ${r.err > 0 ? 'late' : 'early'}`);
    return `
      <section class="tap-zone result">
        <div class="huge">${big}</div>
        <h2>${r.miss ? (r.half ? L('Stao/la si samo jednom', 'You only stopped once') : L('Nisi stao/la', 'You didn’t stop')) : g.goals ? r.stops.map(fmt).join(' · ') : fmt(r.ms)}</h2>
        ${line ? `<p>${line}</p>` : ''}
        <p class="pts-big">+${r.pts}</p>
      </section>`;
  }

  // --- teče vreme ---
  if (!g.ids.includes(id)) {
    return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', 'You’re in from next round')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  }
  // Da li sam već stao zna samo ovaj telefon; posle osvežavanja pita glavni ekran.
  if (!local.stops.length && !local.asked) {
    local.asked = true;
    pc.send('ask', { nonce: g.nonce, round: g.round });
  }
  if (local.stops.length >= need(g)) {
    return `
      <section class="tap-zone done ok">
        <div class="huge clk-done">${stopwatchArt({ cls: 'pressed blind' })}<span class="clk-klik">${burst(L('KLIK!', 'CLICK!'), { cls: 'snap', points: 11 })}</span></div>
        <h2>${L('Stao/la si!', 'Stopped!')}</h2>
        <p>${pc.state.online ? L('Koliko si blizu — videćeš kad svi stanu 😏', 'How close were you? You\'ll see when everyone stops 😏') : L('Koliko si blizu — videćeš na TV-u 😏', 'How close were you? Watch the TV 😏')}</p>
      </section>`;
  }
  let flash = '';
  if (local.startAt == null) {
    // Merimo od trenutka kad se ekran zaista iscrta.
    local.startAt = performance.now();
    requestAnimationFrame(() => { local.startAt = performance.now(); });
    if (g.twist === 'rhythm') scheduleBeats(pc, g);
    else if (g.twist !== 'blind') {
      navigator.vibrate?.(40);
      phoneCue(pc, `clock:${key}`, 'go');
    }
  }
  if (g.twist === 'blind') flash = `<div class="clock-flash" style="--since:${Math.round(local.startAt - performance.now())}ms"></div>`;
  startPhoneLoop(pc);
  const first = g.twist === 'rhythm' ? '1' : g.visible ? fmt(g.twist === 'down' ? g.target : 0) : '🙈';
  const twoNote = g.goals ? `<p class="clock-two">${local.stops.length ? L(`✅ 1/2 — sad na ${fmt(g.goals[1])}`, `✅ 1/2 — now at ${fmt(g.goals[1])}`) : L(`1/2 — prvo na ${fmt(g.goals[0])}`, `1/2 — first at ${fmt(g.goals[0])}`)}</p>` : '';
  return `
    <section class="tap-zone clock-phone">
      ${flash}
      ${label}
      ${twistBadge(tw)}
      <p class="muted">${L('Cilj', 'Target')}: ${goalShort(g)}</p>
      ${twoNote}
      <div class="clk-pair ${g.twist === 'rhythm' ? 'rhythm' : ''} ${g.twist === 'down' ? 'down' : ''}" style="--since:${Math.round(local.startAt - performance.now())}ms">
        <div id="p-clock" class="p-clock ${first === '🙈' ? 'hidden-clock' : ''}">${first}</div>
        <div class="clk-me">${stopwatchArt()}</div>
      </div>
      <div class="stop-btn">STOP ✋</div>
    </section>`;
}

export function playerTap(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  if (!g || g.step !== 'run' || !g.ids.includes(id)) return;
  if (local.startAt == null || local.stops.length >= need(g)) return;
  local.stops = [...local.stops, Math.round(performance.now() - local.startAt)];
  navigator.vibrate?.(30);
  pc.send('stop', { nonce: g.nonce, round: g.round, ms: local.stops });
  pc.render();
}

export function onPrivate(pc, type, payload) {
  const g = pc.state?.game;
  if (type !== 'stopped' || !g || g.id !== 'clock' || payload?.nonce !== g.nonce || payload.round !== g.round) return;
  const ms = Array.isArray(payload.ms) ? payload.ms : [payload.ms];
  if (ms.length > (pc.local.stops?.length ?? 0)) {
    pc.local.stops = ms;
    pc.render();
  }
}

// 🏅 Lični rekord (stats.js): koliko si promašio/la zadato vreme (samo jedno stajanje).
export function record(g, id) {
  if (g?.step !== 'result' || g.goals) return null;
  const r = g.result?.find((x) => x.id === id);
  return r && !r.miss && r.diff != null ? { id: 'clock', v: Math.round(r.diff), low: true } : null;
}

// 🤖 Robot („Probaj sam“): staje sa greškom do oko jedne sekunde (nekad baš blizu).
export function bot(ctx, id, act) {
  const g = ctx.state.game;
  if (g?.step !== 'run' || !g.ids.includes(id) || (g._stops[id]?.length ?? 0) >= need(g)) return;
  const off = () => (Math.random() - 0.5) * (Math.random() < 0.3 ? 400 : 2200);
  const goals = g.goals ?? [g._target];
  const ms = goals.map((t) => Math.max(400, Math.round(t + off())));
  const round = g.round;
  act(`r${round}`, ms[ms.length - 1], () => onMessage(ctx, id, 'stop', { nonce: g.nonce, round, ms: g.goals ? ms : ms[0] }));
}
