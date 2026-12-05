// ⚽ Penali
// Jedan na jedan: jedan šutira, drugi brani — svako tajno bira levo, sredinu ili desno.
// Ostali pogađaju kuda će šut. Redom svako šutira i svako brani.
// Gol: strelac +2. Odbrana: golman +2. Ko od ostalih pogodi stranu šuta: +1.
// Pre otkrivanja: zalet i pištaljka (~1 s napetosti). TV pamti kuda je ko šutirao i skakao,
// pa se strelac i golman mogu „čitati“.
// Raznolikost: vreme za izbor je nasumično, a penali imaju preokrete:
// ↔️ bez sredine, 📡 golman vidi navijače, 🎯 šest polja, 🧤 široki golman, 🧠 bez istorije, ⚡ brzi penal.
import { esc, shuffle } from '../ui.js';
import { L } from '../i18n.js';
import { P, intro, introPhone, pickTwists, randPick, randStep, reactBar, startTimer, stopTimer, timerHost, timerPhone, twistBadge } from './common.js';
import { ballArt, crowdArt, gloveArt, hitFx, keeperArt } from '../art/penalty.js';
import { flash, heroIntro } from '../art/c1fx.js';

export const meta = {
  id: 'penalty',
  get name() { return L('Penali', 'Penalties'); },
  emoji: '⚽',
  get rules() {
    return L(
      'Jedan šutira, drugi brani — svako tajno bira <b>levo, sredinu ili desno</b>. Gol: strelac <b>+2</b>. Odbrana: golman <b>+2</b>. Ostali pogađaju kuda ide šut: pogodak <b>+1</b>. Penali imaju i preokrete 🌀.',
      'One shoots, one saves — both secretly pick <b>left, middle or right</b>. Goal: shooter <b>+2</b>. Save: keeper <b>+2</b>. Everyone else guesses where the shot goes: right guess <b>+1</b>. Penalties come with twists too 🌀.',
    );
  },
};

const RUNUP_MS = 1200; // zalet + pištaljka pre otkrivanja
const SIDES3 = ['left', 'mid', 'right'];
const SIX = ['tl', 'tm', 'tr', 'bl', 'bm', 'br'];
const sideLabel = (side) => ({
  left: L('Levo', 'Left'), mid: L('Sredina', 'Middle'), right: L('Desno', 'Right'),
  tl: L('Gore levo', 'Top left'), tm: L('Gore', 'Top'), tr: L('Gore desno', 'Top right'),
  bl: L('Dole levo', 'Low left'), bm: L('Dole', 'Low'), br: L('Dole desno', 'Low right'),
})[side];
const ARROW = { left: '⬅️', mid: '⬆️', right: '➡️', tl: '↖️', tm: '⬆️', tr: '↗️', bl: '↙️', bm: '⬇️', br: '↘️' };
const COLUMN = { left: 'left', mid: 'mid', right: 'right', tl: 'left', tm: 'mid', tr: 'right', bl: 'left', bm: 'mid', br: 'right' };
// Strana sa strelicom („⬅️ Levo“) i „nije birao/la“ — isto na TV-u, na telefonu i u spisku „posle runde“.
const sideText = (side) => `${ARROW[side]} ${sideLabel(side)}`;
const noPick = () => L('nije birao/la', 'no pick');

export const TWISTS = [
  { id: 'classic', weight: 3, emoji: '⚽', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'nomid', emoji: '↔️', get name() { return L('Bez sredine', 'No middle'); }, get hint() { return L('Samo levo ili desno', 'Only left or right'); } },
  { id: 'keeperknows', emoji: '📡', get name() { return L('Golman zna', 'Keeper knows'); }, get hint() { return L('Golman uživo vidi kako navijači pogađaju', 'The keeper sees the fans’ guesses live'); } },
  { id: 'six', emoji: '🎯', get name() { return L('Šest polja', 'Six spots'); }, get hint() { return L('Gore ili dole, levo-sredina-desno · odbrana +3', 'High or low, left-middle-right · a save pays +3'); } },
  { id: 'wide', emoji: '🧤', get name() { return L('Široki golman', 'Giant keeper'); }, get hint() { return L('Golman pokriva DVE strane (bira koju ostavlja) · gol +3, odbrana +1', 'The keeper covers TWO sides (picks which to leave) · goal +3, save +1'); } },
  { id: 'amnesia', emoji: '🧠', get name() { return L('Bez istorije', 'Amnesia'); }, get hint() { return L('Ne vidi se kuda je ko ranije šutirao', 'Nobody sees where people shot before'); } },
  { id: 'fast', emoji: '⚡', get name() { return L('Brzi penal', 'Quick kick'); }, get hint() { return L('Samo 4 sekunde za odluku!', 'Only 4 seconds to decide!'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g.twist) ?? TWISTS[0];
export const sidesFor = (twist) => (twist === 'six' ? SIX : twist === 'nomid' ? ['left', 'right'] : SIDES3);
// Bodovi: [gol, odbrana] po preokretu.
const PAYS = { six: [2, 3], wide: [3, 1] };
export const paysFor = (twist) => PAYS[twist] ?? [2, 2];

export function start(ctx) {
  const order = shuffle(ctx.activePlayers().map((p) => p.id));
  const n = order.length;
  const each = n === 2 ? 3 : n <= 4 ? 2 : 1; // koliko puta svako šutira
  const kicks = [];
  // Svaki krug golman je drugi igrač (sa dvoje — uvek onaj drugi).
  for (let k = 0; k < each; k++) {
    for (let i = 0; i < n; i++) {
      let j = (i + 1 + k) % n;
      if (j === i) j = (i + 1) % n;
      kicks.push([order[i], order[j]]);
    }
  }
  // „Golman zna“ ima smisla samo kad ima navijača.
  const pool = TWISTS.filter((t) => t.id !== 'keeperknows' || n >= 3);
  const twists = pickTwists('penalty', pool, kicks.length).map((t) => t.id);
  // shots/dives: istorija (kuda je ko šutirao / skakao), da se strelac i golman mogu čitati.
  ctx.state.game = { id: 'penalty', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds: kicks.length, kicks, step: 'intro', goals: {}, shots: {}, dives: {}, _twists: twists };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  let [shooter, keeper] = g.kicks[g.round - 1];
  const active = ctx.activePlayers().map((p) => p.id);
  // Ako je neko otišao — uskoči neko drugi.
  if (!active.includes(shooter)) shooter = active.find((id) => id !== keeper) ?? shooter;
  if (!active.includes(keeper) || keeper === shooter) keeper = active.find((id) => id !== shooter) ?? keeper;
  const twist = g._twists[g.round - 1] ?? 'classic';
  // _picks: izbori su tajna glavnog ekrana do otkrivanja.
  Object.assign(g, { step: 'pick', shooter, keeper, ids: active, picked: {}, _picks: {}, result: null, twist, sides: sidesFor(twist) });
  const ms = twist === 'fast' ? 4000 : randStep(8000, 11000, 500);
  startTimer(ctx, g, ms);
  ctx.sound('go');
  ctx.broadcast();
  const round = g.round;
  ctx.after(ms, () => runUp(ctx, round));
}

// 📡 Golman zna: tajno (samo golmanu) šaljemo kako su navijači dosad pogađali.
function fanCounts(g) {
  const fans = g.ids.filter((id) => id !== g.shooter && id !== g.keeper);
  return { counts: Object.fromEntries(g.sides.map((s) => [s, fans.filter((id) => g._picks[id] === s).length])), fans: fans.length };
}
function tellKeeper(ctx) {
  const g = ctx.state.game;
  if (g.twist === 'keeperknows') ctx.sendTo(g.keeper, 'fans', { nonce: g.nonce, round: g.round, ...fanCounts(g) });
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || g.step !== 'pick' || payload?.nonce !== g.nonce || payload.round !== g.round) return;
  if (type === 'need-fans') { if (from === g.keeper) tellKeeper(ctx); return; }
  // (ne „kick“ — to je poruka domaćina za izbacivanje igrača iz sobe)
  if (type !== 'pen-pick') return;
  if (!g.ids.includes(from) || g.picked[from] || !g.sides.includes(payload.side)) return;
  g._picks[from] = payload.side;
  g.picked[from] = true;
  ctx.sound('pass');
  if (from !== g.keeper && from !== g.shooter) tellKeeper(ctx);
  if (g.ids.every((id) => g.picked[id] || !ctx.player(id)?.connected)) runUp(ctx, g.round);
  else ctx.broadcast();
}

// Zalet: pištaljka, strelac se zaleće… pa otkrivanje.
function runUp(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'pick') return;
  ctx.clearTimers();
  stopTimer(g);
  g.step = 'runup';
  ctx.sound('blip', { freq: 2700 });
  ctx.after(130, () => ctx.sound('blip', { freq: 2500 }));
  ctx.after(260, () => ctx.sound('blip', { freq: 2900 }));
  ctx.broadcast();
  ctx.after(RUNUP_MS - 150, () => ctx.sound('tick')); // udarac u loptu
  ctx.after(RUNUP_MS, () => reveal(ctx, round));
}

// Ishod jednog penala (čista funkcija — koriste je i probe).
export function kickOutcome(twist, aim, dive) {
  const shot = aim;
  // 🧤 Široki golman: `dive` je strana koju ostavlja PRAZNU.
  const goal = twist === 'wide' ? shot === dive : shot !== dive;
  return { shot, goal };
}

function reveal(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'runup') return;
  const secret = g._picks;
  // Ko ne izabere: strelac šutira nasumično, golman ostaje na sredini (široki golman: ostavlja nasumično).
  const aim = secret[g.shooter] ?? randPick(g.sides);
  const dive = secret[g.keeper] ?? (g.twist === 'wide' ? randPick(g.sides) : g.twist === 'six' ? 'tm' : g.twist === 'nomid' ? randPick(g.sides) : 'mid');
  const { shot, goal } = kickOutcome(g.twist, aim, dive);
  const [goalPts, savePts] = paysFor(g.twist);
  const gained = {};
  if (goal) gained[g.shooter] = goalPts;
  else gained[g.keeper] = savePts;
  const guessers = [];
  for (const id of g.ids) {
    if (id === g.shooter || id === g.keeper || !secret[id]) continue;
    if (secret[id] === shot) { gained[id] = (gained[id] ?? 0) + 1; guessers.push(id); }
  }
  for (const [id, pts] of Object.entries(gained)) {
    const p = ctx.player(id);
    if (p) p.score += pts;
  }
  if (goal) g.goals[g.shooter] = (g.goals[g.shooter] ?? 0) + 1;
  (g.shots[g.shooter] ??= []).push(shot);
  if (g.twist !== 'wide') (g.dives[g.keeper] ??= []).push(dive);
  g.result = { aim, shot, dive, goal, gained, guessers, picks: { ...secret }, lateShot: !secret[g.shooter], lateDive: !secret[g.keeper] };
  g.step = 'reveal';
  ctx.sound(goal ? 'cash' : 'out');
  ctx.broadcast();
  ctx.after(6500, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// --- glavni ekran -----------------------------------------------------------

function goalHtml(g, r, runup = false) {
  const low = (s) => (s?.[0] === 'b' ? 'low' : '');
  // 🧤 Široki golman: dve velike rukavice na pokrivenim stranama.
  const keeper = r && g.twist === 'wide'
    ? SIDES3.filter((s) => s !== r.dive).map((s) => `<span class="pen-keeper glove dive-${s}">${gloveArt()}</span>`).join('')
    : `<span class="pen-keeper ${r ? `dive-${COLUMN[r.dive]} ${low(r.dive)}` : ''}">${keeperArt(r ? (r.goal ? 'sad' : 'happy') : '')}</span>`;
  const ball = (extra) => `class="pen-ball ${extra} ${r ? `shot-${COLUMN[r.shot]} ${low(r.shot)}` : ''}"`;
  return `
    <div class="pen-goal ${r ? (r.goal ? 'scored' : 'saved') : ''} ${runup ? 'runup' : ''} ${g.twist === 'wide' ? 'wide' : ''}" data-key="${r ? `${r.shot}-${r.dive}` : runup ? 'runup' : 'idle'}">
      ${crowdArt()}
      <div class="pen-net"></div>
      ${g.twist === 'six' ? '<div class="pen-bar"></div>' : ''}
      ${keeper}
      ${r ? `<span ${ball('ghost g2')}></span><span ${ball('ghost')}></span>` : ''}
      <span ${ball('')}><span class="pk-spin">${ballArt()}</span>${r ? hitFx(r.goal, L('PAF!', 'POW!')) : ''}</span>
    </div>`;
}

// Istorija: kuda je strelac dosad šutirao i kuda je golman skakao (strelice).
const trail = (list) => (list?.length ? list.map((s) => ARROW[s]).join(' ') : '—');
function historyHtml(g, players) {
  if (g.twist === 'amnesia') return '';
  const shooter = P(players, g.shooter);
  const keeper = P(players, g.keeper);
  if (!g.shots?.[g.shooter]?.length && !g.dives?.[g.keeper]?.length) return '';
  return `
    <div class="pen-history">
      <span>⚽ ${shooter?.avatar ?? ''} ${L('šutirao/la', 'shot')}: <b>${trail(g.shots[g.shooter])}</b></span>
      <span>🧤 ${keeper?.avatar ?? ''} ${L('skakao/la', 'dived')}: <b>${trail(g.dives[g.keeper])}</b></span>
    </div>`;
}

// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'pick' ? g.ids.filter((id) => !g.picked[id]) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  const r = g.result;
  if (!r || !g.ids?.includes(p.id) || !ARROW[r.shot] || !ARROW[r.dive]) return '';
  if (p.id === g.shooter) return `⚽ ${sideText(r.shot)}${r.lateShot ? ' 🎲' : ''} — ${r.goal ? L('gol!', 'goal!') : L('odbranjeno', 'saved')}`;
  if (p.id === g.keeper) return `🧤 ${g.twist === 'wide' ? `${L('prazno', 'open')} ` : ''}${sideText(r.dive)}${r.lateDive ? ` (${noPick()})` : ''} — ${r.goal ? L('gol', 'goal') : L('odbrana!', 'save!')}`;
  const pick = r.picks?.[p.id];
  return ARROW[pick] ? `${L('pogađao/la', 'guessed')} ${sideText(pick)} ${pick === r.shot ? '✅' : '❌'}` : `💤 ${noPick()}`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return heroIntro(intro(meta, L(`${g.rounds} penala · svako šutira i svako brani · ostali pogađaju · skoro svaki penal ima preokret 🌀`, `${g.rounds} penalties · everyone shoots, everyone saves · the rest guess · most kicks have a twist 🌀`)), `<span class="pk-hero">${ballArt()}</span>`);
  const shooter = P(players, g.shooter);
  const keeper = P(players, g.keeper);
  const label = `<div class="round-label">${L(`Penal ${g.round}/${g.rounds}`, `Penalty ${g.round}/${g.rounds}`)}</div>${twistBadge(twistOf(g), g.step === 'pick')}`;
  const duel = `
    <div class="pen-duel">
      <span>⚽ ${shooter?.avatar ?? ''} <b>${esc(shooter?.name ?? '?')}</b></span>
      <span class="muted">${L('protiv', 'vs')}</span>
      <span>🧤 ${keeper?.avatar ?? ''} <b>${esc(keeper?.name ?? '?')}</b></span>
    </div>`;
  if (g.step === 'pick') {
    const voters = g.ids.filter((id) => id !== g.shooter && id !== g.keeper);
    return `
      <section class="talk-live pen-live" data-twist="${g.twist}">${label}
        ${duel}
        ${goalHtml(g, null)}
        ${historyHtml(g, players)}
        ${timerHost(g)}
        <p class="muted">${L('Biraju na telefonu…', 'Picking on their phones…')} ${g.picked[g.shooter] ? '⚽✅' : '⚽🤔'} ${g.picked[g.keeper] ? '🧤✅' : '🧤🤔'}${voters.length ? ` · ${L('navijači', 'fans')} ${voters.filter((id) => g.picked[id]).length}/${voters.length}` : ''}</p>
      </section>`;
  }
  if (g.step === 'runup') {
    return `
      <section class="talk-live pen-live" data-twist="${g.twist}">${label}
        ${duel}
        ${goalHtml(g, null, true)}
        <h1 class="pen-runup">${L('Zalet…', 'Run-up…')} <span class="pen-runner">${shooter?.avatar ?? '🏃'}</span></h1>
      </section>`;
  }
  const r = g.result;
  const who = r.goal ? shooter : keeper;
  const diveText = g.twist === 'wide' ? `${L('ostavio/la prazno', 'left open')}: <b>${sideText(r.dive)}</b>` : `${L('golman', 'keeper')}: <b>${sideText(r.dive)}</b>`;
  return `
    <section class="talk-live pen-live" data-twist="${g.twist}">${label}
      ${duel}
      ${goalHtml(g, r)}
      <h1 class="pen-verdict ${r.goal ? 'goal' : 'save'}">${r.goal ? L('GOOOL! ⚽', 'GOAL! ⚽') : L('ODBRANA! 🧤', 'SAVED! 🧤')}</h1>
      <p class="rules">${L('Šut', 'Shot')}: <b>${sideText(r.shot)}</b>${r.lateShot ? ' (🎲)' : ''} · ${diveText}${r.lateDive ? ` (${noPick()})` : ''} · ${who?.avatar ?? ''} ${esc(who?.name ?? '')} <span class="pts plus">+${r.gained[r.goal ? g.shooter : g.keeper]}</span></p>
      ${r.guessers.length ? `<p class="muted">${L('Pogodili šut', 'Called it')}: ${r.guessers.map((id) => `${P(players, id)?.avatar ?? ''} ${esc(P(players, id)?.name ?? '')}`).join(', ')} <span class="pts plus">+1</span></p>` : ''}
      ${r.goal ? flash('pk-flash') : ''}
    </section>`;
}

// --- telefon -----------------------------------------------------------------

export function onPrivate(pc, type, payload) {
  if (type !== 'fans') return;
  pc.local.fans = { key: `${payload.nonce}:${payload.round}`, counts: payload.counts, total: payload.fans };
  if (pc.state?.game?.id === 'penalty') pc.render();
}

// Na koju stranu je „levo“: uz TV kao na tabli; u online sobi (bez TV-a) — kako gol vidi strelac.
function sidesNote(online, keeper) {
  if (!online) return keeper ? L('strane gledano kao na tabli', 'sides as seen on the board') : L('Strane gledano kao na tabli', 'Sides as seen on the board');
  return keeper ? L('strane kako ih vidi strelac', 'sides as the shooter sees them') : L('Strane kako ih ti vidiš, licem ka golu', 'Sides as you see them, facing the goal');
}

// --- online soba (bez TV-a): gol je na telefonu ---
// Ista scena kao na TV-u (goalHtml). Veličinu (iz visine iznad spiska „posle runde“) i satove animacija
// (--t: skok i šut ne kreću iznova pri svakom crtanju ekrana) daje CSS — „.pph“ u css/games-b2.css.
const phoneGoal = (g, r, runup = false, extra = '') => `<div class="pph">${goalHtml(g, r, runup)}${extra}</div>`;
// Moj (tajni) izbor, obeležen na golu dok se čeka šut: trećina gola, a kod „šest polja“ gornja ili donja polovina trećine.
const phoneAim = (side) => (ARROW[side] ? `<i class="pph-aim ${COLUMN[side]} ${side[0] === 't' ? 'top' : side[0] === 'b' ? 'low' : ''}"></i>` : '');
// Ko šutira, a ko brani (na TV-u „pen-duel“); moj lik je uokviren.
function phoneDuel(g, players, id) {
  const chip = (icon, p, me) => `<span class="${me ? 'me' : ''}">${icon} ${p?.avatar ?? ''} <b>${esc(p?.name ?? '?')}</b></span>`;
  return `<p class="pph-duel">${chip('⚽', P(players, g.shooter), id === g.shooter)}<i>${L('protiv', 'vs')}</i>${chip('🧤', P(players, g.keeper), id === g.keeper)}</p>`;
}
// Dok se bira: isti gol stoji na vrhu ekrana, ali samo u prostoru koji ostane iznad naslova, sata i dugmadi
// („.pph-box“ se skuplja; na sasvim malom telefonu se gol skloni) — dugmad i sat ne gube mesto.
const phonePickTop = (g, players, id, side) => `<div class="pph-box">${phoneDuel(g, players, id)}${phoneGoal(g, null, false, phoneAim(side))}</div>`;

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const players = pc.state.players;
  if (g.step === 'intro') return heroIntro(introPhone(meta, L('Svako šutira i svako brani. Kad nisi na redu — pogađaš kuda ide šut.', 'Everyone shoots and everyone saves. When it’s not your turn — guess where the shot goes.')), `<span class="pk-hero">${ballArt()}</span>`);
  const key = `${g.nonce}:${g.round}`;
  const shooter = P(players, g.shooter);
  const role = id === g.shooter ? 'shoot' : id === g.keeper ? 'keep' : 'guess';
  const tw = twistOf(g);
  const { online } = pc.state; // online soba: table (TV-a) nema

  if (g.step === 'pick') {
    if (!g.ids.includes(id)) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledećeg penala', 'You’re in from the next penalty')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
    // 📡 Golman zna: tajni pregled pogađanja navijača (ako fali — traži ga).
    const fans = local.fans?.key === key ? local.fans : null;
    if (role === 'keep' && g.twist === 'keeperknows' && !fans && performance.now() - (local.askedAt ?? -1e9) > 2000) {
      local.askedAt = performance.now();
      pc.send('need-fans', { nonce: g.nonce, round: g.round });
    }
    const fanLine = role === 'keep' && g.twist === 'keeperknows'
      ? `<p class="pen-fans">📡 ${L('Navijači misle', 'Fans think')}: ${fans ? g.sides.map((s) => `${ARROW[s]} <b>${fans.counts[s] ?? 0}</b>`).join(' · ') : '…'}</p>` : '';
    if (g.picked?.[id] || local.kickKey === key) {
      return `
        <section class="tap-zone intro${online ? ' pph-zone pph-pick picked' : ''}">${online ? phonePickTop(g, players, id, local.kickKey === key ? local.side : null) : ''}
          <div class="huge">${ARROW[local.side] ?? '✅'}</div>
          <h2>${role === 'shoot' ? L('Šutiraš', 'Shooting') : role === 'keep' ? (g.twist === 'wide' ? L('Ostavljaš prazno', 'Leaving open') : L('Skačeš', 'Diving')) : L('Misliš', 'Your guess')}: ${sideLabel(local.side) ?? '…'}</h2>
          <p class="muted">${L('Čekamo ostale…', 'Waiting for the others…')}</p>
          ${timerPhone(g, local)}
        </section>`;
    }
    const title = role === 'shoot' ? L('⚽ Ti šutiraš! Gde?', '⚽ You’re shooting! Where?')
      : role === 'keep' ? (g.twist === 'wide' ? L('🧤 Ti braniš — koju stranu ostavljaš PRAZNU?', '🧤 You’re in goal — which side do you leave OPEN?') : L('🧤 Ti braniš! Gde skačeš?', '🧤 You’re in goal! Which way?'))
        : L(`Gde će šutirati ${shooter?.avatar ?? ''} ${esc(shooter?.name ?? '?')}?`, `Where will ${shooter?.avatar ?? ''} ${esc(shooter?.name ?? '?')} shoot?`);
    const hist = g.twist === 'amnesia' ? ''
      : role !== 'shoot' && g.shots?.[g.shooter]?.length ? `<p class="small">${L('Dosad je šutirao/la', 'Shot so far')}: <b>${trail(g.shots[g.shooter])}</b></p>`
        : role === 'shoot' && g.dives?.[g.keeper]?.length ? `<p class="small">${L('Golman je dosad skakao', 'The keeper dived')}: <b>${trail(g.dives[g.keeper])}</b></p>` : '';
    return `
      <section class="tap-zone pen-phone role-${role}${online ? ' pph-zone pph-pick' : ''}" data-twist="${g.twist}">${online ? phonePickTop(g, players, id) : ''}
        <div class="round-label">${L(`Penal ${g.round}/${g.rounds}`, `Penalty ${g.round}/${g.rounds}`)}</div>
        ${twistBadge(tw)}
        <h2>${title}</h2>
        ${role === 'keep' ? `<p class="muted small">${L(`Šutira ${shooter?.avatar ?? ''} ${esc(shooter?.name ?? '')}`, `${shooter?.avatar ?? ''} ${esc(shooter?.name ?? '')} is shooting`)} · ${sidesNote(online, true)}</p>` : role === 'guess' ? `<p class="muted small">${L('Pogodiš gde završi šut: +1', 'Guess where the shot ends up: +1')}</p>` : `<p class="muted small">${sidesNote(online, false)}</p>`}
        ${fanLine}
        ${hist}
        ${timerPhone(g, local)}
        <div class="pen-buttons n${g.sides.length}">
          ${g.sides.map((s) => `<button class="pen-btn" data-g="kick" data-v="${s}"><span>${ARROW[s]}</span>${sideLabel(s)}</button>`).join('')}
        </div>
      </section>`;
  }

  if (g.step === 'runup') {
    // Online soba: umesto „Gledaj tablu!“ — ko šutira i ko brani.
    const keeper = P(players, g.keeper);
    const duel = `⚽ ${shooter?.avatar ?? ''} ${esc(shooter?.name ?? '?')} ${L('protiv', 'vs')} 🧤 ${keeper?.avatar ?? ''} ${esc(keeper?.name ?? '?')}`;
    if (online) {
      // Gol sa golmanom koji cupka i loptom na tački; ispod — šta sam ja izabrao/la (ako jesam).
      const mine = local.kickKey === key && ARROW[local.side] ? sideText(local.side) : '';
      const tip = !mine ? '' : role === 'shoot' ? L(`Šutiraš: ${mine}`, `You shoot: ${mine}`)
        : role === 'keep' ? (g.twist === 'wide' ? L(`Ostavljaš prazno: ${mine}`, `Leaving open: ${mine}`) : L(`Skačeš: ${mine}`, `You dive: ${mine}`))
          : L(`Tvoj tip: ${mine}`, `Your guess: ${mine}`);
      return `
        <section class="tap-zone intro pph-zone pph-runup" data-twist="${g.twist}">
          ${phoneDuel(g, players, id)}
          ${phoneGoal(g, null, true, local.kickKey === key ? phoneAim(local.side) : '')}
          <h2 class="pph-cue">${L('Zalet…', 'Run-up…')} <span class="pen-runner">${shooter?.avatar ?? '🏃'}</span></h2>
          ${tip ? `<p class="muted pph-detail">${tip}</p>` : ''}
        </section>`;
    }
    return `<section class="tap-zone intro"><div class="huge pen-runner pk-ph">${role === 'keep' ? gloveArt() : ballArt()}</div><h2>${L('Zalet… 😬', 'Run-up… 😬')}</h2><p class="muted">${online ? duel : L('Gledaj tablu!', 'Watch the board!')}</p></section>`;
  }
  const r = g.result;
  const pts = r?.gained?.[id] ?? 0;
  let line = '';
  if (role === 'shoot') line = r.goal ? L('GOOOL! Pogodio/la si! ⚽', 'GOAL! You scored! ⚽') : L('Odbranjeno! 😩', 'Saved! 😩');
  else if (role === 'keep') line = r.goal ? L('Primio/la si gol 😩', 'You let one in 😩') : L('ODBRANA! 🧤', 'SAVED! 🧤');
  else line = r.picks?.[id] ? (r.picks[id] === r.shot ? L('Pogodio/la si gde ide šut! 🎯', 'You called the shot! 🎯') : L('Promašio/la si stranu', 'Wrong side')) : L('Nisi izabrao/la', 'You didn’t pick');
  if (online) {
    // Isti gol kao u zaletu: golman skače, lopta leti, pa presuda preko trave — tek onda moj red i bodovi.
    // (Presuda već piše „GOOOL!“ / „ODBRANA!“, pa je red strelca i golmana ovde bez ponavljanja.)
    if (role === 'shoot' && r.goal) line = L('Pogodio/la si! ⚽', 'You scored! ⚽');
    if (role === 'keep' && !r.goal) line = L('Odbranio/la si! 🧤', 'You saved it! 🧤');
    const verdict = `<b class="pen-verdict ${r.goal ? 'goal' : 'save'}">${r.goal ? L('GOOOL! ⚽', 'GOAL! ⚽') : L('ODBRANA! 🧤', 'SAVED! 🧤')}</b>`;
    return `
      <section class="tap-zone result pph-zone pph-res" data-twist="${g.twist}">
        ${phoneDuel(g, players, id)}
        ${phoneGoal(g, r, false, verdict)}
        <h2 class="pph-line">${line}</h2>
        <p class="muted pph-detail">${L('Šut', 'Shot')} ${sideText(r.shot)} · ${g.twist === 'wide' ? L('prazno', 'open') : L('golman', 'keeper')} ${sideText(r.dive)}</p>
        <p class="pts-big">+${pts}</p>
      </section>`;
  }
  return `
    <section class="tap-zone result">
      <div class="huge pk-ph ${r.goal ? 'goal' : 'save'}">${r.goal ? `<span class="pk-netbox"><span class="pk-spin">${ballArt()}</span></span>` : `${gloveArt()}<span class="pk-caught">${ballArt()}</span>`}</div>
      <h2>${line}</h2>
      <p class="muted">${L('Šut', 'Shot')} ${sideText(r.shot)} · ${g.twist === 'wide' ? L('prazno', 'open') : L('golman', 'keeper')} ${sideText(r.dive)}</p>
      <p class="pts-big">+${pts}</p>
    </section>`;
}

export function playerTap(pc, event) {
  const btn = event?.target?.closest?.('[data-g="kick"]');
  const g = pc.state.game;
  if (!btn || g.step !== 'pick' || !g.ids?.includes(pc.id)) return;
  pc.local.kickKey = `${g.nonce}:${g.round}`;
  pc.local.side = btn.dataset.v;
  navigator.vibrate?.(20);
  pc.send('pen-pick', { nonce: g.nonce, round: g.round, side: btn.dataset.v });
  pc.render();
}
