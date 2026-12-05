// 🔫 Vodeni pištolj
// Pištolj ide u krug. U jednoj od komora je voda (tajno). Na potezu biraš: OKINI ili DODAJ dalje
// (dodaješ najviše jednom po rundi). Svaki okidač koji prođe nosi sve više: +1, +2, +3…
// Koga pokvasi: −3 i runda je gotova. Što manje komora ostane — to je strašnije.
// Raznolikost: broj komora (5–8) i vreme za potez su nasumični svake runde, a runde imaju
// preokrete: ⚡ brzi okidač, 🚫 bez dodavanja, ✖️2 dupli rizik, 💦💦 dve mokre komore, 🔄 obrtanje smera.
// Posle okidanja: „klik… klik…“ (~1 s napetosti), pa tek onda suvo ili PLJAS.
// Ko izađe iz igre dok je na potezu — preskače se (ne okida se umesto njega).
import { esc, shuffle } from '../ui.js';
import { L } from '../i18n.js';
import { P, intro, introPhone, pickTwists, randStep, reactBar, startTimer, stopTimer, timerHost, timerPhone, twistBadge } from './common.js';
import { pistolArt, squirtScene } from '../art/squirt.js';
import { heroIntro } from '../art/c1fx.js';

export const meta = {
  id: 'squirt',
  emoji: '🔫',
  get name() { return L('Vodeni pištolj', 'Water Pistol'); },
  get rules() {
    return L(
      'Pištolj ide u krug. U jednoj komori je <b>voda</b> 💦<br>Na potezu biraš: <b>💦 Okini</b> ili <b>👉 Dodaj dalje</b><br>Prazna komora: <b>+1</b>, pa <b>+2</b>, <b>+3</b>… Voda: <b>−3</b> i kraj runde.',
      'The pistol goes around. One chamber holds <b>water</b> 💦<br>On your turn you choose: <b>💦 Pull</b> or <b>👉 Pass</b><br>Empty chamber: <b>+1</b>, then <b>+2</b>, <b>+3</b>… Water: <b>−3</b> and the round ends.',
    );
  },
};

const SPLASH = -3;
const CLICK_MS = 1100; // napetost posle okidanja

export const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🔫', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'quick', emoji: '⚡', get name() { return L('Brzi okidač', 'Quick trigger'); }, get hint() { return L('Samo 4 sekunde za potez!', 'Only 4 seconds per turn!'); } },
  { id: 'nopass', emoji: '🚫', get name() { return L('Bez dodavanja', 'No passing'); }, get hint() { return L('Svi moraju da okidaju', 'Everyone has to pull'); } },
  { id: 'risk', emoji: '✖️', get name() { return L('Dupli rizik', 'Double or nothing'); }, get hint() { return L('Okidači nose duplo — ali voda je −6', 'Pulls pay double — but water is −6'); } },
  { id: 'twowet', emoji: '💦', get name() { return L('Dve mokre komore', 'Two wet chambers'); }, get hint() { return L('Vode ima u DVE komore', 'There’s water in TWO chambers'); } },
  { id: 'reverse', emoji: '🔄', get name() { return L('Obrni smer', 'Reverse'); }, get hint() { return L('Dodavanje okreće smer kruga', 'Passing reverses the direction'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g.twist) ?? TWISTS[0];
const multOf = (g) => (g.twist === 'risk' ? 2 : 1);

export function start(ctx) {
  const order = shuffle(ctx.activePlayers().map((p) => p.id));
  const rounds = order.length <= 3 ? 3 : 2;
  const twists = pickTwists('squirt', TWISTS, rounds).map((t) => t.id);
  ctx.state.game = { id: 'squirt', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds, order, step: 'intro', turnIndex: 0, log: [], _twists: twists };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g.order = g.order.filter((id) => ctx.player(id)?.connected);
  if (g.order.length < 2) return ctx.finish();
  g.twist = g._twists[g.round - 1] ?? 'classic';
  g.chambers = randStep(5, 8);
  // Tajna: komore sa vodom (redom se okida 0, 1, 2…).
  const wet = new Set();
  while (wet.size < (g.twist === 'twowet' ? 2 : 1)) wet.add(randStep(0, g.chambers - 1));
  g._wet = [...wet];
  g.wetCount = wet.size;
  g.turnMs = g.twist === 'quick' ? 4000 : randStep(6000, 10000, 500);
  Object.assign(g, { step: 'turn', pulls: 0, passed: {}, last: null, splash: null, dir: 1, dry: null, _dry: {} });
  // Rundu počinje sledeći u krugu (svaka runda drugi).
  g.turnIndex = (g.round - 1) % g.order.length;
  return turn(ctx);
}

const at = (g, i) => g.order[((i % g.order.length) + g.order.length) % g.order.length];
function current(g) { return at(g, g.turnIndex); }
const advance = (g) => { g.turnIndex += g.dir ?? 1; };

function turn(ctx) {
  const g = ctx.state.game;
  // Preskoči one koji su otišli.
  for (let i = 0; i < g.order.length && !ctx.player(current(g))?.connected; i++) advance(g);
  g.step = 'turn';
  // Redni broj poteza u ključu: 🔄 obrtanje smera vrati pištolj istom igraču sa istim brojem okidanja.
  g.turnNo = (g.turnNo ?? 0) + 1;
  g.turnKey = `${g.round}:${g.pulls}:${g.turnIndex}:${g.turnNo}`;
  startTimer(ctx, g, g.turnMs);
  ctx.broadcast();
  const key = g.turnKey;
  // Ko ne odluči na vreme: dodaje ako može, inače okida. Ko je izašao iz igre — preskače se.
  ctx.after(g.turnMs, () => {
    if (g.turnKey !== key || g.step !== 'turn') return;
    const id = current(g);
    if (!ctx.player(id)?.connected) return skip(ctx, id);
    return act(ctx, id, g.passed[id] || g.twist === 'nopass' ? 'pull' : 'pass', true);
  });
}

function skip(ctx, id) {
  const g = ctx.state.game;
  stopTimer(g);
  g.last = { id, move: 'skip' };
  advance(g);
  if (g.order.filter((pid) => ctx.player(pid)?.connected).length < 2) return ctx.finish();
  return turn(ctx);
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (type !== 'squirt' || !g || g.step !== 'turn' || payload?.nonce !== g.nonce || payload.key !== g.turnKey) return;
  if (from !== current(g) || !['pull', 'pass'].includes(payload.move)) return;
  if (payload.move === 'pass' && (g.passed[from] || g.twist === 'nopass')) return; // dodaje se samo jednom po rundi
  act(ctx, from, payload.move, false);
}

function act(ctx, id, move, late) {
  const g = ctx.state.game;
  ctx.clearTimers();
  stopTimer(g);
  if (move === 'pass' && !g.passed[id]) {
    g.passed[id] = true;
    g.last = { id, move: 'pass', late, flip: g.twist === 'reverse' };
    ctx.sound('pass');
    if (g.twist === 'reverse') g.dir = -(g.dir ?? 1);
    advance(g);
    return turn(ctx);
  }
  // Okida: klik… klik… pa ishod. Komore idu redom, a voda je u komorama `_wet`.
  g.step = 'click';
  g.clicker = id;
  g.last = null;
  ctx.broadcast();
  ctx.sound('tick');
  ctx.after(CLICK_MS * 0.4, () => ctx.sound('tick'));
  ctx.after(CLICK_MS * 0.8, () => ctx.sound('tick'));
  ctx.after(CLICK_MS, () => fire(ctx, id, late));
  return undefined;
}

function fire(ctx, id, late) {
  const g = ctx.state.game;
  if (g.step !== 'click') return undefined;
  const p = ctx.player(id);
  if (g._wet.includes(g.pulls)) {
    const pts = SPLASH * multOf(g);
    if (p) p.score += pts;
    g.splash = id;
    g.wet = [...g._wet];
    g.dry = { ...g._dry }; // javno tek na kraju runde: ko je koliko puta okinuo „suvo“ (za spisak „posle runde“)
    g.last = { id, move: 'splash', late, pts };
    g.step = 'splash';
    ctx.sound('boom');
    ctx.broadcast();
    ctx.after(5000, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
    return undefined;
  }
  g.pulls += 1;
  g._dry[id] = (g._dry[id] ?? 0) + 1;
  const pts = g.pulls * multOf(g);
  if (p) p.score += pts;
  g.last = { id, move: 'pull', pts, late };
  ctx.sound('cash');
  advance(g);
  return turn(ctx);
}

// --- prikaz ----------------------------------------------------------------

const splashWord = () => L('PLJAS!', 'SPLASH!');
// Crtež: pištolj (burence sa komorama) nišani u igrača `id`.
const gunOf = (g) => ({ chambers: g.chambers, pulls: g.pulls, wet: g.step === 'splash' ? g.wet : null });
function scene(g, players, id, state) {
  const p = P(players, id);
  return squirtScene({ gun: gunOf(g), target: p?.avatar ?? '', name: esc(p?.name ?? ''), state, last: state === 'turn' && ['pull', 'pass'].includes(g.last?.move) ? g.last.move : '', key: state === 'turn' ? g.turnKey : state, click: L('KLIK!', 'CLICK!'), splash: splashWord() });
}
const nextPts = (g) => (g.pulls + 1) * multOf(g);
const wetPts = (g) => SPLASH * multOf(g);
// „Voda je u 1 od 5 komora“ — šansa rečima, da se razume i bez objašnjenja.
function odds(g) {
  const left = g.chambers - g.pulls;
  return L(`voda je u <b>${g.wetCount} od ${left}</b> ${left === 1 ? 'komore' : 'komora'}`, `water is in <b>${g.wetCount} of ${left}</b> ${left === 1 ? 'chamber' : 'chambers'}`);
}
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
// Šta nosi okidanje: prazno +N, voda −3.
const stakes = (g) => L(`prazno <span class="pts plus">+${nextPts(g)}</span> · voda <span class="pts minus">−${Math.abs(wetPts(g))}</span>`, `empty <span class="pts plus">+${nextPts(g)}</span> · water <span class="pts minus">−${Math.abs(wetPts(g))}</span>`);

function lastLine(g, players) {
  const l = g.last;
  if (!l) return '';
  const who = `${P(players, l.id)?.avatar ?? ''} ${esc(P(players, l.id)?.name ?? '')}`;
  if (l.move === 'pass') return L(`${who} je dodao/la dalje 👉${l.flip ? ' 🔄 smer se okreće!' : ''}${l.late ? ' (isteklo vreme)' : ''}`, `${who} passed 👉${l.flip ? ' 🔄 direction flips!' : ''}${l.late ? ' (time ran out)' : ''}`);
  if (l.move === 'skip') return L(`${who} je izašao/la — preskačemo ⏭`, `${who} left — skipped ⏭`);
  if (l.move === 'pull') return L(`${who} okinuo/la — suvo! <span class="pts plus">+${l.pts}</span>`, `${who} pulled — dry! <span class="pts plus">+${l.pts}</span>`);
  return '';
}

// Gde je bila voda: „voda je bila u komori 3 (od 6)“ — TV, i telefon u online sobi.
const wetWhere = (g) => L(`voda je bila u komori ${g.pulls + 1} (od ${g.chambers})`, `the water was in chamber ${g.pulls + 1} (of ${g.chambers})`);

// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Koga je pokvasilo, ko je koliko puta okinuo „suvo“ i ko je dodao dalje (👉, kao na TV-u).
export function roundNote(g, p) {
  if (!g.order?.includes(p.id)) return '';
  const dry = g.dry?.[p.id] ?? 0; // starija verzija domaćina ne šalje g.dry — tada samo 💦 i 👉
  const parts = [];
  if (g.splash === p.id) parts.push(`💦 ${splashWord()}`);
  if (dry) parts.push(`🔫 ${L(`${dry}× suvo`, `${dry}× dry`)}`);
  if (g.passed?.[p.id]) parts.push(`👉 ${L('dodao/la dalje', 'passed')}`);
  return parts.join(' · ') || (g.dry ? `⏳ ${L('nije stigao/la na red', 'never got a turn')}` : '');
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return heroIntro(intro(meta, L(`${g.rounds} ${g.rounds === 1 ? 'runda' : 'runde'} · dodati možeš samo jednom po rundi`, `${g.rounds} ${g.rounds === 1 ? 'round' : 'rounds'} · you can pass only once per round`)), pistolArt());
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>${twistBadge(twistOf(g), g.step === 'turn' && g.pulls === 0 && !g.last)}`;
  const row = `<ul class="player-row">${g.order.map((id) => `
    <li class="player-chip ${id === current(g) && g.step === 'turn' ? 'has-bomb' : ''} ${g.splash === id ? 'wet' : ''}">
      <span class="avatar">${P(players, id)?.avatar ?? ''}</span><span class="name">${esc(P(players, id)?.name ?? '')}</span>
      <span>${g.passed?.[id] ? '👉' : ''}${g.splash === id ? '💦' : ''}</span>
    </li>`).join('')}</ul>`;
  const dirTag = g.twist === 'reverse' ? `<p class="squirt-dir">${g.dir > 0 ? '🔃' : '🔄'} ${g.dir > 0 ? L('smer: napred', 'direction: forward') : L('smer: unazad', 'direction: backwards')}</p>` : '';

  if (g.step === 'splash') {
    const w = P(players, g.splash);
    return `
      <section class="talk-live squirt-live splash" data-key="splash-${g.round}" data-twist="${g.twist}">${label}
        ${scene(g, players, g.splash, 'splash')}
        <h1 class="squirt-verdict">💦 ${splashWord()} ${w?.avatar ?? ''} ${esc(w?.name ?? '')}</h1>
        <p class="rules"><span class="pts minus">${g.last?.pts ?? SPLASH}</span> · ${wetWhere(g)}</p>
        ${row}
      </section>`;
  }
  if (g.step === 'click') {
    const c = P(players, g.clicker);
    return `
      <section class="talk-live squirt-live click" data-twist="${g.twist}">${label}
        ${scene(g, players, g.clicker, 'click')}
        <h1 class="squirt-click">${c?.avatar ?? ''} ${L('okida… klik…', 'pulls… click…')} 😬</h1>
        <p class="rules">${cap(odds(g))}</p>
        ${row}
      </section>`;
  }
  const now = P(players, current(g));
  return `
    <section class="talk-live squirt-live ${g.order.length > 6 ? 'many' : ''}" data-twist="${g.twist}">${label}
      ${scene(g, players, current(g), 'turn')}
      <h1>${L('Na potezu', 'Up next')}: ${now?.avatar ?? ''} ${esc(now?.name ?? '?')}</h1>
      <p class="rules">${L('Okine ili doda dalje?', 'Pull or pass?')} ${L('Ako okine', 'On a pull')}: ${stakes(g)}</p>
      <p class="rules squirt-odds">${cap(odds(g))}</p>
      ${dirTag}
      ${timerHost(g)}
      <p class="muted">${lastLine(g, players)}</p>
      ${row}
    </section>`;
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const players = pc.state.players;
  if (g.step === 'intro') return heroIntro(introPhone(meta, L('Dodati možeš samo jednom po rundi. Čekaj svoj red — tada biraš na telefonu.', 'You can pass only once per round. Wait for your turn — then pick on your phone.')), pistolArt());
  if (!g.order.includes(id)) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće igre', "You're in from the next game")}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  const tw = twistOf(g);

  if (g.step === 'splash') {
    const me = g.splash === id;
    const w = P(players, g.splash);
    // Online soba (bez TV-a): i ostali vide koga je pokvasilo i u kojoj komori je bila voda.
    const who = pc.state.online ? `<p class="muted">${me ? cap(wetWhere(g)) : `💦 ${w?.avatar ?? ''} ${esc(w?.name ?? '')} · ${wetWhere(g)}`}</p>` : '';
    return `
      <section class="tap-zone done ${me ? 'out' : 'ok'}">
        ${me ? `<div class="sq-ph">${scene(g, players, id, 'splash')}</div>` : '<div class="huge">😅</div>'}
        <h2>${me ? L('Pokvasio/la si se!', 'You got soaked!') : L('Suv/a si!', 'You stayed dry!')}</h2>
        ${who}
        ${me ? `<p class="pts-big">${g.last?.pts ?? SPLASH}</p>` : ''}
      </section>`;
  }

  if (g.step === 'click') {
    const mine = g.clicker === id;
    const c = P(players, g.clicker);
    return `<section class="tap-zone squirt-phone ${mine ? 'mine' : ''} click"><div class="sq-ph">${scene(g, players, g.clicker, 'click')}</div><h2>${mine ? L('Klik… klik… 😬', 'Click… click… 😬') : L(`${c?.avatar ?? ''} ${esc(c?.name ?? '')} okida… 😬`, `${c?.avatar ?? ''} ${esc(c?.name ?? '')} pulls… 😬`)}</h2></section>`;
  }
  if (current(g) !== id) {
    const now = P(players, current(g));
    return `
      <section class="tap-zone squirt-phone">
        <div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>
        ${twistBadge(tw)}
        <div class="sq-ph">${scene(g, players, current(g), 'turn')}</div>
        <h2>${L('Na potezu', 'Up next')}: ${now?.avatar ?? ''} ${esc(now?.name ?? '?')}</h2>
        <p class="muted">${L('Bira: okine ili doda dalje', 'Choosing: pull or pass')} · ${odds(g)}</p>
        ${timerPhone(g, local)}
        ${reactBar(L('Navijaj:', 'Cheer:'))}
      </section>`;
  }
  if (local.sentKey === g.turnKey) return `<section class="tap-zone squirt-phone sent"><div class="sq-ph solo">${pistolArt(gunOf(g))}</div><h2>🤞 …</h2></section>`;
  if (local.vibeKey !== g.turnKey) { local.vibeKey = g.turnKey; navigator.vibrate?.([80, 60, 80]); }
  const canPass = !g.passed?.[id] && g.twist !== 'nopass';
  return `
    <section class="tap-zone squirt-phone mine">
      <div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>
      ${twistBadge(tw)}
      <h2>${L('Ti si na potezu! 🔫', 'Your turn! 🔫')}</h2>
      <div class="sq-ph solo">${pistolArt(gunOf(g))}</div>
      <p class="squirt-odds">${cap(odds(g))} 💦</p>
      ${timerPhone(g, local)}
      <div class="squirt-buttons">
        <button class="btn primary big" data-g="squirt" data-v="pull">💦 ${L('Okini', 'Pull')}<small>${stakes(g)}</small></button>
        <button class="btn big" data-g="squirt" data-v="pass" ${canPass ? '' : 'disabled'}>👉 ${g.twist === 'nopass' ? L('Bez dodavanja', 'No passing') : canPass ? L('Dodaj dalje', 'Pass') : L('Već si dodao/la', 'Already passed')}<small>${g.twist === 'nopass' ? L('u ovoj rundi svi okidaju', 'everyone pulls this round') : canPass ? L('bez rizika · samo jednom po rundi', 'no risk · only once per round') : L('sad moraš da okineš', 'now you have to pull')}</small></button>
      </div>
      <p class="muted small squirt-late">${L(`Ako istekne vreme: ${canPass ? 'pištolj ide dalje' : 'okida se samo'}`, `If time runs out: ${canPass ? 'the pistol moves on' : 'it fires by itself'}`)}</p>
    </section>`;
}

export function playerTap(pc, event) {
  if (event?.target?.closest?.('[data-action]')) return;
  const btn = event?.target?.closest?.('[data-g="squirt"]');
  const g = pc.state.game;
  if (!btn || btn.disabled || g.step !== 'turn' || current(g) !== pc.id || pc.local.sentKey === g.turnKey) return;
  pc.local.sentKey = g.turnKey;
  navigator.vibrate?.(btn.dataset.v === 'pull' ? 120 : 20);
  pc.send('squirt', { nonce: g.nonce, key: g.turnKey, move: btn.dataset.v });
  pc.render();
}
