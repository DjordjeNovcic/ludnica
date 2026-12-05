// 🧠 Memorija
// Na par sekundi se pokaže niz simbola, pa se sakrije. Na telefonu ponovi tačan redosled.
// Namerno prosto (kao u prvoj verziji): simboli su uvek isti, svaka runda je za jedan duža,
// a u poslednjoj su simboli namerno slični (zamke 😈). Bez tema koje se menjaju i bez preokreta.
// Poeni: ceo niz tačno +2, bar pola simbola na pravom mestu +1.
import { esc, shuffle } from '../ui.js';
import { L } from '../i18n.js';
import { P, intro, introPhone, randPick, reactBar, resultsAttrs, revealSound, since, startTimer, stopTimer, timerHost, timerPhone } from './common.js';
import { comicBurst } from '../art/c2-fx.js';

export const meta = {
  id: 'memory',
  get name() { return L('Memorija', 'Memory'); },
  emoji: '🧠',
  blitz: true,
  get rules() {
    return L(
      'Na par sekundi se pokaže <b>niz simbola</b>. Zapamti ga i ponovi na telefonu. Ceo niz tačno <b>+2</b>, bar pola na pravom mestu <b>+1</b>.',
      'A <b>row of symbols</b> shows for a few seconds. Memorise it and repeat it on your phone. Whole row right <b>+2</b>, at least half in the right place <b>+1</b>.',
    );
  },
};

const LENGTHS = [4, 5, 6, 7, 7];
const SHOW_PER_SYMBOL = 900;
const ANSWER_MS = 25000;
// Uvek isti simboli (tastatura se ne menja iz runde u rundu), a u poslednjoj rundi „crveno-okrugli“.
// Nijedan simbol ne sme da „sadrži“ drugi (bez boja kože i ZWJ nizova).
const NORMAL = ['🍎', '🚗', '⭐', '🐶', '🎈', '🌙', '🔑', '🍕'];
const TRAPS = ['🍎', '🍏', '🍅', '🍒', '🔴', '🟠', '🧡', '❤️'];

export function start(ctx) {
  // _pad: raspored tastera je isti kroz celu igru (osim runde sa zamkama, koja ima svoje simbole).
  ctx.state.game = { id: 'memory', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds: LENGTHS.length, step: 'intro', _pad: shuffle(NORMAL), _trapPad: shuffle(TRAPS) };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  const trap = g.round === g.rounds;
  const pool = trap ? g._trapPad : g._pad;
  const secret = Array.from({ length: LENGTHS[g.round - 1] }, () => randPick(pool));
  // Ceo niz se vidi par sekundi (g.show), pa se sakrije; _want i _answers su tajni.
  Object.assign(g, {
    trap, pool: [...pool], _want: secret, _answers: {}, sent: [],
    length: secret.length, need: secret.length, show: secret, want: null, result: null, step: 'show',
  });
  g.ids = ctx.activePlayers().map((p) => p.id);
  stopTimer(g);
  ctx.sound('go');
  ctx.broadcast();
  const round = g.round;
  ctx.after(secret.length * SHOW_PER_SYMBOL + 800, () => askRound(ctx, round));
}

function askRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round) return;
  g.show = null; // niz se više ne vidi — sad se pamti
  g.step = 'answer';
  startTimer(ctx, g, ANSWER_MS);
  ctx.sound('count'); // neutralan znak (ne zujalica za grešku)
  ctx.broadcast();
  ctx.after(ANSWER_MS, () => reveal(ctx, round));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (type !== 'seq' || g.step !== 'answer' || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids.includes(from) || Object.hasOwn(g._answers, from)) return;
  // Samo simboli ove runde (bilo šta drugo bi se iscrtalo na TV-u i telefonima).
  const seq = Array.isArray(payload.seq) ? payload.seq.slice(0, g._want.length).map(String).filter((s) => g.pool.includes(s)) : [];
  g._answers[from] = seq;
  g.sent = Object.keys(g._answers);
  ctx.sound('pass');
  if (g.ids.every((id) => Object.hasOwn(g._answers, id) || !ctx.player(id)?.connected)) reveal(ctx, g.round);
  else ctx.broadcast();
}

// Simbol se računa samo ako je na svom mestu. Ceo niz +2, bar pola +1.
export const pointsFor = (secret, seq) => {
  const ok = seq.map((s, i) => s === secret[i]);
  const hits = ok.filter(Boolean).length;
  const perfect = hits === secret.length && seq.length === secret.length;
  return { ok, hits, perfect, pts: perfect ? 2 : hits * 2 >= secret.length ? 1 : 0 };
};

function reveal(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'answer') return;
  ctx.clearTimers();
  stopTimer(g);
  const want = g._want;
  const rows = g.ids.map((id) => {
    const seq = g._answers[id] ?? [];
    return { id, seq, ...pointsFor(want, seq) };
  }).sort((a, b) => b.pts - a.pts || b.hits - a.hits);
  for (const r of rows) {
    const p = ctx.player(r.id);
    if (p) p.score += r.pts;
  }
  g.want = want;
  g.result = rows;
  g.step = 'reveal';
  revealSound(ctx, rows.length);
  ctx.broadcast();
  ctx.after(Math.max(4000, 1800 + rows.length * 380), () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

const strip = (seq, cls = '') => `<div class="sym-row ${cls}" style="--n:${seq.length}">${seq.map((s, k) => `<span class="sym" style="--k:${k}">${esc(s)}</span>`).join('')}</div>`;

const labelOf = (g) => `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}${g.trap ? ` · 😈 ${L('zamke', 'traps')}` : ''}</div>`;
const trapNote = (g) => (g.trap ? `<p class="muted mem-trap">${L('Pažljivo — simboli su slični 😈', 'Careful — the symbols look alike 😈')}</p>` : '');

const perfectText = () => `🧠 ${L('savršeno', 'perfect')}`;
// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'answer' ? g.ids.filter((id) => !g.sent?.includes(id)) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Kao red na TV-u: koliko simbola je na pravom mestu i niz koji je igrač poslao (❌ = pogrešan simbol).
export function roundNote(g, p) {
  const r = g.result?.find?.((x) => x.id === p.id);
  if (!r) return '';
  if (!r.seq?.length) return `💤 ${L('nije poslao/la', 'didn’t send one')}`;
  if (r.perfect) return perfectText();
  return `${r.hits ?? 0}/${g.want?.length ?? r.seq.length} · ${r.seq.map((s, k) => (r.ok?.[k] ? esc(s) : '❌')).join('')}`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return intro(meta, L(`${g.rounds} rundi · niz od ${LENGTHS[0]} do ${LENGTHS[LENGTHS.length - 1]} simbola · u poslednjoj rundi zamke 😈`, `${g.rounds} rounds · rows of ${LENGTHS[0]} to ${LENGTHS[LENGTHS.length - 1]} symbols · traps in the last round 😈`));
  const head = labelOf(g);
  if (g.step === 'show') {
    return `<section class="talk-live">${head}<h1>${L('Zapamti!', 'Remember!')}</h1>${strip(g.show ?? [], 'big mem-show')}${trapNote(g)}</section>`;
  }
  if (g.step === 'answer') {
    return `
      <section class="talk-live">${head}
        <h1>${L('Ponovi na telefonu 🧠', 'Repeat it on your phone 🧠')}</h1>
        ${strip(Array(g.need).fill('❔'), 'big')}
        ${timerHost(g)}
        <p class="muted">${L('Poslalo', 'Sent')}: ${g.sent.length}/${g.ids.length}</p>
        <ul class="player-row mem-sent">${g.ids.map((id) => `<li class="player-chip ${g.sent.includes(id) ? 'cashed' : ''}"><span class="avatar">${P(players, id)?.avatar ?? ''}</span><span class="name">${esc(P(players, id)?.name ?? '')}</span><span>${g.sent.includes(id) ? '✅' : '🤔'}</span></li>`).join('')}</ul>
      </section>`;
  }
  return `
    <section class="talk-live mem-reveal">${head}
      ${strip(g.want, 'big mem-answer')}
      <ol ${resultsAttrs(g.result.length)}>${g.result.map((r, i) => `
        <li class="result-row ${r.perfect ? 'perfect' : ''}" style="--i:${i}">
          <span class="place">${i + 1}</span><span class="avatar">${P(players, r.id)?.avatar ?? ''}</span>
          <span class="name">${esc(P(players, r.id)?.name ?? '')} ${r.perfect ? `<span class="tag-pill lion">${perfectText()}</span>` : ''}</span>
          <span class="ms seq-small">${r.seq.map((s, k) => `<span class="${r.ok[k] ? 'ok' : 'bad'}" style="--k:${k}">${esc(s)}</span>`).join('') || '—'}</span>
          <span class="pts ${r.pts ? 'plus' : ''}">+${r.pts}</span>
        </li>`).join('')}</ol>
    </section>`;
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  if (g.step === 'intro') return introPhone(meta, pc.state.online ? L('Niz se pokaže na par sekundi — zapamti ga!', 'The row shows for a few seconds — remember it!') : L('Gledaj tablu dok se niz pokazuje!', 'Watch the board while the row shows!'));
  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) { local.key = key; local.seq = []; local.sent = false; local.hitSym = null; }
  if (!g.ids?.includes(id)) {
    return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', 'You’re in from the next round')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  }
  if (g.step === 'show') {
    // Online: niz na samom telefonu, u jednom redu (redosled se čita sleva nadesno). Uz TV: gledaj tablu.
    return pc.state.online && g.show
      ? `<section class="tap-zone intro mem-show-phone">${labelOf(g)}<h2>${L('Zapamti!', 'Remember!')}</h2>${strip(g.show, 'mem-show mem-line')}${trapNote(g)}</section>`
      : `<section class="tap-zone intro"><div class="huge">👀</div><h2>${pc.state.online ? L('Zapamti!', 'Remember!') : L('Gledaj tablu i pamti!', 'Watch the board and remember!')}</h2>${trapNote(g)}</section>`;
  }
  if (g.step === 'answer') {
    if (g.sent?.includes(id) || local.sent) {
      return `<section class="tap-zone intro"><div class="huge">🤞</div>${strip(local.seq)}<p class="muted">${L('Čekamo ostale…', 'Waiting for the others…')}</p>${timerPhone(g, local)}</section>`;
    }
    return `
      <section class="tap-zone talk-phone mem-phone">
        <h2>${L('Ponovi niz', 'Repeat it')} (${local.seq.length}/${g.need})</h2>
        ${timerPhone(g, local)}
        <div class="sym-row slots">${Array.from({ length: g.need }, (_, i) => `<span class="sym ${local.seq[i] != null ? 'full' : i === local.seq.length ? 'next' : ''} ${i === local.seq.length - 1 ? 'last' : ''}" ${i === local.seq.length - 1 ? `style="--since:${since(local, 'slot', `${key}:${local.seq.length}`)}"` : ''}>${local.seq[i] != null ? esc(local.seq[i]) : '·'}</span>`).join('')}</div>
        <div class="sym-pad">${g.pool.map((s) => `<button class="sym-btn ${local.hitSym?.v === s ? 'hit' : ''}" data-g="sym" data-v="${esc(s)}" ${local.hitSym?.v === s ? `style="--since:${since(local, 'key', `${key}:${local.hitSym.n}`)}"` : ''}>${esc(s)}</button>`).join('')}</div>
        <div class="word-actions"><button class="btn" data-g="back">⌫</button><button class="btn" data-g="clear">✖</button><button class="btn primary" data-g="send" ${local.seq.length === g.need ? '' : 'disabled'}>${L('Pošalji', 'Send')}</button></div>
      </section>`;
  }
  const r = g.result.find((x) => x.id === id);
  // Poređenje red po red: gore tačan niz, dole moj — sa pečatima ✔/✘.
  const mineRow = r?.seq?.length ? `<div class="sym-row mem-mine">${r.seq.map((s, k) => `<span class="sym ${r.ok[k] ? 'ok' : 'bad'}" style="--k:${k}">${esc(s)}</span>`).join('')}</div>` : '';
  return `
    <section class="tap-zone result mem-result ${r?.perfect ? 'perfect' : r?.pts ? 'near' : 'miss'}">
      <div class="huge">${r?.perfect ? `${comicBurst('', { cls: 'stay back' })}<span>🧠</span>` : r?.pts ? '🙂' : '🫠'}</div>
      ${strip(g.want, 'mem-want')}
      ${mineRow}
      <h2>${r?.seq?.length ? (r.perfect ? L('Savršeno!', 'Perfect!') : L(`${r.hits}/${g.want.length} na pravom mestu`, `${r.hits}/${g.want.length} in the right place`)) : L('Nisi poslao/la niz', 'You didn\'t send one')}</h2>
      <p class="pts-big">+${r?.pts ?? 0}</p>
    </section>`;
}

export function playerTap(pc, event) {
  const btn = event?.target?.closest?.('[data-g]');
  const g = pc.state.game;
  if (!btn || g.step !== 'answer' || !g.ids?.includes(pc.id)) return;
  const { local } = pc;
  const what = btn.dataset.g;
  if (what === 'sym' && local.seq.length < g.need) {
    local.seq.push(btn.dataset.v);
    // Taster „odskoči“ posle dodira (ekran se crta iznova, pa :active ne bi stigao da se vidi).
    local.hitSym = { v: btn.dataset.v, n: (local.hitSym?.n ?? 0) + 1 };
  }
  if (what === 'back') local.seq.pop();
  if (what === 'clear') local.seq = [];
  if (what === 'send' && local.seq.length === g.need) {
    local.sent = true;
    pc.send('seq', { nonce: g.nonce, round: g.round, seq: local.seq });
  }
  pc.render();
}

// 🏅 Lični rekord (stats.js): najduži niz ponovljen bez greške.
export function record(g, id) {
  if (g?.step !== 'reveal') return null;
  const r = g.result?.find((x) => x.id === id);
  return r?.perfect && g.want?.length ? { id: 'memory', v: g.want.length, low: false } : null;
}

// 🤖 Robot („Probaj sam“): pamti niz, ali svaki simbol pogreši u oko 15% slučajeva.
export function bot(ctx, id, act) {
  const g = ctx.state.game;
  if (g?.step !== 'answer' || !g.ids.includes(id) || Object.hasOwn(g._answers, id)) return;
  const seq = g._want.map((s) => (Math.random() < 0.15 ? randPick(g.pool) : s));
  const round = g.round;
  act(`r${round}`, (2500 + Math.random() * 4000) * ctx.speed, () => onMessage(ctx, id, 'seq', { nonce: g.nonce, round, seq }));
}
