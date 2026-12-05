// 🔥 Šibice
// Svako dobije šibicu tajne dužine (sve su različite), ali je vidi samo OTPRILIKE: „kratka“,
// „srednja“ ili „duga“ (procena je namerno mutna — duga možda i nije najduža). Onda svako odluči:
// zadrži, ili zameni NASLEPO sa nekim. Zamene se izvršavaju redom kojim su poslate, a TV ih na
// kraju odigra jednu po jednu. Na kraju: najduža +3, najkraća −1, ostali +1.
// Raznolikost: dužine u cm, koliko je procena mutna (i da li ima 3 ili 5 „korpi“) i vreme za
// odluku su nasumični; runde imaju preokrete: 🔻 najkraća pobeđuje, 🔁 obavezna zamena,
// 🃏 tajni džoker, 🔍 tačno znaš, 🙈 naslepo, ⚖️ sredina pobeđuje, 👀 proviri kod drugog.
import { esc, shuffle } from '../ui.js';
import { P, intro, introPhone, pickTwists, randStep, reactBar, since, startTimer, stopTimer, timerHost, timerPhone, twistBadge } from './common.js';
import { L } from '../i18n.js';
import { flameArt, jokerArt } from '../art/straws.js';
import { comicBurst } from '../art/c2-fx.js';

export const meta = {
  id: 'straws',
  get name() { return L('Šibice', 'Matchsticks'); },
  emoji: '🔥',
  min: 3,
  get rules() { return L('Svako vidi samo <b>svoju šibicu</b>, i to otprilike: kratka, srednja ili duga. Zadrži je ili je <b>zameni naslepo</b> sa nekim. Najduža <b>+3</b>, najkraća <b>−1</b>, ostali <b>+1</b> (ako preokret ne kaže drugačije).', 'Everyone sees only <b>their own matchstick</b>, and only roughly: short, medium or long. Keep it or <b>swap it blind</b> with someone. Longest <b>+3</b>, shortest <b>−1</b>, everyone else <b>+1</b> (unless a twist says otherwise).'); },
};

const ROUNDS = 3;
const SWAP_MS = 1300; // jedna zamena na TV-u
const JOKER = 2;      // 🃏 bonus za onoga ko na kraju drži džokera

export const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🔥', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'shortest', emoji: '🔻', get name() { return L('Najkraća pobeđuje', 'Shortest wins'); }, get hint() { return L('Najkraća +3, najduža −1', 'Shortest +3, longest −1'); } },
  { id: 'mustswap', emoji: '🔁', get name() { return L('Obavezna zamena', 'Must swap'); }, get hint() { return L('Svi MORAJU da menjaju sa nekim', 'Everyone HAS to swap with someone'); } },
  { id: 'joker', emoji: '🃏', get name() { return L('Tajni džoker', 'Secret joker'); }, get hint() { return L(`Jedna šibica je džoker: ko je drži na kraju +${JOKER}`, `One stick is the joker: whoever holds it at the end +${JOKER}`); } },
  { id: 'exact', emoji: '🔍', get name() { return L('Oštro oko', 'Sharp eye'); }, get hint() { return L('Svako vidi TAČNO koliko je njegova duga', 'Everyone sees EXACTLY how long theirs is'); } },
  { id: 'blind', emoji: '🙈', get name() { return L('Naslepo', 'Blind'); }, get hint() { return L('Niko ne vidi ni svoju šibicu', 'Nobody sees even their own stick'); } },
  { id: 'middle', emoji: '⚖️', get name() { return L('Zlatna sredina', 'Golden middle'); }, get hint() { return L('Srednja po dužini +3, najduža i najkraća −1', 'The middle one +3, longest and shortest −1'); } },
  { id: 'peek', emoji: '👀', get name() { return L('Proviri', 'Peek'); }, get hint() { return L('Vidiš i procenu jednog drugog igrača', 'You also see one other player’s estimate'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g.twist) ?? TWISTS[0];

export function start(ctx) {
  const twists = pickTwists('straws', TWISTS, ROUNDS).map((t) => t.id);
  ctx.state.game = { id: 'straws', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds: ROUNDS, step: 'intro', _twists: twists };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

// Dužina šibice za prikaz (u cm) → 25–100 % visine.
export const stickPct = (cm, cms) => {
  const lo = Math.min(...cms); const hi = Math.max(...cms);
  return Math.round(25 + ((cm - lo) / Math.max(0.1, hi - lo)) * 75);
};

// Mutna procena: pravi položaj (0–1) ± fuzz, pa u 3 (ili 5) korpi. Najduža je obično „duga“, ali ne uvek,
// a „duga“ može da bude i srednja — zato odluka ima smisla.
export function fuzzyCat(len, n, fuzz = 0.4, buckets = 3) {
  const q = (len - 1) / Math.max(1, n - 1) + (Math.random() * 2 - 1) * fuzz;
  if (buckets === 5) return q < 0.15 ? 'xshort' : q < 0.4 ? 'short' : q <= 0.6 ? 'mid' : q <= 0.85 ? 'long' : 'xlong';
  return q < 0.34 ? 'short' : q > 0.66 ? 'long' : 'mid';
}
const CAT_PCT = { xshort: 30, short: 42, mid: 64, long: 84, xlong: 96 };
const catName = (c) => ({ xshort: L('baš kratka', 'very short'), short: L('kratka', 'short'), mid: L('srednja', 'medium'), long: L('duga', 'long'), xlong: L('baš duga', 'very long') })[c] ?? '?';

// Poeni za konačnu dužinu (rang 1 = najkraća … n = najduža).
export function gainFor(twist, rank, n) {
  if (twist === 'shortest') return rank === 1 ? 3 : rank === n ? -1 : 1;
  if (twist === 'middle') {
    const mids = n % 2 ? [(n + 1) / 2] : [n / 2, n / 2 + 1];
    return mids.includes(rank) ? 3 : rank === 1 || rank === n ? -1 : 1;
  }
  return rank === n ? 3 : rank === 1 ? -1 : 1;
}

function sendStick(ctx, id) {
  const g = ctx.state.game;
  if (!g._cats?.[id]) return;
  const rank = g._sticks[id];
  const others = g.ids.filter((x) => x !== id);
  const peekAt = g.twist === 'peek' ? others[(g.ids.indexOf(id) + g._peekShift) % others.length] : null;
  ctx.sendTo(id, 'stick', {
    nonce: g.nonce, round: g.round, n: g.ids.length,
    cat: g.twist === 'blind' ? null : g._cats[id],
    exact: g.twist === 'exact' ? { rank, cm: g._cm[rank - 1] } : null,
    joker: g.twist === 'joker' && g._joker === rank,
    peek: peekAt ? { id: peekAt, cat: g._cats[peekAt] } : null,
  });
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g.ids = ctx.activePlayers().map((p) => p.id);
  g.twist = g._twists[g.round - 1] ?? 'classic';
  const n = g.ids.length;
  const lens = shuffle(g.ids.map((_, i) => i + 1));
  const fuzz = randStep(0.25, 0.5, 0.05);
  const buckets = n >= 5 && Math.random() < 0.5 ? 5 : 3;
  // Tajne (samo kod domaćina): prave dužine (rang + cm), mutne procene, džoker i zamene.
  g._sticks = Object.fromEntries(g.ids.map((id, i) => [id, lens[i]]));
  const cms = new Set();
  while (cms.size < n) cms.add(randStep(3, 14, 0.5));
  g._cm = [...cms].sort((a, b) => a - b); // cm za rang 1…n
  g._cats = Object.fromEntries(g.ids.map((id) => [id, fuzzyCat(g._sticks[id], n, fuzz, buckets)]));
  g._joker = g.twist === 'joker' ? randStep(1, n) : null;
  g._peekShift = randStep(0, n);
  g._swaps = [];
  const ms = randStep(18000, 28000, 1000);
  Object.assign(g, { step: 'choose', decided: {}, result: null });
  startTimer(ctx, g, ms);
  ctx.sound('go');
  ctx.broadcast();
  for (const id of g.ids) sendStick(ctx, id);
  const round = g.round;
  ctx.after(ms, () => reveal(ctx, round));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids?.includes(from)) return;
  // Telefon koji se osvežio traži svoju šibicu ponovo.
  if (type === 'need-stick') { if (g.step === 'choose') sendStick(ctx, from); return; }
  if (type !== 'decide' || g.step !== 'choose' || g.decided[from]) return;
  const to = payload.with;
  if (to && (!g.ids.includes(to) || to === from)) return;
  if (!to && g.twist === 'mustswap') return;
  g.decided[from] = true;
  if (to) g._swaps.push([from, to]);
  ctx.sound('pass');
  if (g.ids.every((id) => g.decided[id] || !ctx.player(id)?.connected)) reveal(ctx, g.round);
  else ctx.broadcast();
}

// Otkrivanje: prvo svi štapići kako su podeljeni, pa zamene jedna po jedna, pa poeni.
function reveal(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'choose') return;
  ctx.clearTimers();
  stopTimer(g);
  const start = { ...g._sticks };
  const sticks = { ...g._sticks };
  const steps = [{ ...sticks }];
  for (const [a, b] of g._swaps) { [sticks[a], sticks[b]] = [sticks[b], sticks[a]]; steps.push({ ...sticks }); }
  const n = g.ids.length;
  const gained = {};
  for (const id of g.ids) gained[id] = gainFor(g.twist, sticks[id], n) + (g._joker && sticks[id] === g._joker ? JOKER : 0);
  g.result = { start, sticks: steps[0], final: sticks, swaps: g._swaps, gained, n, k: 0, done: false, cats: { ...g._cats }, cm: g._cm, joker: g._joker };
  g.step = 'reveal';
  ctx.sound('tick');
  ctx.broadcast();
  const r = g.result;
  g._swaps.forEach((_, i) => ctx.after(1600 + i * SWAP_MS, () => {
    if (g.round !== round) return;
    r.k = i + 1;
    r.sticks = steps[i + 1];
    ctx.sound('pass');
    ctx.broadcast();
  }));
  ctx.after(1600 + g._swaps.length * SWAP_MS + 300, () => {
    if (g.round !== round) return;
    r.done = true;
    for (const [id, pts] of Object.entries(gained)) {
      const p = ctx.player(id);
      if (p) p.score += pts;
    }
    ctx.sound('end');
    ctx.broadcast();
    ctx.after(5500, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
  });
}

// Šibica: plamen (crtež), dim (kad dogori), glava i drvo (CSS). attrs: npr. data-key i --dx za zamenu na TV-u.
const stick = (pct, cls = '', attrs = '') => `<div class="stick ${cls}" ${attrs}><div class="stick-in"><div class="stick-flame">${flameArt()}</div><div class="stick-smoke"><i></i><i></i><i></i></div><div class="stick-head"></div><div class="stick-body" style="height:${pct}%"></div></div></div>`;
const nameOf = (players, id) => `${P(players, id)?.avatar ?? ''} ${esc(P(players, id)?.name ?? '')}`;
const cmText = (cm) => `${L(String(cm).replace('.', ','), String(cm))} cm`;
// Šibica koju igrač trenutno drži: dužina i kako je na početku izgledala — ispod imena na TV-u i u spisku „posle runde“ na telefonu.
const stickNote = (g, r, id) => `${cmText(r.cm[r.sticks[id] - 1])} · ${L('videlo se', 'looked')}: ${g.twist === 'blind' ? '🙈' : g.twist === 'exact' ? '🔍' : catName(r.cats?.[id])}`;
// Naslov otkrivanja: kako su podeljene → zamena po zamena → ko pobeđuje (TV i telefon u online sobi).
const revealTitle = (g, r) => (r.done
  ? (g.twist === 'shortest' ? L('🔻 Ko ima najkraću?', '🔻 Who has the shortest?') : g.twist === 'middle' ? L('⚖️ Ko je u sredini?', '⚖️ Who’s in the middle?') : L('🔥 Ko ima najdužu?', '🔥 Who has the longest?'))
  : r.k ? L(`Zamena ${r.k}/${r.swaps?.length ?? r.k}`, `Swap ${r.k}/${r.swaps?.length ?? r.k}`) : L('Ovako su podeljene…', 'This is how they were dealt…'));

// Spisak „posle runde“ na telefonu čeka da se sve zamene odigraju (tek tada se i dele poeni).
export const roundReady = (g) => !!g.result?.done;
// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'choose' ? g.ids.filter((id) => !g.decided[id]) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Spisak stoji tokom celog otkrivanja: dužine se menjaju kako zamene idu, a „⇄ sa kim“ (ko je tražio zamenu)
// stiže tek kad se ta zamena odigra.
export function roundNote(g, p, players) {
  const r = g.result;
  if (r?.sticks?.[p.id] == null || r.cm?.[r.sticks[p.id] - 1] == null) return '';
  const swap = (r.swaps ?? []).slice(0, r.k ?? 0).find((s) => s?.[0] === p.id);
  return `${r.joker && r.joker === r.sticks[p.id] ? '🃏 ' : ''}${stickNote(g, r, p.id)}${swap ? ` · ⇄\u00A0${P(players ?? [], swap[1])?.avatar ?? ''}` : ''}`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return intro(meta, L(`${g.rounds} runde · dužinu svoje šibice znaš samo otprilike · zamene idu redom kojim su poslate — i mogu da se ukrste 😈 · pazi na preokrete 🌀`, `${g.rounds} rounds · you only roughly know your stick's length · swaps happen in the order they're sent — and they can cross 😈 · watch for twists 🌀`));
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>${twistBadge(twistOf(g), g.step === 'choose')}`;
  if (g.step === 'choose') {
    return `
      <section class="talk-live" data-twist="${g.twist}">${label}
        <h1>${g.twist === 'mustswap' ? L('🔥 Sa kim menjaš?', '🔥 Who will you swap with?') : L('🔥 Zadržati ili zameniti?', '🔥 Keep or swap?')}</h1>
        <p class="rules">${L('Gledaj svoju šibicu na telefonu — i lica ostalih 😏 · odlučilo', 'Check your matchstick on your phone — and everyone\'s faces 😏 · decided')} ${Object.keys(g.decided).length}/${g.ids.length}</p>
        ${timerHost(g)}
        <div class="sticks-row">${g.ids.map((id) => `<div class="stick-col ${g.decided[id] ? 'decided' : ''}" style="--i:${g.ids.indexOf(id)}">${stick(60, 'hidden')}<span>${nameOf(players, id)} ${g.decided[id] ? '✅' : '🤔'}</span></div>`).join('')}</div>
      </section>`;
  }
  const r = g.result;
  const cur = r.k > 0 && !r.done ? r.swaps[r.k - 1] : null;
  const win = (rank) => gainFor(g.twist, rank, r.n) === 3;
  const lose = (rank) => gainFor(g.twist, rank, r.n) < 0;
  const log = r.swaps.length
    ? r.swaps.map(([a, b], i) => `<span class="swap-step ${i < r.k ? 'done' : ''} ${i === r.k - 1 && !r.done ? 'now' : ''}">${i + 1}. ${nameOf(players, a)} ⇄ ${nameOf(players, b)}</span>`).join('')
    : `<span>${L('Niko nije menjao 🤝', 'Nobody swapped 🤝')}</span>`;
  // Zamena: dve šibice se ukrste u luku. Šibica u koloni je NOV element (ključ = poslednja zamena u kojoj
  // je kolona učestvovala), pa doleti sa mesta druge kolone (--dx = razmak u kolonama).
  const lastSwap = (id) => { for (let k = r.k; k > 0; k--) if (r.swaps[k - 1].includes(id)) return k; return 0; };
  const swapAttrs = (id, i) => {
    const k = lastSwap(id);
    if (!k) return 'data-key="s0"';
    const [a, b] = r.swaps[k - 1];
    return `data-key="s${k}" style="--dx:${g.ids.indexOf(a === id ? b : a) - i}"`;
  };
  return `
    <section class="talk-live straws-reveal ${r.done ? 'done' : ''}" data-twist="${g.twist}" data-joker="${r.joker ?? ''}" style="--n:${g.ids.length}">${label}
      <h2>${revealTitle(g, r)}</h2>
      <div class="sticks-row">${g.ids.map((id, i) => `
        <div class="stick-col ${r.done && win(r.sticks[id]) ? 'long' : ''} ${r.done && lose(r.sticks[id]) ? 'short' : ''} ${cur?.includes(id) ? 'swapping' : ''}" style="--i:${i}" data-start="${r.start[id]}" data-len="${r.sticks[id]}">
          ${r.joker === r.sticks[id] ? `<b class="stick-joker" data-key="j${lastSwap(id)}">${jokerArt()}</b>` : ''}
          ${stick(stickPct(r.cm[r.sticks[id] - 1], r.cm), `lit ${lastSwap(id) ? (r.swaps[lastSwap(id) - 1][0] === id ? 'fly-a' : 'fly-b') : ''}`, swapAttrs(id, i))}
          <span>${nameOf(players, id)}</span>
          <small class="muted">${stickNote(g, r, id)}</small>
          ${r.done ? `<b class="pts ${r.gained[id] > 0 ? 'plus' : 'minus'}">${r.gained[id] > 0 ? '+' : ''}${r.gained[id]}</b>` : ''}
        </div>`).join('')}</div>
      <p class="muted swap-log">${log}</p>
    </section>`;
}

// Naslov sopstvenog rezultata, prema preokretu (🔻 najkraća / ⚖️ sredina pobeđuju), isto kao poeni (gainFor).
function myTitle(g, r, id) {
  const rank = r.sticks[id];
  const gain = gainFor(g.twist, rank, r.n);
  const extreme = rank === r.n ? L('najduža', 'longest') : L('najkraća', 'shortest');
  const title = gain === 3
    ? (g.twist === 'shortest' ? L('🔻 Najkraća — pobeda!', '🔻 Shortest — you win!') : g.twist === 'middle' ? L('⚖️ Zlatna sredina!', '⚖️ Golden middle!') : L('🔥 Najduža!', '🔥 Longest!'))
    : gain < 0 ? `😬 ${extreme[0].toUpperCase()}${extreme.slice(1)}…`
      : g.twist === 'middle' ? L('Blizu sredine', 'Near the middle') : L('Sredina', 'In the middle');
  return `${title}${r.start[id] !== rank ? L(' (posle zamene)', ' (after swapping)') : ''}${r.joker === rank ? ' 🃏' : ''}`;
}

// Online soba (bez TV-a): otkrivanje na telefonu — isti prizor kao na TV-u, samo uspravno: red šibica svih igrača
// (svoja kolona je obeležena), zamene jedna po jedna (dve šibice se ukrste u luku), džoker, pa ko pobeđuje.
// Telefon se crta iznova pri svakom stanju, pa bi animacije stalno kretale ispočetka. Zato svaka ima svoj sat:
// „izrastanje“ ide po satu koraka (--t), let šibica po satu zamene (--sw: pre koliko je OVA zamena stigla),
// a kraj po --ft. Lete samo šibice iz zamene koja je upravo stigla — starije već stoje na svom mestu.
function revealPhone(pc, g, r) {
  const { id, local } = pc;
  const players = pc.state.players;
  const n = g.ids.length;
  const mine = r.sticks[id] != null; // gledalac (nije u rundi) vidi isti prizor, bez svoje kolone
  const swaps = r.swaps ?? [];
  const cur = r.k > 0 && !r.done ? swaps[r.k - 1] : null; // zamena koja se upravo odigrava
  const pts = mine ? r.gained?.[id] ?? 0 : 0;
  const cols = g.ids.map((pid, i) => {
    const rank = r.sticks[pid];
    const pct = stickPct(r.cm[rank - 1], r.cm);
    const gain = gainFor(g.twist, rank, r.n);
    const got = r.gained?.[pid] ?? 0;
    // Šibica u koloni je stigla iz kolone onog drugog: --dx = koliko kolona levo/desno je bila.
    const fly = cur?.includes(pid) ? (cur[0] === pid ? 'fly-a' : 'fly-b') : '';
    const dx = fly ? g.ids.indexOf(cur[0] === pid ? cur[1] : cur[0]) - i : 0;
    const cm = cmText(r.cm[rank - 1]).split(' ');
    return `
        <div class="stick-col sl-col ${pid === id ? 'me' : ''} ${fly ? 'swapping' : ''} ${r.done && gain === 3 ? 'long' : ''} ${r.done && gain < 0 ? 'short' : ''}" style="--i:${i}">
          ${r.joker && r.joker === rank ? `<b class="stick-joker ${fly ? 'moved' : ''}" style="--p:${pct}">${jokerArt()}</b>` : ''}
          ${stick(pct, `lit ${fly}`, fly ? `style="--dx:${dx}"` : '')}
          <span class="sl-av">${P(players, pid)?.avatar ?? ''}</span>
          <span class="sl-name">${esc(P(players, pid)?.name ?? '')}</span>
          ${r.done ? `<b class="pts ${got > 0 ? 'plus' : 'minus'}">${got > 0 ? '+' : ''}${got}</b>` : `<small class="sl-cm">${cm[0]}<i> ${cm[1]}</i></small>`}
        </div>`;
  }).join('');
  // Ispod naslova: ko sa kim baš sad menja (krupno); ispod šibica: sve zamene redom (samo likovi, da stane i 8 igrača).
  const now = cur
    ? `<p class="sl-now on"><span>${nameOf(players, cur[0])}</span><b>⇄</b><span>${nameOf(players, cur[1])}</span></p>`
    : `<p class="sl-now muted">${swaps.length ? L('Zamene idu jedna po jedna…', 'The swaps go one by one…') : L('Niko nije menjao 🤝', 'Nobody swapped 🤝')}</p>`;
  const log = swaps.length
    ? `<p class="sl-log">${swaps.map(([a, b], i) => `<span class="${i < r.k ? 'done' : ''} ${i === r.k - 1 ? 'now' : ''}">${i + 1}. ${P(players, a)?.avatar ?? ''}⇄${P(players, b)?.avatar ?? ''}</span>`).join('')}</p>`
    : '';
  const foot = !mine ? reactBar(L('Navijaj:', 'Cheer:'))
    : r.done ? `<p class="sl-mine"><span class="muted">${cmText(r.cm[r.sticks[id] - 1])}</span><b class="pts-big">${pts > 0 ? '+' : ''}${pts}</b></p>`
      : `<p class="sl-mine">${r.joker && r.joker === r.sticks[id] ? '🃏 ' : ''}${L('Tvoja', 'Yours')}: <b>${stickNote(g, r, id)}</b></p>`;
  return `
    <section class="tap-zone straws-live ${r.done ? `sl-done ${pts >= 3 ? 'win' : pts < 0 ? 'lose' : ''}` : ''} ${n > 6 ? 'many' : ''} ${mine ? '' : 'spect'}" data-twist="${g.twist}" style="--n:${n}; --sw:${since(local, 'straws-swap', `${g.nonce}:${g.round}:${r.k}`)}">
      ${r.done ? '' : `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>`}
      ${twistBadge(twistOf(g))}
      <h2 class="sl-title">${r.done && mine ? myTitle(g, r, id) : revealTitle(g, r)}</h2>
      ${r.done ? '' : now}
      <div class="sticks-row sl-row">${cols}</div>
      ${r.done ? '' : log}
      ${foot}
    </section>`;
}

export function onPrivate(pc, type, payload) {
  if (type !== 'stick') return;
  pc.local.stick = { key: `${payload.nonce}:${payload.round}`, ...payload };
  if (pc.state?.game?.id === 'straws') pc.render();
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const players = pc.state.players;
  if (g.step === 'intro') return introPhone(meta, L('Krij svoju šibicu od drugih 🤫', 'Hide your matchstick from the others 🤫'));
  const key = `${g.nonce}:${g.round}`;
  const mine = local.stick?.key === key ? local.stick : null;
  const spectator = !g.ids?.includes(id);
  const tw = twistOf(g);

  if (g.step === 'choose') {
    if (spectator) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', 'You\'re in from the next round')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
    // Nema šibice (npr. telefon se osvežio) — traži je ponovo (najviše jednom u 2 s).
    if (!mine && performance.now() - (local.askedAt ?? -1e9) > 2000) {
      local.askedAt = performance.now();
      pc.send('need-stick', { nonce: g.nonce, round: g.round });
    }
    const done = g.decided?.[id] || local.decidedKey === key;
    const look = !mine ? '⏳'
      : mine.exact ? `${stick(Math.round(25 + ((mine.exact.rank - 1) / Math.max(1, mine.n - 1)) * 75), 'lit')}<b class="stick-cat">${mine.exact.rank}/${mine.n} · ${cmText(mine.exact.cm)}</b>`
        : mine.cat ? `${stick(CAT_PCT[mine.cat], 'lit')}<b class="stick-cat">${catName(mine.cat)}</b>`
          : `${stick(60, 'hidden')}<b class="stick-cat">🙈 ?</b>`;
    return `
      <section class="tap-zone talk-phone straws-phone" data-fx="${done ? (local.choice ? 'swap' : 'keep') : ''}">
        <div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>
        ${twistBadge(tw)}
        <p class="muted">${L('Tvoja šibica', 'Your matchstick')}${mine ? L(` (od ${mine.n})${mine.exact ? '' : ' — otprilike'}`, ` (of ${mine.n})${mine.exact ? '' : ' — roughly'}`) : ''}:</p>
        <div class="my-stick ${mine?.exact ? '' : 'fuzzy'} ${done ? (local.choice ? 'swap' : 'keep') : ''}" data-cat="${mine ? mine.cat ?? 'none' : ''}">${look}</div>
        ${mine?.joker ? `<p class="straws-note joker"><i class="note-joker">${jokerArt()}</i> ${L(`Tvoja šibica je DŽOKER — ko je ima na kraju +${JOKER}`, `Your stick is the JOKER — whoever has it at the end +${JOKER}`)}</p>` : ''}
        ${mine?.peek ? `<p class="straws-note">👀 ${nameOf(players, mine.peek.id)}: <b>${catName(mine.peek.cat)}</b></p>` : ''}
        ${timerPhone(g, local)}
        ${done
          ? `<h2>${local.choice ? L(`Menjaš sa ${esc(P(players, local.choice)?.name ?? '')} ⇄`, `Swapping with ${esc(P(players, local.choice)?.name ?? '')} ⇄`) : L('Zadržavaš 🤞', 'Keeping it 🤞')}</h2><p class="muted">${L('Čekamo ostale…', 'Waiting for the others…')}</p>`
          : `${g.twist === 'mustswap' ? '' : `<button class="btn primary big" data-g="keep">🤞 ${L('Zadrži', 'Keep')}</button>`}
             <p class="muted">${g.twist === 'mustswap' ? L('Zameni naslepo sa:', 'Swap blind with:') : L('ili zameni naslepo sa:', 'or swap blind with:')}</p>
             <div class="throw-grid">${g.ids.filter((pid) => pid !== id).map((pid) => `<button class="throw-target" data-g="swap" data-v="${esc(pid)}"><span class="avatar">${P(players, pid)?.avatar ?? ''}</span><span class="name">${esc(P(players, pid)?.name ?? '')}</span></button>`).join('')}</div>`}
      </section>`;
  }

  const r = g.result;
  const { online } = pc.state;
  // Online soba (bez TV-a): telefon je jedini ekran, pa sam crta ceo prizor (red šibica, zamene, džoker) — i gledaocu.
  if (online && r.cm && r.start && r.sticks) return revealPhone(pc, g, r);
  // Ispod, uz „online“: samo ako stanje stigne od starije verzije igre (bez dužina) — telefon bar kaže dokle se stiglo.
  if (spectator || r.sticks[id] == null) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${online ? revealTitle(g, r) : L('Gledaj tablu!', 'Watch the board!')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  if (!r.done) {
    if (online) {
      const now = r.k ? r.swaps?.[r.k - 1] : null; // zamena koja se upravo odigrala
      return `<section class="tap-zone intro"><div class="huge">${r.k ? '⇄' : '🔥'}</div><h2>${revealTitle(g, r)}</h2><p${now ? '' : ' class="muted"'}>${now ? `${nameOf(players, now[0])} ⇄ ${nameOf(players, now[1])}` : r.swaps?.length ? L('Zamene idu jedna po jedna…', 'The swaps go one by one…') : L('Niko nije menjao 🤝', 'Nobody swapped 🤝')}</p></section>`;
    }
    return `<section class="tap-zone intro"><div class="huge">⇄</div><h2>${L('Gledaj tablu — zamene idu jedna po jedna…', 'Watch the board — the swaps go one by one…')}</h2></section>`;
  }
  const pts = r.gained[id] ?? 0;
  const rank = r.sticks[id];
  return `
    <section class="tap-zone result straws-res ${pts >= 3 ? 'win' : pts < 0 ? 'lose' : ''}">
      <div class="my-stick ${pts >= 3 ? 'long' : pts < 0 ? 'short' : ''}">${pts >= 3 ? comicBurst('', { cls: 'stay back' }) : ''}${stick(stickPct(r.cm[rank - 1], r.cm), 'lit')}</div>
      <h2>${myTitle(g, r, id)}</h2>
      <p class="muted">${cmText(r.cm[rank - 1])}</p>
      <p class="pts-big">${pts > 0 ? '+' : ''}${pts}</p>
    </section>`;
}

export function playerTap(pc, event) {
  const btn = event?.target?.closest?.('[data-g]');
  const g = pc.state.game;
  if (!btn || g.step !== 'choose' || !g.ids.includes(pc.id)) return;
  if (btn.dataset.g === 'keep' && g.twist === 'mustswap') return;
  const { local } = pc;
  local.decidedKey = `${g.nonce}:${g.round}`;
  local.choice = btn.dataset.g === 'swap' ? btn.dataset.v : null;
  pc.send('decide', { nonce: g.nonce, round: g.round, with: local.choice });
  pc.render();
}
