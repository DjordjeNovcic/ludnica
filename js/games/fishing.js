// 🎣 Pecanje
// Držiš telefon mirno kao štap. Plovak ponekad samo zaigra (lažno!), a kad riba stvarno zagrize —
// ekran pocrveni i piše VUCI!: trgni telefon naviše. Ko trgne prvi, dobija ribu.
// Ko trgne ranije (na lažni trzaj ili od nervoze) — ostaje bez mamca u toj rundi.
// Raznolikost: riba runde (20 vrsta, i retke), koliko se čeka (nekad odmah, nekad dugo), koliko
// lažnih trzaja i kakvih (jedan, dupli, dugo drmanje) i koliko dugo traje ugriz — sve nasumično;
// runde imaju preokrete: 🐠 zlatna ribica, 🎣🎣 dva ugriza, 😬 nervozna riba, 🌫️ mutna voda, 🦈 ajkula.
// Trzaj i brzinu meri sam telefon; tap po ekranu je uvek rezerva — ali SVAKI tap pre VUCI! je
// „prerano“ (i sa senzorom), inače bi tapkanje bez prestanka bilo najbolja taktika.
// Sa TV-om: VUCI! prvo pokažu (i odsviraju) telefoni, TV ~0,7 s kasnije. Lažni trzaj plovka
// vibrira isto kao pravi ugriz, da vibracija ne oda ribu.
import { esc } from '../ui.js';
import { L } from '../i18n.js';
import { P, intro, introPhone, phoneCue, pickFresh, pickTwists, randPick, randStep, reactBar, since, twistBadge } from './common.js';
import { handlePerm, listenMotion, motion, permButton, sensorNote } from './motion.js';
import { floatArt, hookArt, pondArt } from '../art/fishing.js';
import { bits, heroIntro } from '../art/c1fx.js';

export const meta = {
  id: 'fishing',
  emoji: '🎣',
  get name() { return L('Pecanje', 'Fishing'); },
  get rules() {
    return L(
      'Drži telefon <b>mirno kao štap</b>. Kad riba zagrize i piše <b>VUCI!</b> — <b>trgni telefon</b> naviše. Prvi dobija ribu <b>+2</b>, drugi <b>+1</b>. Ko trgne ranije (plovak ume da zavara!) — <b>−1</b>.',
      'Hold your phone <b>still like a rod</b>. When a fish bites and it says <b>PULL!</b> — <b>jerk your phone</b> up. First gets the fish <b>+2</b>, second <b>+1</b>. Jerk too early (the float can fool you!) — <b>−1</b>.',
    );
  },
};

const ROUNDS = 5;
const SHARK_PULLS = 3;
const GRACE = 700; // vreme reakcije sa telefona sme da bude najviše toliko bolje od onoga što meri glavni ekran
// Ribe: `w` = koliko duže/kraće traje ugriz (1 = obično).
const FISH = [
  { e: '🐟', sr: 'Šaran', en: 'Carp', w: 1 }, { e: '🐡', sr: 'Riba naduvača', en: 'Pufferfish', w: 1.1 },
  { e: '🥾', sr: 'Stara čizma', en: 'Old boot', w: 1.2 }, { e: '🐙', sr: 'Hobotnica', en: 'Octopus', w: 1 },
  { e: '🦐', sr: 'Račić', en: 'Shrimp', w: 0.9 }, { e: '🐳', sr: 'Kit (!)', en: 'A whale (!)', w: 1.2 },
  { e: '🦀', sr: 'Rak', en: 'Crab', w: 1 }, { e: '🦑', sr: 'Lignja', en: 'Squid', w: 0.95 },
  { e: '🐢', sr: 'Kornjača', en: 'Turtle', w: 1.2 }, { e: '🦞', sr: 'Jastog', en: 'Lobster', w: 1 },
  { e: '🐬', sr: 'Delfin', en: 'Dolphin', w: 0.9 }, { e: '🦭', sr: 'Foka', en: 'Seal', w: 1.1 },
  { e: '🪼', sr: 'Meduza', en: 'Jellyfish', w: 1.1 }, { e: '🐊', sr: 'Krokodil', en: 'Crocodile', w: 0.9 },
  { e: '🧦', sr: 'Izgubljena čarapa', en: 'A lost sock', w: 1.2 }, { e: '🦆', sr: 'Gumena patka', en: 'Rubber duck', w: 1.1 },
  { e: '🍕', sr: 'Parče pice (?!)', en: 'A slice of pizza (?!)', w: 1 }, { e: '📱', sr: 'Nečiji telefon', en: 'Someone’s phone', w: 1 },
  { e: '👑', sr: 'Kruna (retko!)', en: 'A crown (rare!)', w: 0.9 }, { e: '💎', sr: 'Dijamant (retko!)', en: 'A diamond (rare!)', w: 0.9 },
];
const GOLDEN = { e: '🐠', sr: 'Zlatna ribica', en: 'Goldfish', w: 1 };
const SHARK = { e: '🦈', sr: 'Ajkula', en: 'Shark', w: 1 };

export const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🎣', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'golden', emoji: '🐠', get name() { return L('Zlatna ribica', 'Goldfish'); }, get hint() { return L('Ugriz traje tren — prvi dobija +3', 'The bite lasts a blink — first gets +3'); } },
  { id: 'double', emoji: '🎣', get name() { return L('Dva ugriza', 'Double bite'); }, get hint() { return L('Zagrize DVAPUT — svaki put prvi +1', 'Two bites — each time the first gets +1'); } },
  { id: 'nervous', emoji: '😬', get name() { return L('Nervozna riba', 'Nervous fish'); }, get hint() { return L('Plovak se trza mnogo puta pre pravog ugriza', 'The float twitches many times before the real bite'); } },
  { id: 'murky', emoji: '🌫️', get name() { return L('Mutna voda', 'Murky water'); }, get hint() { return L('Nema velikog crvenog VUCI — gledaj kad plovak potone', 'No big red PULL — watch for the float to sink'); } },
  { id: 'shark', emoji: '🦈', get name() { return L('Ajkula', 'Shark'); }, get hint() { return L(`Ajkulu vučeš ${SHARK_PULLS} PUTA zaredom`, `Pull the shark ${SHARK_PULLS} TIMES in a row`); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g.twist) ?? TWISTS[0];

export function start(ctx) {
  const twists = pickTwists('fishing', TWISTS, ROUNDS).map((t) => t.id);
  const fishes = pickFresh('fishing:fish', FISH, ROUNDS, (f) => f.e);
  ctx.state.game = { id: 'fishing', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds: ROUNDS, step: 'intro', fishes, _twists: twists };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

// Koliko se čeka na ugriz: nekad brzo, uglavnom srednje, nekad dugo.
const waitMs = (twist) => (twist === 'nervous' ? randStep(6500, 12000, 100)
  : randPick([() => randStep(3200, 4500, 100), () => randStep(4500, 8000, 100), () => randStep(4500, 8000, 100), () => randStep(8000, 12500, 100)])());

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g.ids = ctx.activePlayers().map((p) => p.id);
  const twist = g._twists[g.round - 1] ?? 'classic';
  const fish = twist === 'golden' ? GOLDEN : twist === 'shark' ? SHARK : g.fishes[g.round - 1];
  Object.assign(g, { twist, step: 'wait', lost: {}, lostAt: {}, nib: 0, nibKind: 0, result: null, fish, bite: 0, bites: twist === 'double' ? 2 : 1, need: twist === 'shark' ? SHARK_PULLS : 1, seq: (g.seq ?? 0) + 1, _caught: [], _gained: {}, _order: [] });
  ctx.broadcast();
  waitBite(ctx, waitMs(twist));
}

// Čekanje na (sledeći) ugriz, sa lažnim trzajima plovka.
function waitBite(ctx, biteAt) {
  const g = ctx.state.game;
  const round = g.round;
  const fakes = g.twist === 'nervous' ? randStep(4, 7) : randStep(0, g.bite ? 2 : 4);
  for (let i = 0; i < fakes; i++) {
    const at = randStep(900, Math.max(1000, biteAt - 800), 50);
    ctx.after(at, () => {
      if (g.round !== round || g.step !== 'wait') return;
      g.nib += 1;
      g.nibKind = randStep(0, 2); // 0/1 = kratko cimanje, 2 = dugo drmanje
      ctx.sound('blip', { freq: randStep(420, 560, 10) });
      if (g.nibKind === 1) ctx.after(140, () => ctx.sound('blip', { freq: 480 }));
      ctx.broadcast();
    });
  }
  ctx.after(biteAt, () => bite(ctx, round));
}

function biteWindow(g) {
  if (g.twist === 'golden') return randStep(1000, 1300, 50);
  if (g.twist === 'shark') return randStep(3600, 4600, 100);
  return Math.round(randStep(2200, 3200, 100) * (g.fish?.w ?? 1));
}

function bite(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'wait') return;
  g.step = 'bite';
  g.bite += 1;
  g._caught = [];
  g._biteAt = performance.now();
  ctx.sound('go', { tvLate: true }); // sa TV-om: telefon sam svira znak, TV kasni
  ctx.broadcast();
  const n = g.bite;
  ctx.after(biteWindow(g), () => settle(ctx, round, n));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids?.includes(from)) return;
  if (type === 'early' && g.step === 'wait' && !g.lost[from]) {
    g.lost[from] = true;
    g.lostAt = { ...g.lostAt, [from]: g.bite }; // za crtež: prazna udica izleti samo jednom
    ctx.sound('out');
    ctx.broadcast();
  } else if (type === 'catch' && g.step === 'bite' && payload.bite === g.bite && !g.lost[from] && !g._caught.some((c) => c.id === from)) {
    // Reakciju meri telefon (bez kašnjenja mreže), ali ne „bolje“ od GRACE u odnosu na glavni ekran.
    const hostMs = performance.now() - g._biteAt;
    const rt = Math.max(0, Math.min(8000, Number(payload.rt) || 8000));
    g._caught.push({ id: from, rt: Math.min(hostMs, Math.max(rt, hostMs - GRACE)) });
    if (g.ids.every((id) => g.lost[id] || g._caught.some((c) => c.id === id) || !ctx.player(id)?.connected)) settle(ctx, g.round, g.bite);
  }
}

// Poeni za jedan ugriz (po redu ulova).
const biteGain = (twist, i) => (twist === 'golden' ? (i === 0 ? 3 : 0) : twist === 'double' ? (i === 0 ? 1 : 0) : i === 0 ? 2 : i === 1 ? 1 : 0);

function settle(ctx, round, n) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'bite' || g.bite !== n) return;
  ctx.clearTimers();
  const caught = g._caught.sort((a, b) => a.rt - b.rt);
  caught.forEach((c, i) => { g._gained[c.id] = (g._gained[c.id] ?? 0) + biteGain(g.twist, i); });
  g._order.push(...caught.map((c) => ({ id: c.id, rt: Math.round(c.rt), bite: n })));
  if (g.bite < g.bites) {
    // 🎣🎣 Dva ugriza: posle prvog ulova — opet čekanje.
    g.step = 'wait';
    ctx.sound(caught.length ? 'cash' : 'end');
    ctx.broadcast();
    waitBite(ctx, randStep(2200, 5000, 100));
    return;
  }
  const gained = { ...g._gained };
  for (const id of Object.keys(g.lost)) gained[id] = -1;
  for (const [id, pts] of Object.entries(gained)) { const p = ctx.player(id); if (p) p.score += pts; }
  g.result = { order: g._order, gained, first: g._order.find((c) => g.bites === 1 || c.bite === g.bites)?.id ?? g._order[0]?.id ?? null };
  g.step = 'result';
  ctx.sound(g._order.length ? 'cash' : 'end');
  ctx.broadcast();
  ctx.after(4500, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

const fishName = (f) => L(f.sr, f.en);
const sec = (ms) => (ms / 1000).toFixed(2).replace('.', L(',', '.'));
// Kod dva ugriza: redni broj ugriza ispred vremena („2. “) — na TV-u i u spisku „posle runde“ na telefonu.
const biteNo = (g, c) => (g.bites > 1 ? `${c.bite}. ` : '');

// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  if (!g.result || !g.ids?.includes(p.id)) return '';
  if (g.lost?.[p.id]) return L('🪝 trgao/la prerano', '🪝 pulled too early');
  const mine = (g.result.order ?? []).filter((c) => c.id === p.id);
  if (!mine.length) return L('💤 nije trgao/la', '💤 didn’t pull');
  const times = mine.map((c) => `${biteNo(g, c)}${sec(c.rt)}\u00A0s`).join(' · ');
  // Ko je upecao ribu: i šta je upecao.
  return g.result.first === p.id && g.fish ? `${esc(g.fish.e)} ${esc(fishName(g.fish))} · ${times}` : times;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return heroIntro(intro(meta, L(`${g.rounds} riba · telefon mirno ispred sebe · plovak ume da prevari 😈 · svaka runda drugačija 🌀`, `${g.rounds} fish · phone still in front of you · the float can trick you 😈 · every round is different 🌀`)), `<span class="fp-hero">${floatArt()}</span>`);
  const label = `<div class="round-label">${L('Riba', 'Fish')} ${g.round}/${g.rounds}${g.bites > 1 ? ` · ${L('ugriz', 'bite')} ${Math.max(1, g.bite)}/${g.bites}` : ''}</div>${twistBadge(twistOf(g), g.step === 'wait' && !g.bite)}`;
  const row = `<ul class="player-row">${g.ids.map((id) => `<li class="player-chip ${g.lost?.[id] ? 'away' : ''}"><span class="avatar">${P(players, id)?.avatar ?? ''}</span><span class="name">${esc(P(players, id)?.name ?? '')}</span><span>${g.lost?.[id] ? '🪝❌' : '🎣'}</span></li>`).join('')}</ul>`;
  if (g.step === 'result') {
    const w = g.result.first && P(players, g.result.first);
    return `
      <section class="talk-live fish-live result ${w ? 'caught' : ''}" data-twist="${g.twist}">${label}
        ${pondArt({ state: w ? 'catch' : 'gone', murky: g.twist === 'murky', fish: g.fish.e, lost: lostHooks(g, players) })}
        <h1>${w ? `${w.avatar} ${esc(w.name)} ${L('je upecao/la:', 'caught:')} ${fishName(g.fish)}!` : L('Riba je pobegla! 🌊', 'The fish got away! 🌊')}</h1>
        <p class="rules">${g.result.order.map((c) => `${biteNo(g, c)}${esc(P(players, c.id)?.name ?? '')} ${sec(c.rt)} s`).join(' · ')}</p>
        <p class="rules">${Object.entries(g.result.gained).filter(([, v]) => v > 0).map(([id, v]) => `${P(players, id)?.avatar ?? ''} ${esc(P(players, id)?.name ?? '')} <span class="pts plus">+${v}</span>`).join(' · ')}</p>
        ${Object.keys(g.lost).length ? `<p class="muted">${L('Bez mamca', 'Lost their bait')}: ${Object.keys(g.lost).map((id) => `${P(players, id)?.avatar ?? ''} ${esc(P(players, id)?.name ?? '')}`).join(', ')} <span class="pts minus">−1</span></p>` : ''}
      </section>`;
  }
  const biting = g.step === 'bite';
  const murky = g.twist === 'murky';
  const between = g.step === 'wait' && g.bite > 0;
  // Plovak potone tek kad i TV sme da pokaže znak (--late u CSS-u), a „VUCI!“ ima .tv-late.
  return `
    <section class="talk-live fish-live ${g.step} ${murky ? 'murky' : ''}" data-twist="${g.twist}">${label}
      ${pondArt({ state: biting ? 'bite' : 'wait', murky, nib: { seq: g.nib, kind: g.nibKind }, lost: lostHooks(g, players) })}
      <h1 class="fish-cue ${biting && !murky ? 'tv-late' : ''}" data-key="fish-cue-${g.step}-${g.bite}">${biting && !murky ? L('VUCI! 🎣', 'PULL! 🎣') : between ? L('Još jedna… mirno…', 'One more… hold still…') : L('Ššš… mirno…', 'Shh… hold still…')}</h1>
      ${row}
    </section>`;
}

// Prazne udice onih koji su trgli prerano (vise iznad vode, svaka na svom mestu).
function lostHooks(g, players) {
  return g.ids.map((id, i) => ({ id, i })).filter(({ id }) => g.lost?.[id]).map(({ id, i }) => ({
    key: id, avatar: P(players, id)?.avatar ?? '', x: Math.round(((i + 0.5) / g.ids.length) * 76 + 12),
    fresh: g.step === 'wait' && g.lostAt?.[id] === g.bite,
  }));
}

// --- telefon ----------------------------------------------------------------
let cur = null;
let loop = null;

// Prerano: tek ozbiljan trzaj (da te ne kazni drhtanje ruke). Ulov: dovoljno je i glatko
// podizanje „štapa“ — malo ubrzanje ILI promena nagiba telefona za ~20°.
const EARLY_PEAK = 10;
const CATCH_PEAK = 4;
const CATCH_TILT = 3.4; // m/s² promene gravitacije po osama ≈ 20°

const biteKey = (g) => `${g.nonce}:${g.round}:${g.bite}`;

function early(pc) {
  const g = pc.state.game; const { local } = pc;
  local.actedKey = `${g.nonce}:${g.round}`; local.lost = true;
  navigator.vibrate?.(250);
  pc.send('early', { nonce: g.nonce, round: g.round });
  pc.render();
}
// Jedan potez štapom (🦈 ajkula traži više njih); posle poslednjeg — javi ulov.
function pull(pc) {
  const g = pc.state.game; const { local } = pc;
  const now = performance.now();
  if (now - (local.lastPull ?? 0) < 120) return;
  local.lastPull = now;
  local.pulls = (local.pulls ?? 0) + 1;
  navigator.vibrate?.(40);
  if (local.pulls < (g.need ?? 1)) { local.base = motion.gravOk ? [motion.gx, motion.gy, motion.gz] : null; pc.render(); return; }
  local.pulledKey = biteKey(g);
  pc.send('catch', { nonce: g.nonce, round: g.round, bite: g.bite, rt: Math.round(now - local.biteAt) });
  pc.render();
}

function startLoop() {
  if (loop) return;
  loop = setInterval(() => {
    const pc = cur; const g = pc?.state?.game;
    if (!g || g.id !== 'fishing' || !['wait', 'bite'].includes(g.step) || !g.ids?.includes(pc.id)) { clearInterval(loop); loop = null; return; }
    if (!motion.ok) return;
    const { local } = pc;
    const peak = motion.peak; motion.peak = 0;
    if (local.actedKey === `${g.nonce}:${g.round}`) return;
    const now = performance.now();
    if (g.step === 'wait') {
      // Prvih 0,8 s runde (i posle ugriza) se ne računa (dok se telefon smiri u ruci).
      if (now - (local.roundAt ?? 0) > 800 && now - (local.calmAt ?? 0) > 800 && peak > EARLY_PEAK) early(pc);
      return;
    }
    if (!local.biteAt || local.pulledKey === biteKey(g)) return;
    local.base ??= [motion.gx, motion.gy, motion.gz];
    const tilt = motion.gravOk ? Math.hypot(motion.gx - local.base[0], motion.gy - local.base[1], motion.gz - local.base[2]) : 0;
    if (peak > CATCH_PEAK || tilt > CATCH_TILT) pull(pc);
  }, 30);
}

export function renderPlayer(pc) {
  listenMotion();
  cur = pc;
  const g = pc.state.game;
  const { local, id } = pc;
  if (g.step === 'intro') {
    return heroIntro(introPhone(meta, L('Drži telefon kao štap za pecanje i gledaj plovak.', 'Hold your phone like a fishing rod and watch the float.')), `<span class="fp-hero">${floatArt()}</span>`)
      .replace('</section>', `${permButton()}${sensorNote()}</section>`);
  }
  if (!g.ids.includes(id)) return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', "You're in from the next round")}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) { local.key = key; local.lost = false; local.pulledKey = null; local.biteAt = 0; local.biteSeen = null; local.base = null; local.roundAt = performance.now(); motion.peak = 0; }
  const tw = twistOf(g);
  if (g.step === 'result') {
    const pts = g.result.gained[id] ?? 0;
    const caught = g.result.order.some((c) => c.id === id);
    return `
      <section class="tap-zone done ${pts > 0 ? 'ok' : 'out'}">
        <div class="huge fish-prize ${g.result.first === id ? 'got' : ''}">${g.result.first === id ? `<span class="fp-dangle"><i></i><b>${g.fish.e}</b></span>${bits(8, 'arc fp-drops', [-160, -20], [50, 110])}` : g.lost[id] ? `<span class="fp-empty">${hookArt()}</span>` : '🌊'}</div>
        <h2>${g.result.first === id ? L(`Upecao/la si: ${fishName(g.fish)}!`, `You caught: ${fishName(g.fish)}!`) : g.lost[id] ? L('Trgao/la si prerano', 'You pulled too early') : caught ? L('Neko je bio brži', 'Someone was faster') : L('Riba je pobegla', 'The fish got away')}</h2>
        <p class="pts-big">${pts > 0 ? '+' : ''}${pts}</p>
      </section>`;
  }
  if (g.lost?.[id] || local.lost) return `<section class="tap-zone done out"><div class="huge fish-prize"><span class="fp-empty">${hookArt()}</span></div><h2>${L('Prerano! Ostao/la si bez mamca', 'Too early! You lost your bait')}</h2><p class="pts-big">−1</p>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  const murky = g.twist === 'murky';
  if (g.step === 'bite') {
    if (local.biteSeen !== biteKey(g)) {
      local.biteSeen = biteKey(g);
      local.biteAt = performance.now();
      local.pulls = 0;
      local.base = motion.gravOk ? [motion.gx, motion.gy, motion.gz] : null;
      motion.peak = 0;
      navigator.vibrate?.([200, 60, 200]);
    }
    phoneCue(pc, `bite:${biteKey(g)}`, 'go');
    startLoop();
    if (local.pulledKey === biteKey(g)) return `<section class="tap-zone done ok fish-reel">${pondArt({ state: 'reel', murky, phone: true })}<h2>${L('Vučeš…', 'Reeling in…')}</h2></section>`;
    if (murky) {
      return `<section class="tap-zone fish-phone bite murky" data-bite="${g.round}.${g.bite}"><div class="round-label">${L('Riba', 'Fish')} ${g.round}/${g.rounds}</div>
        ${pondArt({ state: 'bite', murky: true, phone: true })}<h2>💦 …?</h2></section>`;
    }
    const left = (g.need ?? 1) - (local.pulls ?? 0);
    return `<section class="tap-zone fish-phone bite" data-bite="${g.round}.${g.bite}"><div class="tap-word">${L('VUCI!', 'PULL!')}${bits(8, 'fp-pow', [0, 360], [70, 150])}</div>${g.need > 1 ? `<p class="fish-pulls">🦈 ${L(`još ${left}×`, `${left} more`)}</p>` : ''}<p>${motion.ok ? L('Podigni telefon — ili tapni!', 'Lift your phone — or tap!') : L('TAPNI!', 'TAP!')}</p></section>`;
  }
  startLoop();
  if (g.bite > 0 && local.calmKey !== biteKey(g)) { local.calmKey = biteKey(g); local.calmAt = performance.now(); }
  // Lažni trzaj plovka vibrira isto kao pravi ugriz.
  if (g.nib && local.nibSeen !== `${key}:${g.nib}`) { local.nibSeen = `${key}:${g.nib}`; navigator.vibrate?.([200, 60, 200]); }
  return `
    <section class="tap-zone fish-phone wait ${murky ? 'murky' : ''}">
      <div class="round-label">${L('Riba', 'Fish')} ${g.round}/${g.rounds}</div>
      ${twistBadge(tw)}
      ${pondArt({ state: 'wait', murky, phone: true, nib: { seq: g.nib, kind: g.nibKind, ago: Number.parseInt(since(local, 'nib', `${key}:${g.nib}`), 10) } })}
      <h2>${g.bite ? L('Još jedna riba… mirno…', 'One more fish… hold still…') : L('Ššš… mirno…', 'Shh… hold still…')}</h2>
      <p class="muted">${motion.ok ? L('Ne mrdaj dok ne piše VUCI!', "Don't move until it says PULL!") : L('Ne diraj ekran dok ne piše VUCI!', "Don't touch the screen until it says PULL!")}</p>
      ${permButton()}
    </section>`;
}

export function playerTap(pc, event) {
  const g = pc.state.game;
  if (event?.target?.closest?.('[data-motion], [data-action]')) return;
  cur = pc;
  const { local } = pc;
  if (!g?.ids?.includes(pc.id) || local.actedKey === `${g.nonce}:${g.round}` || g.lost?.[pc.id]) return;
  // Na VUCI! tap važi uvek (i kad senzor radi) — rezerva ako telefon ne oseti pokret.
  if (g.step === 'bite' && local.biteAt && local.biteSeen === biteKey(g)) { if (local.pulledKey !== biteKey(g)) pull(pc); }
  // Pre VUCI! svaki tap je prerano — za sve (prvih 0,6 s runde se ne računa: tap sa prošlog ekrana).
  else if (g.step === 'wait' && performance.now() - (local.roundAt ?? 0) > 600 && performance.now() - (local.calmAt ?? 0) > 600) early(pc);
}

export function playerRelease(pc, event) { handlePerm(pc, event); }
