// 🐔 Kukavica
// Balon na glavnom ekranu se naduvava, a poeni rastu sve brže. Svako na svom telefonu
// odlučuje kad izlazi i uzima trenutnu vrednost. Balon pukne u tajnom trenutku —
// ko je još unutra, dobija 0. Prvi koji izađe je 🐔 Kukavica runde, a ko je izašao
// poslednji pre pucanja je 🦁 Lav runde i dobija bonus.
// Svaka runda je drugačija: brzina rasta i „raspodela“ pucanja su nasumične, a preokreti
// (zlatni balon ×2, brzi balon, lažno pucketanje, veliki lav, slepo posle 3, lud balon) menjaju pravila.
// Ko je izašao je tajna do pucanja (g._cashed ostaje na glavnom ekranu; telefon pamti svoje).
import { esc } from '../ui.js';
import { L } from '../i18n.js';
import { balloonArt, popBurst } from '../art.js';
import { burst } from '../art/a-fx.js';
import { chickArt, cracksArt, lionArt } from '../art/chicken.js';
import { pickTwists, randStep, reactBar, resultsAttrs, revealSound, twistBadge } from './common.js';

export const meta = {
  id: 'chicken',
  get name() { return L('Kukavica', 'Chicken'); },
  emoji: '🐔',
  blitz: true,
  get rules() {
    return L(
      'Balon raste, poeni rastu. Tapni <b>IZLAZIM!</b> i uzmi koliko piše — ali ako balon pukne dok si unutra, <b>dobijaš 0</b>.',
      'The balloon grows, the points grow. Tap <b>I’M OUT!</b> to bank what’s shown — but if it pops while you’re still in, <b>you get 0</b>.',
    );
  },
};

// 🌀 Preokreti (prvi je klasika).
const POOL = [
  { id: 'classic', weight: 2, emoji: '🎈', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'gold', emoji: '🪙', get name() { return L('Zlatni balon', 'Golden balloon'); }, get hint() { return L('Sve vredi DUPLO', 'Everything is worth DOUBLE'); } },
  { id: 'fast', emoji: '🚀', get name() { return L('Brzi balon', 'Speed balloon'); }, get hint() { return L('Poeni rastu duplo brže — i puca brže', 'Points grow twice as fast — and so does the pop'); } },
  { id: 'crack', emoji: '💢', get name() { return L('Lažno pucketanje', 'Fake cracks'); }, get hint() { return L('Balon krcka i trese se… ali ne mora da znači ništa', 'The balloon creaks and shakes… but it may mean nothing'); } },
  { id: 'lion', emoji: '🦁', get name() { return L('Veliki lav', 'Big lion'); }, get hint() { return L('Ko izađe poslednji pre pucanja: +3 umesto +1', 'Last one out before the pop: +3 instead of +1'); } },
  { id: 'blind', emoji: '🙈', get name() { return L('Slepo', 'Blind'); }, get hint() { return L('Posle 3 broj se više ne vidi — oseti sam', 'After 3 the number disappears — feel it'); } },
  { id: 'wild', emoji: '🎲', get name() { return L('Lud balon', 'Wild balloon'); }, get hint() { return L('Može da pukne bilo gde — i na 2 i na 14', 'It can pop anywhere — at 2 or at 14'); } },
];
const twistOf = (g) => POOL.find((t) => t.id === g.twist) ?? POOL[0];

const ROUNDS = 3;
const LION_BONUS = 1;
const BIG_LION = 3;

// Vrednost u zavisnosti od vremena igre (ms): 1 već posle ~0,6 s, pa sve brže.
// Brzina (rate) je nasumična svake runde: 0,2 → 4 s ≈ 2, 6 s ≈ 3, 9 s ≈ 5, 11 s ≈ 7, 13,5 s ≈ 12.
const RATE = 0.2;
const SCALE = 0.8;
const FIRST_MS = 600;
export const valueAt = (ms, rate = RATE) => (ms < FIRST_MS ? 0 : Math.floor(1 + SCALE * (Math.exp((rate * ms) / 1000) - 1)));
const msFor = (value, rate = RATE) => (value <= 1 ? FIRST_MS : (Math.log((value - 1) / SCALE + 1) / rate) * 1000);
// Koliko je balon naduvan (0..1) posle `ms` igre — raste brzo pa sve sporije, da se vidi od prve sekunde.
const GROW_MS = 7000;
const growMs = (rate) => (GROW_MS * RATE) / rate;
const growAt = (ms, rate) => 1 - Math.exp(-ms / growMs(rate));

// Gde balon puca: ponekad baš rano (2), uglavnom 3–6, retko preko 9 — a „rep“ je drugačiji svake runde.
function rollBust(twist) {
  if (twist === 'wild') return 2 + Math.floor(Math.random() * 13);
  if (Math.random() < randStep(0.08, 0.2, 0.01)) return 2;
  const tail = randStep(1.8, 3.4, 0.1);
  return Math.min(13, 3 + Math.floor(-Math.log(1 - Math.random()) * tail));
}
// Prikazana vrednost: zlatni balon ×2, „Slepo“: posle 3 samo ❓.
const shown = (g, v) => (g.twist === 'blind' && v >= 3 ? '❓' : v * (g.mult ?? 1));

// Tajne glavnog ekrana (balon se crta samo na TV-u, a vreme kreće sa rundom).
let paint = { startedAt: 0, lastValue: 0, loop: false };

const gameMs = (ctx, g) => (g._startedAt ? (performance.now() - g._startedAt) / ctx.speed : 0);
const shownValue = (ctx, g) => Math.max(0, Math.min(valueAt(gameMs(ctx, g), g.rate), g._bust - 1));

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------

export function start(ctx) {
  ctx.state.game = {
    id: 'chicken',
    nonce: Math.random().toString(36).slice(2, 7),
    round: 0,
    rounds: ROUNDS,
    step: 'intro',
    speed: ctx.speed,
    ids: [],
    elapsed: 0,
    value: 0,
    twist: 'classic',
    rate: RATE,
    mult: 1,
    _twists: pickTwists('chicken', POOL, ROUNDS).map((t) => t.id),
    _cashed: {}, // tajna: ko je izašao i na kojoj vrednosti
    _bust: 0,
    _startedAt: 0,
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

// Svako slanje stanja nosi „koliko je igre prošlo“, da telefoni mogu sami da broje.
function sync(ctx) {
  const g = ctx.state.game;
  if (g.step === 'live') {
    g.elapsed = Math.round(gameMs(ctx, g));
    const v = shownValue(ctx, g);
    g.value = g.twist === 'blind' && v >= 3 ? null : v; // „Slepo“: ni tabla ne zna broj
  }
  ctx.broadcast();
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g.ids = ctx.activePlayers().map((p) => p.id);
  g._cashed = {};
  g.result = null;
  g.step = 'live';
  g.twist = g._twists[g.round - 1] ?? 'classic';
  g.rate = g.twist === 'fast' ? randStep(0.34, 0.44, 0.01) : randStep(0.15, 0.27, 0.01);
  g.mult = g.twist === 'gold' ? 2 : 1;
  g.crack = null;
  g._bust = rollBust(g.twist);
  g._startedAt = performance.now();
  g.value = 0;
  paint.lastValue = 0;
  sync(ctx);
  const popAt = msFor(g._bust, g.rate);
  ctx.after(popAt, () => pop(ctx, g.round));
  // „Lažno pucketanje“: 2–4 krckanja u nasumičnim trenucima pre (pravog) pucanja.
  if (g.twist === 'crack') {
    const round = g.round;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const at = 1200 + Math.random() * Math.max(800, popAt - 1700);
      ctx.after(at, () => {
        if (g.round !== round || g.step !== 'live') return;
        g.crack = (g.crack ?? 0) + 1;
        ctx.sound('tick');
        ctx.after(90, () => ctx.sound('tick'));
        ctx.after(200, () => ctx.sound('blip', { freq: 140 }));
        sync(ctx);
      });
    }
  }
  startHostLoop(ctx);
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!['cash', 'ask'].includes(type) || !g || g.step !== 'live') return;
  if (payload?.nonce !== g.nonce || payload.round !== g.round) return;
  if (!g.ids.includes(from)) return;
  if (Object.hasOwn(g._cashed, from)) {
    // Telefon (npr. posle osvežavanja) ne zna da je već izašao — kažemo samo njemu.
    ctx.sendTo(from, 'cashed', { nonce: g.nonce, round: g.round, value: g._cashed[from].value });
    return;
  }
  if (type === 'ask') return;

  const base = valueAt(gameMs(ctx, g), g.rate);
  if (base >= g._bust) return pop(ctx, g.round);
  if (base < 1) return; // pre prvog poena nema izlaska
  const value = base * g.mult;
  g._cashed[from] = { value, at: Math.round(gameMs(ctx, g)) };
  ctx.sendTo(from, 'cashed', { nonce: g.nonce, round: g.round, value });
  // Bez zvuka i bez oznake na tabli — niko ne sme da zna da je neko izašao (inače svi odmah za njim).

  // Svi su izašli — nema svrhe čekati, otkrij gde bi puklo.
  if (g.ids.every((id) => Object.hasOwn(g._cashed, id))) return pop(ctx, g.round, true);
  return undefined;
}

function pop(ctx, round, allOut = false) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'live') return;
  ctx.clearTimers();

  // Vremenska linija: izlasci redom kako su se desili, pa 💥 sa onima koji su ostali unutra.
  const order = Object.entries(g._cashed).sort((a, b) => a[1].at - b[1].at);
  const lion = order.length ? order[order.length - 1][0] : null;
  const chicken = order.length > 1 ? order[0][0] : null;
  const timeline = order.map(([id, c]) => {
    const bonus = id === lion ? (g.twist === 'lion' ? BIG_LION : LION_BONUS) : 0;
    return { id, value: c.value, bonus, pts: c.value + bonus };
  });
  const caught = g.ids.filter((id) => !(Object.hasOwn(g._cashed, id)));

  for (const r of timeline) {
    const p = ctx.player(r.id);
    if (p) p.score += r.pts;
  }

  g.step = 'pop';
  g.elapsed = 0;
  g.result = { bust: g._bust * g.mult, allOut, lion, chicken, timeline, caught };
  ctx.sound(allOut ? 'end' : 'boom');
  ctx.broadcast();
  const rows = timeline.length + 1;
  revealSound(ctx, rows);
  ctx.after(5500 + rows * 380, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Na TV-u broj se menja svakog trenutka (bez slanja poruka); svaki novi poen javimo i telefonima
// (i tabli online sobe), uz „blip“ koji je sve viši kako balon raste.
function startHostLoop(ctx) {
  if (paint.loop) return;
  paint.loop = true;
  const frame = () => {
    const g = ctx.state.game;
    if (!g || g.id !== 'chicken' || g.step !== 'live' || ctx.state.phase !== 'game') {
      paint.loop = false;
      return;
    }
    const value = shownValue(ctx, g);
    if (value !== paint.lastValue) {
      paint.lastValue = value;
      const grow = growAt(gameMs(ctx, g), g.rate);
      // „Slepo“: posle 3 nema ni „blipa“ — inače bi se brojalo po zvuku.
      if (!(g.twist === 'blind' && value >= 3)) ctx.sound('blip', { freq: 320 + grow * 900 });
      sync(ctx);
    }
    if (!ctx.online) {
      const number = document.getElementById('crash-value');
      if (number) number.textContent = shown(g, value);
    }
    if (ctx.online) setTimeout(frame, 100);
    else requestAnimationFrame(frame);
  };
  frame();
}

// Balon raste sam (CSS animacija od početka runde), pa se lepo duva i na tabli online sobe.
// Što je veći, to se više trese.
function balloon(ctx, g) {
  const ms = gameMs(ctx, g);
  const grow = growAt(ms, g.rate);
  const mood = grow > 0.7 ? 'panic' : grow > 0.45 ? 'nervous' : '';
  // „Lažno pucketanje“: svako krckanje — trzaj i 💢 (nov element, pa animacija krene ispočetka).
  const crack = g.crack ? `<div class="chick-crack krc" data-key="cr${g.round}:${g.crack}">${burst(L('KRC!', 'CRACK!'), { cls: 'krc', points: 10 })}</div>` : '';
  return `
    <div class="balloon-stage ${g.twist === 'gold' ? 'gold' : ''}">
      <div class="chick-balloon" data-key="b${g.round}" style="--grow-ms:${Math.round(growMs(g.rate) * 3 * ctx.speed)}ms">
        <div class="chick-wobble ${mood}"><div class="chick-pump" data-key="p${shown(g, shownValue(ctx, g))}:${g.crack ?? 0}"><div class="chick-skin ${g.crack ? 'chick-jolt' : ''}">${balloonArt({ mood, gold: g.twist === 'gold' })}${g.crack ? cracksArt(g.crack) : ''}</div></div></div>
      </div>
      ${crack}
    </div>`;
}

// Šta je igrač uradio u rundi: red na vremenskoj liniji (TV) i opis u spisku „posle runde“ (telefon).
const outText = (v) => `🏃 ${L(`izašao/la na ${v}`, `out at ${v}`)}`;
const chickName = () => L('Kukavica', 'Chicken');
const lionName = () => L('Lav', 'Lion');
const popText = (r) => (r.allOut ? L(`Puklo bi tek na ${r.bust}!`, `Would’ve popped at ${r.bust}!`) : L(`PUKLO na ${r.bust}!`, `POPPED at ${r.bust}!`));
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  const r = g.result;
  const row = r?.timeline?.find((x) => x.id === p.id);
  if (row) return `${outText(row.value)}${p.id === r.chicken ? ` · 🐔 ${chickName()}` : ''}${p.id === r.lion ? ` · 🦁 ${lionName()}` : ''}`;
  return r?.caught?.includes(p.id) ? L('💥 ostao/la unutra', '💥 still inside') : '';
}

export function renderHost(ctx) {
  const { state } = ctx;
  const g = state.game;

  if (g.step === 'intro') {
    return `
      <section class="game-intro">
        <div class="huge">${meta.emoji}</div>
        <h1>${meta.name}</h1>
        <p class="rules">${meta.rules}</p>
        <p class="muted">${L(`${g.rounds} runde · prvi koji izađe je 🐔 · poslednji preživeli je 🦁 (+${LION_BONUS}) · svaka runda raste drugačije 🌀`, `${g.rounds} rounds · first one out is the 🐔 · last survivor is the 🦁 (+${LION_BONUS}) · every round grows differently 🌀`)}</p>
      </section>`;
  }

  const roundLabel = `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;

  if (g.step === 'pop') {
    const r = g.result;
    const n = r.timeline.length + 1;
    // Otkriva se odozgo: prvi izlazak prvi, 💥 na kraju (--i ide unazad).
    const rows = r.timeline.map((row, k) => {
      const p = ctx.player(row.id);
      const tags = [
        row.id === r.chicken ? `<span class="tag-pill chick art">${chickArt()} ${chickName()}</span>` : '',
        row.id === r.lion ? `<span class="tag-pill lion art">${lionArt()} ${lionName()} +${row.bonus}</span>` : '',
      ].join('');
      return `
        <li class="result-row" style="--i:${n - 1 - k}">
          <span class="place">${row.value}</span>
          <span class="avatar">${p?.avatar ?? '❔'}</span>
          <span class="name">${esc(p?.name ?? '?')} ${tags}</span>
          <span class="ms">${outText(row.value)}</span>
          <span class="pts plus">+${row.pts}</span>
        </li>`;
    }).join('');
    const caught = r.caught.map((id) => ctx.player(id)).filter(Boolean);
    const boomRow = `
      <li class="result-row is-out chick-boom-row" style="--i:0">
        <span class="place">${r.bust}</span>
        <span class="avatar">${r.allOut ? '😱' : '💥'}</span>
        <span class="name">${popText(r)}</span>
        <span class="bad">${caught.length ? `${caught.map((p) => `${p.avatar} ${esc(p.name)}`).join(', ')} ${L('— bili unutra', '— still inside')}` : L('niko nije bio unutra', 'nobody was inside')}</span>
        <span class="pts">${caught.length ? '0' : ''}</span>
      </li>`;
    return `
      <section class="game-result chicken-result">
        ${roundLabel}
        <h1 class="pop-title chick-pop-title">${r.allOut ? '' : popBurst({ gold: g.twist === 'gold' })}<span>${r.allOut ? L('Svi napolju! 😱', 'Everyone’s out! 😱') : L('💥 PUF!', '💥 POP!')}</span></h1>
        <div class="chicken-timeline"><ol ${resultsAttrs(n)}>${rows}${boomRow}</ol></div>
      </section>`;
  }

  // Ko je izašao je tajna do pucanja — svi izgledaju isto.
  const chips = g.ids.map((id) => {
    const p = ctx.player(id);
    return `
      <li class="player-chip inside">
        <span class="avatar">${p?.avatar ?? '❔'}</span>
        <span class="name">${esc(p?.name ?? '?')}</span>
        <span>❓</span>
      </li>`;
  }).join('');

  return `
    <section class="chicken-live">
      ${roundLabel}
      ${twistBadge(twistOf(g), true)}
      ${balloon(ctx, g)}
      <div id="crash-value" class="crash-value ${g.twist === 'gold' ? 'gold' : ''}">${shown(g, shownValue(ctx, g))}</div>
      <p class="muted">${L('Ko je još unutra? 🤫', 'Who’s still in? 🤫')}</p>
      <ul class="player-row">${chips}</ul>
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

function phoneValue(pc) {
  const g = pc.state.game;
  return valueAt(pc.local.elapsed + (performance.now() - pc.local.receivedAt) / (g.speed || 1), g.rate);
}

// Koliko je balon naduvan (0–1), po satu telefona — za mali balon iznad broja.
function phoneGrow(pc) {
  const g = pc.state.game;
  return growAt(pc.local.elapsed + (performance.now() - pc.local.receivedAt) / (g.speed || 1), g.rate);
}

const moodOf = (grow) => (grow > 0.7 ? 'panic' : grow > 0.45 ? 'nervous' : '');

// Online soba (bez TV-a): balon je na telefonu — veliki, trese se, krcka (preokret) i sija (zlatni).
function phoneBalloon(g, grow) {
  const mood = moodOf(grow);
  const gold = g.twist === 'gold';
  const crack = g.crack ? `<div class="chick-crack krc" data-key="cr${g.round}:${g.crack}">${burst(L('KRC!', 'CRACK!'), { cls: 'krc', points: 10 })}</div>` : '';
  return `
    <div class="balloon-stage phone-balloon ${gold ? 'gold' : ''}" aria-hidden="true">
      <div class="pb-scale">
        <div class="chick-wobble ${mood}" data-mood="${mood}"><div class="chick-skin ${g.crack ? 'chick-jolt' : ''}">${balloonArt({ mood, gold })}${g.crack ? cracksArt(g.crack) : ''}</div></div>
      </div>
      ${crack}
    </div>`;
}

function startPhoneLoop(pc) {
  if (pc.local.loop) return;
  pc.local.loop = true;
  const frame = () => {
    const g = pc.state?.game;
    const el = document.getElementById('p-value');
    if (!g || g.id !== 'chicken' || g.step !== 'live' || !el) {
      pc.local.loop = false;
      return;
    }
    el.textContent = shown(g, phoneValue(pc));
    // Online soba (bez TV-a): veliki balon na telefonu raste glatko, a sa veličinom raste i panika.
    const zone = el.closest('.chicken-phone');
    if (zone?.classList.contains('big-balloon')) {
      const grow = phoneGrow(pc);
      zone.style.setProperty('--g', grow.toFixed(3));
      const wob = zone.querySelector('.chick-wobble');
      const mood = moodOf(grow);
      if (wob && wob.dataset.mood !== mood) { wob.dataset.mood = mood; wob.className = `chick-wobble ${mood}`; }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;

  if (g.step === 'intro') {
    return `
      <section class="tap-zone intro">
        <div class="huge">${meta.emoji}</div>
        <h2>${meta.name}</h2>
        <p>${meta.rules}</p>
        <p class="muted">${L('Ceo ekran je dugme za izlaz. Koliko imaš živaca? 😏', 'The whole screen is your exit button. How strong are your nerves? 😏')}</p>
      </section>`;
  }

  if (g.step === 'pop') {
    const r = g.result;
    const row = r.timeline.find((x) => x.id === id);
    const inside = r.caught.includes(id);
    let big = '👀'; let line = L('Gledao/la si ovu rundu', 'You watched this round');
    let art = '';
    if (inside) { art = 'puf'; big = `${popBurst({ gold: g.twist === 'gold', n: 12 })}${burst(L('PUF!', 'POP!'), { cls: 'puf' })}`; line = L(`Puklo na ${r.bust} — bio/la si unutra`, `Popped at ${r.bust} — you were still in`); }
    else if (row) {
      art = row.id === r.lion ? 'lion' : row.id === r.chicken ? 'chick' : '';
      big = row.id === r.lion ? lionArt() : row.id === r.chicken ? chickArt() : '💰';
      line = L(`Izašao/la na ${row.value}`, `You cashed out at ${row.value}`);
    }
    // Online soba (bez TV-a): gde je puklo vide i oni koji su izašli (ko je bio unutra, to već piše gore).
    const popLine = pc.state.online && !r.allOut && !inside ? `<p class="muted">💥 ${popText(r)}</p>` : '';
    // Online soba: i ko je izašao vidi kako balon puca (kratko, pa njegov rezultat).
    if (pc.state.online && !r.allOut && !inside) big = `<span class="pop-flash">${popBurst({ gold: g.twist === 'gold', n: 10 })}</span>${big}`;
    return `
      <section class="tap-zone result ${inside ? 'boom-me' : ''}">
        <div class="huge ${art ? `chick-end ${art}` : ''}">${big}</div>
        <h2>${line}</h2>
        ${row || inside ? `<p class="pts-big">+${row?.pts ?? 0}${row?.bonus ? ` <small>(🦁 +${row.bonus})</small>` : ''}</p>` : ''}
        ${r.allOut ? `<p class="muted">${L(`Moglo je do ${r.bust} 😅`, `Could’ve gone to ${r.bust} 😅`)}</p>` : ''}${popLine}
      </section>`;
  }

  // --- balon se duva ---
  const syncKey = `${g.nonce}:${g.round}:${g.elapsed}`;
  if (local.syncKey !== syncKey) {
    local.syncKey = syncKey;
    local.elapsed = g.elapsed;
    local.receivedAt = performance.now();
  }
  const roundKey = `${g.nonce}:${g.round}`;
  if (local.roundKey !== roundKey) { local.roundKey = roundKey; local.sent = false; local.banked = null; local.asked = false; }

  if (!g.ids.includes(id)) {
    return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Ulaziš od sledeće runde', 'You’re in from next round')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  }

  // Da li sam već izašao — zna samo ovaj telefon (posle osvežavanja pita glavni ekran).
  if (!local.asked && local.banked == null && !local.sent) {
    local.asked = true;
    pc.send('ask', { nonce: g.nonce, round: g.round });
  }

  if (local.banked != null) {
    // Online soba (bez TV-a): i posle izlaska gledaš balon kako raste — hoće li puknuti?
    if (pc.state.online) {
      startPhoneLoop(pc);
      return `
      <section class="tap-zone chicken-phone big-balloon banked" style="--g:${phoneGrow(pc).toFixed(3)}">
        <div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>
        ${phoneBalloon(g, phoneGrow(pc))}
        <div class="chicken-now ${g.twist === 'gold' ? 'gold' : ''}"><span id="p-value">${shown(g, phoneValue(pc))}</span><small>${L('poena', 'points')}</small></div>
        <h2 class="ck-banked">💰 ${L(`Uzeo/la si ${local.banked}`, `You banked ${local.banked}`)}</h2>
        <p class="muted">${L('Pssst 🤫 ne odaj nikome da si izašao/la! Hoće li puknuti?', 'Shhh 🤫 don’t tell anyone you’re out! Will it pop?')}</p>
      </section>`;
    }
    return `
      <section class="tap-zone done ok">
        <div class="huge">💰</div>
        <h2>${L(`Uzeo/la si ${local.banked}`, `You banked ${local.banked}`)}</h2>
        <p>${L('Pssst 🤫 ne odaj nikome da si izašao/la!', 'Shhh 🤫 don’t tell anyone you’re out!')}</p>
      </section>`;
  }

  if (local.sent) {
    return `<section class="tap-zone done ok"><div class="huge">🏃</div><h2>${L('Izlaziš…', 'Getting out…')}</h2></section>`;
  }

  startPhoneLoop(pc);
  return `
    <section class="tap-zone chicken-phone ${pc.state.online ? 'big-balloon' : ''}" style="--g:${phoneGrow(pc).toFixed(3)}">
      <div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>
      ${twistBadge(twistOf(g))}
      ${pc.state.online ? phoneBalloon(g, phoneGrow(pc)) : `<div class="chick-mini" style="--g:${phoneGrow(pc).toFixed(2)}">${balloonArt({ mood: moodOf(phoneGrow(pc)), gold: g.twist === 'gold' })}</div>`}
      <div class="chicken-now ${g.twist === 'gold' ? 'gold' : ''}"><span id="p-value">${shown(g, phoneValue(pc))}</span><small>${L('poena', 'points')}</small></div>
      <div class="cash-btn">${L('IZLAZIM!', 'I’M OUT!')} 🏃</div>
      <p class="muted">${L('ili čekaj još malo… 😈', 'or hold on a bit longer… 😈')}</p>
    </section>`;
}

export function onPrivate(pc, type, payload) {
  const g = pc.state?.game;
  if (type !== 'cashed' || !g || g.id !== 'chicken' || payload?.nonce !== g.nonce || payload.round !== g.round) return;
  pc.local.banked = payload.value;
  pc.local.sent = false;
  if (g.step === 'live') pc.render();
}

export function playerTap(pc) {
  const g = pc.state.game;
  if (!g || g.step !== 'live' || !g.ids.includes(pc.id)) return;
  if (pc.local.sent || pc.local.banked != null) return;
  if (phoneValue(pc) < 1) return; // još nema šta da se uzme
  pc.local.sent = true;
  navigator.vibrate?.(40);
  pc.send('cash', { nonce: g.nonce, round: g.round });
  pc.render();
  // Ako potvrda ne stigne (poruka se izgubila), vrati dugme.
  const key = pc.local.roundKey;
  setTimeout(() => {
    if (pc.local.roundKey === key && pc.local.sent && pc.local.banked == null && pc.state.game?.step === 'live') {
      pc.local.sent = false;
      pc.render();
    }
  }, 2500);
}

// 🤖 Robot („Probaj sam“): izlazi posle 2–9 sekundi — nekad kukavica, nekad pukne.
export function bot(ctx, id, act) {
  const g = ctx.state.game;
  if (g?.step !== 'live' || !g.ids.includes(id) || Object.hasOwn(g._cashed, id)) return;
  const round = g.round;
  act(`r${round}`, (2000 + Math.random() * 7000) * ctx.speed, () => onMessage(ctx, id, 'cash', { nonce: g.nonce, round }));
}
