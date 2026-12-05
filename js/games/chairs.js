// 🪑 Muzičke stolice
// Muzika svira, svi „plešu“. Kad muzika stane i ekran pozeleni (SEDI!), svi tapnu — stolica ima
// jedna manje nego igrača, pa najsporiji ispada. Ponekad je pauza LAŽNA (ekran ne pozeleni):
// ko tada tapne — ispada odmah. Igra se dok ne ostane jedan.
// Raznolikost: svaka runda ima drugu melodiju i tempo, nasumičnu dužinu muzike, i 0–3 lažne
// pauze različitih vrsta (🤫 tišina, 🐌 muzika uspori, 🟡 lažno „SEDI?“ dok muzika svira).
// Runde imaju preokrete: 🪑🪑 dve stolice manje, ❄️ zamrzni, 🟡 zadirkivanje, ⚡ brza muzika,
// ✌️ dupli tap, 🔇 bez muzike.
// Brzina se meri na samom telefonu (od trenutka kad je video SEDI!), da internet ne odlučuje.
// Sa TV-om: telefon sam svira znak i pozeleni prvi; TV pokaže SEDI! i utiša muziku ~0,7 s kasnije
// (inače bi se reagovalo na TV, a ne na telefon). Lažna pauza utiša muziku odmah, ali telefon ne pozeleni.
import { esc } from '../ui.js';
import { L } from '../i18n.js';
import { play } from '../sound.js';
import { P, intro, introPhone, phoneCue, pickTwists, randPick, randStep, reactBar, twistBadge } from './common.js';
import { chairArt, dancerArt, fallArt, ringArt, seatsArt, throneArt } from '../art/chairs.js';
import { heroIntro } from '../art/c1fx.js';

export const meta = {
  id: 'chairs',
  emoji: '🪑',
  blitz: true,
  get name() { return L('Muzičke stolice', 'Musical Chairs'); },
  get rules() {
    return L(
      'Muzika svira — kad stane i ekran pozeleni <b>SEDI!</b>, tapni što brže. Stolica ima jedna manje: <b>najsporiji ispada</b>. Ako tapneš dok muzika svira ili na lažnu pauzu — <b>ispadaš</b>! Za svaku preživljenu rundu <b>+1</b>, pobednik još <b>+3</b>.',
      'The music plays — when it stops and the screen turns green <b>SIT!</b>, tap as fast as you can. There is one chair too few: <b>the slowest is out</b>. Tap while the music plays or on a fake pause — <b>you are out</b>! <b>+1</b> for every round you survive, the winner gets <b>+3</b> more.',
    );
  },
};

const SIT_MS = 3500; // koliko se čeka na sedanje
const WIN_BONUS = 3;
const TV_LATE = 700; // isto kao u host.js: TV kasni sa znakom
const GRACE = 700;   // vreme reakcije sa telefona sme da bude najviše toliko bolje od onoga što meri glavni ekran
const MAX_EMPTY = 2; // posle toliko rundi zaredom u kojima niko nije seo — svi koji nisu seli ispadaju

export const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🪑', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'twoless', emoji: '🪑', get name() { return L('Dve stolice manje', 'Two chairs short'); }, get hint() { return L('Ovog puta ispadaju DVOJICA najsporijih', 'This time the TWO slowest are out'); } },
  { id: 'freeze', emoji: '❄️', get name() { return L('Zamrzni!', 'Freeze!'); }, get hint() { return L('Kad muzika stane — prvo NE DIRAJ (plavo), tek na zeleno sedi', 'When the music stops — DON’T touch (blue), sit only on green'); } },
  { id: 'tease', emoji: '🟡', get name() { return L('Zadirkivanje', 'Teaser'); }, get hint() { return L('Ekran će te lažno zvati — sedi samo na ZELENO kad muzika stane', 'The screen will fake you out — sit only on GREEN when the music stops'); } },
  { id: 'fast', emoji: '⚡', get name() { return L('Brza muzika', 'Fast music'); }, get hint() { return L('Ludi tempo i kratka muzika', 'Crazy tempo, short songs'); } },
  { id: 'double', emoji: '✌️', get name() { return L('Dupli tap', 'Double tap'); }, get hint() { return L('Da sedneš — tapni DVAPUT', 'To sit — tap TWICE'); } },
  { id: 'silent', emoji: '🔇', get name() { return L('Bez muzike', 'Silent'); }, get hint() { return L('Nema muzike — gledaj samo ekran', 'No music — just watch your screen'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g.twist) ?? TWISTS[0];

// Melodije (MIDI) — svaka runda druga; svira na glavnom ekranu (TV) ili na telefonima (online).
const TUNES = [
  [72, 76, 79, 76, 77, 81, 79, 76, 72, 76, 79, 84, 83, 79, 76, 74],
  [67, 67, 74, 74, 76, 76, 74, 72, 72, 71, 71, 69, 69, 67, 74, 67],
  [64, 66, 68, 69, 71, 69, 68, 66, 64, 71, 76, 71, 68, 66, 64, 59],
  [60, 64, 67, 72, 67, 64, 62, 65, 69, 74, 69, 65, 64, 67, 71, 76],
  [69, 72, 76, 72, 69, 72, 76, 81, 79, 76, 72, 76, 74, 71, 67, 71],
  [62, 62, 69, 69, 71, 71, 69, 67, 67, 66, 66, 64, 64, 62, 69, 62],
];
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
let beat = null;
let beatSrc = null;
let lastCfg = null;
let lingerUntil = 0; // TV: posle prave pauze muzika svira još malo (telefon mora da bude prvi)
// `src()` vraća { tune, ms } dok muzika treba da svira (ili null — tišina).
function startBeat(src) {
  beatSrc = src;
  if (beat) return;
  let i = 0;
  const step = () => {
    const cfg = beatSrc?.() ?? (performance.now() < lingerUntil ? lastCfg : null);
    if (!cfg) { beat = null; return; }
    lastCfg = cfg;
    const tune = TUNES[cfg.tune % TUNES.length];
    play('blip', { freq: midi(tune[i % tune.length]) });
    if (i % 2 === 0) play('blip', { freq: midi(tune[i % tune.length] - 24) });
    i += 1;
    beat = setTimeout(step, cfg.ms);
  };
  step();
}
function stopBeat() { clearTimeout(beat); beat = null; beatSrc = null; }
// Da li i kako muzika svira u ovom stanju (🐌 lažna pauza = isto, ali duplo sporije).
export function musicOf(state) {
  const g = state?.game;
  if (state?.phase === 'final' || state?.phase === 'lobby' || g?.id !== 'chairs' || g.twist === 'silent') return null;
  if (g.step === 'music' || (g.step === 'fake' && g.fake === 'tease')) return { tune: g.tune ?? 0, ms: g.tempo ?? 190 };
  if (g.step === 'fake' && g.fake === 'slow') return { tune: g.tune ?? 0, ms: Math.round((g.tempo ?? 190) * 2.3) };
  return null;
}

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------

export function start(ctx) {
  const ids = ctx.activePlayers().map((p) => p.id);
  const twists = pickTwists('chairs', TWISTS, ids.length + 4).map((t) => t.id);
  ctx.state.game = { id: 'chairs', nonce: Math.random().toString(36).slice(2, 7), round: 0, step: 'intro', alive: ids, ids, out: [], result: null, _twists: twists };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

let pending = {}; // id → vreme reakcije (ms) u ovoj pauzi

// „Sat plesa“ (samo za crtež): koliko je ms muzike odsvirano u ovoj rundi — da igrači posle lažne pauze
// nastave krug tamo gde su stali. Tajno polje (_dance) ne ide telefonima.
function danceRun(g, on) {
  const d = (g._dance ??= { acc: 0, at: null });
  const now = performance.now();
  if (on && d.at == null) d.at = now;
  if (!on && d.at != null) { d.acc += now - d.at; d.at = null; }
}
const danceClock = (g) => (g._dance ? g._dance.acc + (g._dance.at != null ? performance.now() - g._dance.at : 0) : 0);
const danceAt = new Map(); // scena → sat plesa kad je prvi put nacrtana (isti element mora da zadrži isti pomak)

function hostBeat(ctx, on) {
  if (ctx.online) return; // online: muzika svira na telefonima
  if (on) startBeat(() => musicOf({ phase: 'game', ...ctx.state })); else stopBeat();
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.alive = g.alive.filter((id) => ctx.player(id)?.connected);
  if (g.alive.length <= 1) return end(ctx);
  g.round += 1;
  let twist = g._twists[g.round - 1] ?? 'classic';
  if (twist === 'twoless' && g.alive.length < 4) twist = 'classic';
  g.twist = twist;
  g.chairs = g.alive.length - (twist === 'twoless' ? 2 : 1);
  g.result = null;
  g.fakes = 0;
  g.ring = [...g.alive]; // raspored u krugu za ovu rundu (crtež)
  g._dance = { acc: 0, at: null };
  g.tune = randStep(0, TUNES.length - 1);
  g.tempo = twist === 'fast' ? randStep(110, 140, 5) : randStep(150, 240, 5);
  // Lažne pauze ove runde: koliko i kakve (redom).
  g._fakes = twist === 'tease' ? Array.from({ length: randStep(2, 4) }, () => 'tease')
    : Array.from({ length: randStep(0, 3) }, () => randPick(twist === 'silent' ? ['pause', 'tease'] : ['pause', 'pause', 'slow', 'tease']));
  music(ctx);
  return undefined;
}

function music(ctx) {
  const g = ctx.state.game;
  g.step = 'music';
  g.fake = null;
  g.seq = (g.seq ?? 0) + 1;
  pending = {};
  hostBeat(ctx, true);
  danceRun(g, true);
  ctx.broadcast();
  const fake = g._fakes[g.fakes];
  const seq = g.seq;
  const len = g.twist === 'fast' ? randStep(2000, 6000, 100) : randStep(3000, 12000, 100);
  ctx.after(fake ? Math.min(len, randStep(1800, 6000, 100)) : len, () => (fake ? fakeStop(ctx, seq, fake) : realStop(ctx, seq)));
}

function fakeStop(ctx, seq, kind) {
  const g = ctx.state.game;
  if (g.seq !== seq || g.step !== 'music') return;
  g.fakes += 1;
  g.step = 'fake';
  g.fake = kind;
  if (kind === 'pause') hostBeat(ctx, false); else hostBeat(ctx, true);
  if (kind !== 'tease') danceRun(g, false); // 🟡 zadirkivanje: muzika i ples idu dalje
  ctx.broadcast();
  ctx.after(randStep(800, 2000, 100), () => { if (g.seq === seq && g.step === 'fake') music(ctx); });
}

function realStop(ctx, seq) {
  const g = ctx.state.game;
  if (g.seq !== seq || g.step !== 'music') return;
  // TV: muzika staje ~0,7 s posle (telefoni već pozelene i sami odsviraju znak). Online: odmah.
  if (ctx.online) hostBeat(ctx, false); else lingerUntil = performance.now() + TV_LATE * ctx.speed;
  danceRun(g, false);
  if (!ctx.online) g._dance.acc += TV_LATE; // na TV-u ples (kao i muzika) traje još tren — telefon mora da bude prvi
  if (g.twist === 'freeze') {
    // ❄️ Prvo „ne diraj“ (tap = ispadaš), pa tek onda SEDI!
    g.step = 'freeze';
    g.seq += 1;
    ctx.broadcast();
    const freezeSeq = g.seq;
    ctx.after(randStep(1200, 2400, 100), () => sit(ctx, freezeSeq));
    return;
  }
  sit(ctx, g.seq);
}

function sit(ctx, seq) {
  const g = ctx.state.game;
  if (g.seq !== seq || !['music', 'freeze'].includes(g.step)) return;
  g.step = 'sit';
  g.seq += 1;
  g._sitAt = performance.now();
  pending = {};
  ctx.sound('go', { tvLate: true });
  ctx.broadcast();
  const sitSeq = g.seq;
  ctx.after(SIT_MS, () => settle(ctx, sitSeq));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || payload?.nonce !== g.nonce || !g.alive.includes(from)) return;
  // Tapnuo dok muzika svira, na lažnu pauzu ili na „zamrzni“ — ispada odmah.
  if (type === 'early' && ['music', 'fake', 'freeze'].includes(g.step) && payload.seq === g.seq) {
    knockOut(ctx, from, 'early');
    return;
  }
  if (type === 'sit' && g.step === 'sit' && payload.seq === g.seq && !Object.hasOwn(pending, from)) {
    // Reakciju meri telefon (bez kašnjenja mreže), ali ne „bolje“ od GRACE u odnosu na glavni ekran.
    const hostMs = performance.now() - g._sitAt;
    const rt = Math.max(0, Math.min(10000, Number(payload.rt) || 10000));
    pending[from] = Math.min(hostMs, Math.max(rt, hostMs - GRACE));
    ctx.sound('pass');
    if (g.alive.every((id) => Object.hasOwn(pending, id) || !ctx.player(id)?.connected)) settle(ctx, g.seq);
    else ctx.broadcast();
  }
}

function knockOut(ctx, id, why) {
  const g = ctx.state.game;
  g.alive = g.alive.filter((x) => x !== id);
  g.out = [...g.out, { id, why, round: g.round }];
  ctx.sound('out');
  // Ostao samo jedan (ili niko) — kraj.
  if (g.alive.length <= 1) { hostBeat(ctx, false); ctx.clearTimers(); return end(ctx); }
  g.chairs = Math.max(1, Math.min(g.chairs, g.alive.length - 1));
  ctx.broadcast();
  return undefined;
}

function settle(ctx, seq) {
  const g = ctx.state.game;
  if (g.seq !== seq || g.step !== 'sit') return;
  ctx.clearTimers();
  const sat = g.alive.filter((id) => Object.hasOwn(pending, id)).sort((a, b) => pending[a] - pending[b]);
  const chairs = sat.slice(0, g.chairs);
  // Ako niko nije seo — niko ne ispada (svi su zaspali 😴), runda se ponavlja; ali najviše MAX_EMPTY
  // puta zaredom, pa ispadaju svi koji nisu seli (da se igra ne vrti zauvek).
  g._empty = chairs.length ? 0 : (g._empty ?? 0) + 1;
  const losers = chairs.length || g._empty >= MAX_EMPTY ? g.alive.filter((id) => !chairs.includes(id)) : [];
  for (const id of chairs) { const p = ctx.player(id); if (p) p.score += 1; }
  g.alive = g.alive.filter((id) => !losers.includes(id));
  g.out = [...g.out, ...losers.map((id) => ({ id, why: Object.hasOwn(pending, id) ? 'slow' : 'asleep', round: g.round }))];
  g.result = { chairs, losers, times: Object.fromEntries(sat.map((id) => [id, Math.round(pending[id])])) };
  g.step = 'result';
  ctx.sound(losers.length ? 'out' : 'end');
  ctx.broadcast();
  ctx.after(4000, () => (g.alive.length <= 1 ? end(ctx) : nextRound(ctx)));
}

function end(ctx) {
  const g = ctx.state.game;
  lingerUntil = 0;
  hostBeat(ctx, false);
  const winner = g.alive.length === 1 ? g.alive[0] : null;
  if (winner) { const p = ctx.player(winner); if (p) p.score += WIN_BONUS; }
  g.winner = winner;
  g.step = 'winner';
  ctx.sound('end');
  ctx.broadcast();
  ctx.after(4500, () => ctx.finish());
}

// Vreme sedanja („0,42 s“) — isto na TV-u i na telefonu.
const secs = (ms) => `${(ms / 1000).toFixed(2).replace('.', L(',', '.'))} s`;
const lastChair = (w) => `${w ? `${w.avatar} ${esc(w.name)}` : L('Niko', 'Nobody')} ${L('je poslednji na stolici!', 'has the last chair!')}`;
const nobodySat = () => L('Niko nije seo — ponovo! 😴', 'Nobody sat — again! 😴');

// Zašto je igrač ispao (kratko, za spisak „posle runde“).
const outWhy = (o) => (o.why === 'early' ? `🙊 ${L('tapnuo/la prerano', 'tapped too early')}` : o.why === 'asleep' ? `😴 ${L('nije seo/la', 'didn’t sit')}` : `🐢 ${L('bez stolice', 'no chair')}`);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Ko je seo (i za koliko), ko je ostao bez stolice, a ko je ispao ranije (i u kojoj rundi).
export function roundNote(g, p) {
  if (!g.ids?.includes(p.id)) return '';
  if (g.step === 'winner' && g.winner === p.id) return `🏆 ${L('poslednja stolica!', 'the last chair!')}`;
  const now = g.step === 'result';
  const t = now ? g.result?.times?.[p.id] : null;
  const time = t != null ? ` · ${secs(t)}` : '';
  const o = g.out?.find((x) => x.id === p.id);
  if (o) return now && o.round === g.round ? `${outWhy(o)}${o.why === 'slow' ? time : ''}` : `${outWhy(o)} · ${L('runda', 'round')} ${o.round}`;
  if (!now) return '';
  return g.result?.chairs?.includes(p.id) ? `🪑 ${L('seo/la', 'sat down')}${time}` : `😴 ${L('nije seo/la', 'didn’t sit')}`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return heroIntro(intro(meta, L('Svaka runda druga pesma i tempo · lažne pauze su zamka 😈 · pazi na preokrete 🌀', 'A new tune and tempo every round · fake pauses are a trap 😈 · watch for twists 🌀')), chairArt());
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}</div>${twistBadge(twistOf(g), g.step === 'music' && !g.fakes)}`;
  const outList = g.out.length ? `<p class="muted chairs-out">${L('Ispali', 'Out')}: ${g.out.map((o) => `${P(players, o.id)?.avatar ?? ''} ${esc(P(players, o.id)?.name ?? '')}${o.why === 'early' ? ' 🙊' : ''}`).join(' · ')}</p>` : '';

  if (g.step === 'winner') {
    const w = P(players, g.winner);
    return `
      <section class="talk-live chairs-live">
        <div class="ch-stage win">${w ? throneArt(w.avatar, true) : chairArt()}</div>
        <h1>${lastChair(w)}</h1>
        ${w ? `<p class="rules"><span class="pts plus">+${WIN_BONUS}</span> ${L('bonus za pobedu', 'winner bonus')}</p>` : ''}
        ${outList}
      </section>`;
  }

  const who = (id) => ({ id, avatar: P(players, id)?.avatar ?? '', name: esc(P(players, id)?.name ?? '') });
  if (g.step === 'result') {
    const r = g.result;
    const time = (id) => (r.times[id] != null ? secs(r.times[id]) : '');
    return `
      <section class="talk-live chairs-live ${r.losers.length ? 'lost' : ''}" data-twist="${g.twist}">${label}
        ${seatsArt({ chairs: g.chairs, sitters: r.chairs.map((id) => ({ ...who(id), time: time(id) })), losers: r.losers.map(who) })}
        ${r.losers.length
          ? `<h1 class="chairs-verdict">${r.losers.map((id) => `${P(players, id)?.avatar ?? ''} ${esc(P(players, id)?.name ?? '')}`).join(', ')} ${r.losers.length > 1 ? L('ostaju bez stolice!', 'have no chair!') : L('ostaje bez stolice!', 'has no chair!')}</h1>`
          : `<h1 class="chairs-verdict">${nobodySat()}</h1>`}
        ${outList}
      </section>`;
  }

  const sit = g.step === 'sit';
  const cue = sit ? L('SEDI! 🪑', 'SIT! 🪑')
    : g.step === 'freeze' ? L('❄️ NE DIRAJ…', '❄️ DON’T TOUCH…')
      : g.step === 'fake' ? (g.fake === 'tease' ? L('SEDI? 🟡', 'SIT? 🟡') : g.fake === 'slow' ? L('🐌 Muzika… uspori…', '🐌 The music… slows…') : '🤫 …')
        : g.twist === 'silent' ? L('🔇 Tiha muzika… 💃', '🔇 Silent music… 💃') : L('🎵 Muzika svira… 💃', '🎵 Music playing… 💃');
  // Krug plesača: pleše dok svira muzika (i na 🟡 zadirkivanje), inače stane tamo gde se zatekao.
  // Prava pauza na TV-u: ples (kao i muzika) traje još TV_LATE — telefon je prvi.
  const key = `${g.nonce}:${g.round}:${g.seq}:${g.step}:${g.fake ?? ''}`;
  if (!danceAt.has(key)) { if (danceAt.size > 40) danceAt.clear(); danceAt.set(key, Math.round(danceClock(g))); }
  const clock = danceAt.get(key);
  const running = g.step === 'music' || (g.step === 'fake' && g.fake === 'tease');
  const linger = !ctx.online && (g.step === 'freeze' || (sit && g.twist !== 'freeze')) ? TV_LATE : 0;
  const ring = g.ring ?? g.alive;
  const dancers = g.alive.map((id) => ({ ...who(id), slot: Math.max(0, ring.indexOf(id)), of: ring.length }));
  // ❄️ i SEDI! na TV-u kasne (telefon je prvi), lažne pauze ne kasne.
  return `
    <section class="talk-live chairs-live ${g.step} ${g.fake ?? ''}" data-twist="${g.twist}">${label}
      ${ringArt({ chairs: g.chairs, dancers, T: (g.tempo ?? 190) * 12, at: clock - linger, stopAt: running ? null : clock, quiet: g.twist === 'silent' })}
      <h1 class="chairs-cue ${sit || g.step === 'freeze' ? 'tv-late' : ''}" data-key="cue-${g.step}-${g.fake ?? ''}-${g.seq}">${cue}</h1>
      <p class="muted">${L(`${g.alive.length} igrača · ${g.chairs} ${g.chairs === 1 ? 'stolica' : 'stolice'}`, `${g.alive.length} players · ${g.chairs} ${g.chairs === 1 ? 'chair' : 'chairs'}`)}</p>
      ${outList}
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  // Online: muzika svira na svakom telefonu.
  if (pc.state.online && musicOf(pc.state)) startBeat(() => musicOf(pc.state)); else stopBeat();
  if (g.step === 'intro') return heroIntro(introPhone(meta, L('Ceo ekran je dugme. Čekaj zeleno!', 'The whole screen is the button. Wait for green!')), chairArt());

  const playing = g.alive.includes(id);
  const tw = twistOf(g);
  const mine = P(pc.state.players, id)?.avatar ?? '🙂';
  if (g.step === 'winner') {
    const me = g.winner === id;
    // Online soba (bez TV-a): i ostali vide ko je pobedio.
    const who = pc.state.online && !me ? `<p class="muted">🏆 ${lastChair(P(pc.state.players, g.winner))}</p>` : '';
    return `<section class="tap-zone result"><div class="huge ch-ph">${me ? throneArt(mine, true) : chairArt()}</div><h2>${me ? L('Poslednja stolica je tvoja!', 'The last chair is yours!') : L('Kraj!', 'Game over!')}</h2>${who}${me ? `<p class="pts-big">+${WIN_BONUS}</p>` : ''}</section>`;
  }
  if (!playing) {
    const o = g.out.find((x) => x.id === id);
    const why = !o ? L('Igraš od sledeće igre', "You're in from the next game")
      : o.why === 'early' ? L('Tapnuo/la si pre vremena 🙊', 'You tapped too early 🙊')
        : o.why === 'asleep' ? L('Nisi seo/la na vreme 😴', "You didn't sit in time 😴")
          : L('Ostao/la si bez stolice', 'You were left without a chair');
    return `<section class="tap-zone done out"><div class="huge">🍿</div><h2>${why}</h2><p class="muted">${L('Gledaj ko će poslednji sesti', 'Watch who gets the last chair')}</p>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  }

  if (g.step === 'result') {
    const r = g.result;
    const safe = r.chairs.includes(id);
    // Niko nije seo → niko ne ispada, runda se ponavlja.
    if (!safe && !r.losers?.length) return `<section class="tap-zone done"><div class="huge ch-ph">${chairArt()}</div><h2>${nobodySat()}</h2></section>`;
    return `
      <section class="tap-zone done ${safe ? 'ok' : 'out'}">
        <div class="huge ch-ph">${safe ? throneArt(mine) : fallArt(mine)}</div>
        <h2>${safe ? L('Sedeo/la si!', 'You got a chair!') : L('Bez stolice — ispadaš!', 'No chair — you are out!')}</h2>
        ${safe && r.times[id] != null ? `<p class="muted">${secs(r.times[id])}</p><p class="pts-big">+1</p>` : ''}
      </section>`;
  }

  const key = `${g.nonce}:${g.seq}`;
  const need = g.twist === 'double' ? 2 : 1;
  if (g.step === 'sit') {
    if (local.sitKey !== key) { local.sitKey = key; local.sitAt = performance.now(); local.sat = false; local.taps = 0; navigator.vibrate?.(60); }
    phoneCue(pc, `sit:${key}`, 'go'); // sa TV-om: znak svira sam telefon, kad pozeleni
    if (local.sat) return `<section class="tap-zone done ok"><div class="huge ch-ph">${throneArt(mine)}</div><h2>${L('Sedi! Čekamo ostale…', 'Seated! Waiting for the others…')}</h2></section>`;
    return `<section class="tap-zone chairs-phone sit" data-need="${need - (local.taps ?? 0)}"><div class="tap-word">${L('SEDI!', 'SIT!')}</div><div class="ch-ph ch-target">${chairArt()}</div><p>${need > 1 ? (local.taps ? L('JOŠ JEDNOM!', 'ONCE MORE!') : L('TAP-TAP!', 'TAP-TAP!')) : L('TAPNI!', 'TAP!')}</p></section>`;
  }
  // Muzika, lažna pauza ili „zamrzni“: ne diraj! (Lažna pauza vibrira isto kao prava — vibracija ne sme da oda.)
  if ((g.step === 'fake' || g.step === 'freeze') && local.fakeKey !== key) { local.fakeKey = key; navigator.vibrate?.(60); }
  const look = g.step === 'freeze' ? { e: '❄️', t: L('ZAMRZNI! Ne diraj…', "FREEZE! Don't touch…") }
    : g.step === 'fake' ? (g.fake === 'tease' ? { e: '🟡', t: L('SEDI? …nije zeleno!', 'SIT? …not green!') } : g.fake === 'slow' ? { e: '🐌', t: L('Muzika usporava… ne diraj!', "The music slows… don't touch!") } : { e: '🤫', t: L('Psst… ne diraj!', "Shh… don't touch!") })
      : { e: '💃', t: L('Pleši… i ne diraj ekran!', "Dance… and don't touch the screen!") };
  return `
    <section class="tap-zone chairs-phone ${g.step} ${g.fake ?? ''}">
      <div class="round-label">${L('Runda', 'Round')} ${g.round} · ${g.chairs} 🪑</div>
      ${twistBadge(tw)}
      <div class="huge ch-ph ch-me">${dancerArt(mine, g.step !== 'music' || g.twist === 'silent')}<i class="ch-mark">${g.step === 'music' ? '' : look.e}</i></div>
      <h2>${look.t}</h2>
      <p class="muted">${g.twist === 'freeze' ? L('Kad muzika stane: čekaj plavo, pa ZELENO — tapni', 'When the music stops: wait out the blue, then GREEN — tap') : L('Kad pozeleni SEDI! — tapni', 'When it turns green SIT! — tap')}</p>
    </section>`;
}

export function playerTap(pc) {
  const g = pc.state.game;
  const { local } = pc;
  if (!g || !g.alive?.includes(pc.id)) return;
  if (g.step === 'sit') {
    if (local.sat || local.sitKey !== `${g.nonce}:${g.seq}`) return;
    local.taps = (local.taps ?? 0) + 1;
    navigator.vibrate?.(30);
    if (local.taps >= (g.twist === 'double' ? 2 : 1)) {
      local.sat = true;
      pc.send('sit', { nonce: g.nonce, seq: g.seq, rt: Math.round(performance.now() - local.sitAt) });
    }
    pc.render();
  } else if (['music', 'fake', 'freeze'].includes(g.step)) {
    navigator.vibrate?.(300);
    pc.send('early', { nonce: g.nonce, seq: g.seq });
  }
}
