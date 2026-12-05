// 🗿 Statua
// Svi drže telefon, a na telefonu je čaša puna vode. Svaki pokret prosipa vodu.
// TV za to vreme izdaje zadatke („stani na jednu nogu“, „zatvori oči“…), a oni koji su
// ispali smeju da zasmejavaju ostale. Ko prospe svu vodu — ispada. Poslednji je Statua.
//
// Senzor: devicemotion (promena ubrzanja + rotacija). Telefon bez senzora ovu igru samo gleda.
// Telefon spušten na sto je „previše miran“ (ruka uvek malo drhti) — tada piše „Podigni telefon!“
// i voda počne da curi. Telefon koji prestane da se javlja (zaključan, u pozadini) — prosuo je.
// Svaka runda je drugačija: dužina runde i razmak između zadataka su nasumični (40+ zadataka),
// a preokreti menjaju pravila: zemljotres (zadaci brzo), ples (dok svira — mrdaj; kad stane — ni mrd),
// na jednoj nozi, ogledalo, puna čaša (osetljivije), konobar (telefon na dlanu kao poslužavnik).
import { esc, shuffle } from '../ui.js';
import { L, byLang } from '../i18n.js';
import { pickTwists, randStep, reactBar, resultsAttrs, revealSound, twistBadge } from './common.js';
import { bits } from '../art/a-fx.js';
import { crackArt, glassArt, leavesArt, moaiArt, pigeonArt, spilledArt, splashArt } from '../art/statue.js';

export const meta = {
  id: 'statue',
  get name() { return L('Statua', 'Statue'); },
  emoji: '🗿',
  get rules() { return rulesText(); },
};
// Pravila. U online sobi (bez TV-a) zadaci stižu na telefon, pa se TV ne pominje.
function rulesText(online = false) {
  return L(`Na telefonu je čaša vode — <b>ne prospi je</b>. Svaki pokret telefona prosipa. ${online ? 'Na telefon stižu zadaci' : 'TV izdaje zadatke'}, a ko ispadne, sme da zasmejava ostale. Poslednji koji stoji pobeđuje.`,
    `Your phone holds a glass of water — <b>don’t spill it</b>. Every movement spills some. ${online ? 'Tasks pop up on your phone' : 'The TV gives out tasks'}, and anyone who’s out may try to make the others laugh. Last one standing wins.`);
}

// 🌀 Preokreti (prvi je klasika).
const POOL = [
  { id: 'classic', weight: 2, emoji: '🗿', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'quake', emoji: '🌋', get name() { return L('Zemljotres', 'Earthquake'); }, get hint() { return L('Zadaci stižu jedan za drugim — brzo!', 'Tasks come one after another — fast!'); } },
  { id: 'dance', emoji: '💃', get name() { return L('Ples', 'Freeze dance'); }, get hint() { return L('Dok svira muzika — PLEŠI! Kad stane — ni mrd!', 'While the music plays — DANCE! When it stops — freeze!'); } },
  { id: 'leg', emoji: '🦩', get name() { return L('Na jednoj nozi', 'One leg'); }, get hint() { return L('Cela runda na jednoj nozi!', 'The whole round on one leg!'); } },
  { id: 'mirror', emoji: '🪞', get name() { return L('Ogledalo', 'Mirror'); }, get hint() { return L('Stani naspram nekoga i radi sve što i on — kao ogledalo', 'Face someone and copy everything they do — like a mirror'); } },
  { id: 'tight', emoji: '🥛', get name() { return L('Puna čaša', 'Full glass'); }, get hint() { return L('Čaša je puna do vrha — prosipa se mnogo lakše (runda je kraća)', 'The glass is full to the brim — it spills much more easily (shorter round)'); } },
  { id: 'tray', emoji: '🍽️', get name() { return L('Konobar', 'Waiter'); }, get hint() { return L('Telefon na otvorenom dlanu, ekranom gore — kao poslužavnik', 'Phone flat on your open palm, screen up — like a tray'); } },
];
const twistOf = (g) => POOL.find((t) => t.id === g.twist) ?? POOL[0];

const ROUNDS = 3;
const MAX_ROUND = 45000; // ms — najduža runda (stvarna dužina je nasumična, vidi roundPlan)
// Poeni po rundi: ko izdrži do kraja +3; ispali: +1 za svakog koga je nadživeo, najviše +2.
const SURVIVOR_PTS = 3;
const OUTLAST_MAX = 2;
const SILENT_MS = 3500; // telefon koji se toliko ne javi (zaključan, u pozadini) — prosuo je
const SKIP_MS = 5000;
const COMMANDS = () => byLang({
  sr: [
    'Napravi pačje usne 🦆',
    'Pogledaj u plafon… polako 👆',
    'Namigni levim okom 😉',
    'Izgovori svoje ime unazad 🔁',
    'Napravi facu kao da si video/la duha 👻',
    'Odglumi da se smrzavaš 🥶',
    'Stani kao kip slobode 🗽',
    'Zevni najveće zevanje 🥱',
    'Pomeri obrve gore-dole 🤨',
    'Kaži „Ludnica!“ šapatom 🤫',
    'Pravi se da žvaćeš žvaku 🫧',
    'Okreni glavu levo… pa desno 👀',
    'Zatvori jedno oko i broj do pet 🖐️',
    'Isplazi jezik i drži 👅',
    'Pucni prstima slobodne ruke 🫰',
    'Pravi se da si robot 🤖',
    'Izgovori „miš“ kao mačka 🐱',
    'Stisni zube i nasmeši se 😬',
    'Zamisli da ti je nos zasvrbeo 🤧',
    'Polako kleči na jedno koleno 🧎',
    'Imitiraj kokošku — bez mahanja! 🐔',
    'Udahni i zadrži dah 5 sekundi 🫁',
    'Duni u šiške 💨',
    'Mrdni ušima (ako umeš) 👂',
    'Otpevaj „aaaaa“ najdublje što možeš 🎵',
    'Pogledaj najbližeg igrača i namigni 😜',
    'Napravi najozbiljniju facu ikad 😐',
    'Podigni jednu nogu 🦩',
    'Zatvori oči 🙈',
    'Polako čučni… pa ustani 🐢',
    'Gledaj nekog u oči i ne smej se 👀',
    'Reci „šuškava šušketara“ tri puta 🗣️',
    'Napravi facu kao da si zagrizao/la limun 🍋',
    'Stani na prste 🩰',
    'Otpevaj refren bilo koje pesme 🎤',
    'Polako se okreni oko sebe 🔄',
    'Mahni slobodnom rukom — telefon NE mrda 👋',
    'Duboko udahni… i izdahni 🌬️',
    'Nasmej se najširim osmehom 😁',
    'Skoči! …šalim se, NE SKAČI 😈',
    'Pravi se da ti je hladno u nogama 🦶',
    'Prekrsti noge 🦵',
    'Klimni glavom tri puta 🙆',
  ],
  en: [
    'Make duck lips 🦆',
    'Look up at the ceiling… slowly 👆',
    'Wink with your left eye 😉',
    'Say your name backwards 🔁',
    'Pull a face like you’ve seen a ghost 👻',
    'Act like you’re freezing 🥶',
    'Strike the Statue of Liberty pose 🗽',
    'Do the biggest yawn ever 🥱',
    'Wiggle your eyebrows up and down 🤨',
    'Whisper “Ludnica!” 🤫',
    'Pretend to chew bubble gum 🫧',
    'Turn your head left… then right 👀',
    'Close one eye and count to five 🖐️',
    'Stick out your tongue and hold it 👅',
    'Snap the fingers of your free hand 🫰',
    'Pretend you’re a robot 🤖',
    'Say “mouse” like a cat 🐱',
    'Clench your teeth and smile 😬',
    'Imagine your nose is itchy 🤧',
    'Slowly kneel on one knee 🧎',
    'Do a chicken impression — no flapping! 🐔',
    'Breathe in and hold it for 5 seconds 🫁',
    'Blow your fringe up 💨',
    'Wiggle your ears (if you can) 👂',
    'Sing “aaaah” as deep as you can 🎵',
    'Look at the nearest player and wink 😜',
    'Make the most serious face ever 😐',
    'Lift one leg 🦩',
    'Close your eyes 🙈',
    'Slowly squat… and stand back up 🐢',
    'Look someone in the eye and don’t laugh 👀',
    'Say “red lorry, yellow lorry” three times 🗣️',
    'Pull a face like you just bit a lemon 🍋',
    'Stand on your tiptoes 🩰',
    'Sing the chorus of any song 🎤',
    'Slowly turn all the way around 🔄',
    'Wave your free hand — the phone does NOT move 👋',
    'Breathe in deeply… and out 🌬️',
    'Give your biggest, widest smile 😁',
    'Jump! …just kidding, DON’T JUMP 😈',
    'Pretend your feet are cold 🦶',
    'Cross your legs 🦵',
    'Nod your head three times 🙆',
  ],
});

// Plan runde po preokretu: dužina runde i razmak između zadataka (ms) — nasumično svaki put.
function roundPlan(twist) {
  if (twist === 'quake') return { maxMs: randStep(28000, 40000, 1000), first: randStep(1500, 2500, 100), gap: () => randStep(2000, 3200, 100) };
  if (twist === 'tight') return { maxMs: randStep(24000, 34000, 1000), first: randStep(2000, 4000, 100), gap: () => randStep(3500, 7000, 100), sens: 1.6 };
  if (twist === 'dance') return { maxMs: randStep(34000, 48000, 1000), first: 0, gap: () => 0 };
  return { maxMs: randStep(30000, MAX_ROUND + 10000, 1000), first: randStep(2000, 4500, 100), gap: () => randStep(3500, 8000, 100) };
}
const DANCE_GRACE = 1000; // ms posle prestanka muzike dok se ne računa (da svi stignu da stanu)

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------


export function start(ctx) {
  ctx.state.game = {
    id: 'statue',
    nonce: Math.random().toString(36).slice(2, 7),
    round: 0,
    rounds: ROUNDS,
    step: 'intro',
    ids: [],
    levels: {},
    out: [],
    command: null,
    splash: null,
    result: null,
    twist: 'classic',
    music: null,
    sens: 1,
    _twists: pickTwists('statue', POOL, ROUNDS).map((t) => t.id),
    _seen: {},
  };
  ctx.broadcast();
  ctx.after(8000, () => nextRound(ctx));
}

const withSensor = (ctx) => ctx.activePlayers().filter((p) => p.sensor === 'ok');

function nextRound(ctx) {
  const g = ctx.state.game;
  // Bez bar dva telefona sa senzorima Statua nema smisla — preskačemo je (ili završavamo).
  if (withSensor(ctx).length < 2) {
    if (g.round > 0) return ctx.finish();
    g.step = 'skip';
    g.sensorCount = withSensor(ctx).length;
    ctx.sound('out');
    ctx.broadcast();
    ctx.after(SKIP_MS, () => (ctx.skip ? ctx.skip() : ctx.finish()));
    return undefined;
  }
  g.round += 1;
  g.ids = ctx.activePlayers().map((p) => p.id);
  g.levels = Object.fromEntries(g.ids.map((id) => [id, 100]));
  g.out = [];
  g.why = {};
  g.command = null;
  g.splash = null;
  g.result = null;
  g.twist = g._twists[g.round - 1] ?? 'classic';
  g.music = null;
  g.step = 'ready';
  ctx.broadcast();
  ctx.after(g.twist === 'classic' ? 4000 : 5500, () => live(ctx, g.round)); // preokret: vreme da se pročita
  return undefined;
}

function live(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round) return;
  const plan = roundPlan(g.twist);
  g.step = 'live';
  g.startedAt = performance.now();
  g.maxMs = plan.maxMs;
  g.sens = plan.sens ?? 1;
  const now = performance.now();
  g._seen = Object.fromEntries(g.ids.map((id) => [id, now]));
  ctx.sound('go');
  ctx.broadcast();

  // Vreme runde je stvarno (fizički izazov), ne skraćujemo ga u ubrzanom režimu (zato / ctx.speed).
  if (g.twist === 'dance') dance(ctx, round, plan.maxMs);
  else {
    // Zadaci sa TV-a: prvi posle par sekundi, pa u nasumičnim razmacima.
    const commands = shuffle(COMMANDS());
    let t = plan.first;
    commands.forEach((text, i) => {
      if (t > plan.maxMs - 2000) return;
      ctx.after(t / ctx.speed, () => {
        g.command = { text, seq: i + 1 };
        ctx.sound('pass');
        ctx.broadcast();
      });
      t += plan.gap();
    });
  }
  ctx.after(plan.maxMs / ctx.speed, () => finishRound(ctx, round));
  watch(ctx, round);
}

// 💃 „Ples“: muzika (3–6 s) pa tišina (4–8 s), naizmenično. Dok svira, pokret se ne računa.
// Telefon to zna iz stanja (g.music) i ima sekund predaha kad muzika stane.
function dance(ctx, round, maxMs) {
  const g = ctx.state.game;
  let t = randStep(2500, 4000, 100); // prvo malo tišine — kao obična statua
  let on = true;
  while (t < maxMs - 3000) {
    const at = t;
    const music = on;
    ctx.after(at / ctx.speed, () => {
      if (g.round !== round || g.step !== 'live') return;
      g.music = music;
      g.command = { text: music ? L('💃 PLEŠI! 🎶', '💃 DANCE! 🎶') : L('🧊 STOJ! Ni mrd!', '🧊 FREEZE!'), seq: Math.round(at) };
      ctx.sound(music ? 'go' : 'out');
      ctx.broadcast();
      if (music) beat(ctx, round, Math.round(at));
    });
    t += music ? randStep(3000, 6000, 100) : randStep(4000, 8000, 100);
    on = !on;
  }
}
// Muzika za ples: kratka melodija od „blipova“ dok traje g.music.
const TUNE = [523, 659, 784, 659, 587, 698, 880, 698];
function beat(ctx, round, seq, k = 0) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'live' || !g.music || g.command?.seq !== seq) return;
  ctx.sound('blip', { freq: TUNE[k % TUNE.length] });
  if (k % 2 === 0) ctx.sound('tick');
  ctx.after(260 / ctx.speed, () => beat(ctx, round, seq, k + 1));
}

// Ko se ne javlja (telefon zaključan / u pozadini / otišao) — prosuo je.
function watch(ctx, round) {
  const g = ctx.state.game;
  if (!g || g.id !== 'statue' || g.round !== round || g.step !== 'live') return;
  const now = performance.now();
  for (const id of g.ids) {
    if (g.out.includes(id)) continue;
    const gone = !ctx.player(id)?.connected;
    if (gone || now - (g._seen[id] ?? now) > SILENT_MS) spill(ctx, id, 'gone');
    if (g.step !== 'live') return;
  }
  ctx.after(500 / ctx.speed, () => watch(ctx, round));
}

let flushTimer = null;
function flushSoon(ctx) {
  if (flushTimer) return;
  const nonce = ctx.state.game?.nonce;
  // Tajmer je van ctx.after — proveri da je i dalje ista igra pre slanja.
  flushTimer = setTimeout(() => { flushTimer = null; if (ctx.state.game?.id === 'statue' && ctx.state.game.nonce === nonce) ctx.broadcast(); }, 350);
}

const standingIds = (ctx, g) => g.ids.filter((id) => !g.out.includes(id) && ctx.player(id)?.connected);

function spill(ctx, id, why = 'spill') {
  const g = ctx.state.game;
  if (g.out.includes(id)) return;
  g.levels[id] = 0;
  g.out.push(id);
  g.why[id] = why;
  g.splash = { id, seq: g.out.length, why };
  ctx.sound('out');
  ctx.broadcast();
  // Kratka pauza da poslednji „oseti“ pobedu.
  if (standingIds(ctx, g).length <= 1) ctx.after(1600, () => finishRound(ctx, g.round));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || g.step !== 'live' || payload?.nonce !== g.nonce || payload.round !== g.round) return;
  if (!g.ids.includes(from) || g.out.includes(from)) return;
  g._seen[from] = performance.now();

  if (type === 'nosensor') {
    g.ids = g.ids.filter((id) => id !== from);
    delete g.levels[from];
    ctx.broadcast();
    if (g.ids.length >= 2 && standingIds(ctx, g).length <= 1) ctx.after(1200, () => finishRound(ctx, g.round));
    return;
  }
  if (type === 'lvl') {
    const level = Math.max(0, Math.min(100, Math.round(Number(payload.level) || 0)));
    if (level !== g.levels[from]) { g.levels[from] = level; flushSoon(ctx); }
    return;
  }
  if (type === 'spill') spill(ctx, from);
}

function finishRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'live') return;
  ctx.clearTimers();
  // Ko je otišao (nije povezan) ne dobija poene za preživljavanje.
  for (const id of g.ids) if (!g.out.includes(id) && !ctx.player(id)?.connected) { g.out.push(id); g.why[id] = 'gone'; }
  const standing = g.ids.filter((id) => !g.out.includes(id));

  // Poeni: izdržao do kraja +3; ispali: +1 za svakog koga je nadživeo (najviše +2).
  const rows = [
    ...standing.map((id) => ({ id, survived: true, pts: SURVIVOR_PTS })),
    ...[...g.out].reverse().map((id) => ({ id, why: g.why[id], pts: Math.min(OUTLAST_MAX, g.out.indexOf(id)) })),
  ];
  for (const r of rows) {
    const p = ctx.player(r.id);
    if (p) p.score += r.pts;
  }
  g.result = rows;
  g.step = 'result';
  g.command = null;
  g.music = null;
  g.splash = null;
  ctx.broadcast();
  revealSound(ctx, rows.length);
  ctx.after(5500 + rows.length * 380, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Čaša sa vodom: nivo je CSS promenljiva --lvl (talasi i lice su u crtežu, vidi js/art/statue.js).
const moodOf = (lvl) => (lvl < 35 ? 'low' : lvl < 65 ? 'mid' : '');
function cup(level, big = false) {
  const lvl = Math.max(0, Math.min(100, level));
  return `<div class="cup glass ${big ? 'big' : ''} ${moodOf(lvl)}" style="--lvl:${Math.round(lvl)}">${glassArt()}</div>`;
}

// Šta je igrač uradio u rundi: red u rezultatima na TV-u i opis u spisku „posle runde“ na telefonu.
const whatOf = (r) => (r.survived ? L('🗿 izdržao/la do kraja', '🗿 lasted to the end')
  : r.why === 'gone' ? L('📵 nestao/la', '📵 vanished') : L('💦 prosuo/la', '💦 spilled'));
const outNth = (n) => L(`${n}. ispao/la`, `out #${n}`);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  const r = g.result?.find?.((x) => x.id === p.id);
  if (!r) return '';
  const nth = (g.out?.indexOf(p.id) ?? -1) + 1;
  return `${whatOf(r)}${!r.survived && nth ? ` · ${outNth(nth)}` : ''}`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;

  if (g.step === 'intro') {
    return `
      <section class="game-intro">
        <div class="huge">${moaiArt()}</div>
        <h1>${meta.name}</h1>
        <p class="rules">${meta.rules}</p>
        <p class="muted">${L(`${g.rounds} runde · svaka drugačije duga, sa drugim zadacima 🌀 · igra se pomeranjem telefona (senzori) 📱`, `${g.rounds} rounds · each a different length, with different tasks 🌀 · played by moving your phone (sensors) 📱`)}</p>
      </section>`;
  }

  if (g.step === 'skip') {
    return `
      <section class="game-intro statue-skip">
        <div class="huge">🗿</div>
        <h1>${L('Statua se preskače 😢', 'Skipping Statue 😢')}</h1>
        <p class="rules">${L(`Statua traži senzore pokreta na bar dva telefona — imamo ${g.sensorCount}.`, `Statue needs motion sensors on at least two phones — we have ${g.sensorCount}.`)}</p>
        <p class="muted">${L('Na iPhone-u stisni „Uključi senzore“ sledeći put. Idemo dalje! ⏭', 'On iPhone, tap “Turn on motion sensors” next time. Moving on! ⏭')}</p>
      </section>`;
  }

  const label = `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;

  if (g.step === 'ready') {
    return `
      <section class="statue-live">
        ${label}
        ${twistBadge(twistOf(g), true)}
        <div class="huge statue-hero">${moaiArt()}${cup(100)}</div>
        <h1>${g.twist === 'tray' ? L('Telefon na dlan, ekranom gore…', 'Phone flat on your palm, screen up…') : L('Uzmi telefon u ruku…', 'Pick up your phone…')}</h1>
        <p class="rules">${g.twist === 'dance' ? L('Kad svira — pleši! Kad stane — ni mrd!', 'When it plays — dance! When it stops — freeze!') : L('Drži ga ispred sebe. Od sad — ni mrd!', 'Hold it out in front of you. From now on — freeze!')}</p>
      </section>`;
  }

  if (g.step === 'result') {
    const rows = g.result.map((r, i) => {
      const p = ctx.player(r.id);
      const what = whatOf(r);
      return `
        <li class="result-row ${r.survived ? '' : 'is-out'}" style="--i:${i}">
          <span class="place">${i + 1}</span>
          <span class="avatar">${p?.avatar ?? '❔'}</span>
          <span class="name">${esc(p?.name ?? '?')}</span>
          <span class="${r.survived ? 'ms' : 'bad'}">${what}</span>
          <span class="pts ${r.pts > 0 ? 'plus' : ''}">+${r.pts}</span>
        </li>`;
    }).join('');
    const statues = g.result.filter((r) => r.survived).map((r) => ctx.player(r.id));
    return `
      <section class="game-result">
        ${label}
        <h1 class="pop-title statue-title"><i class="st-mini">${moaiArt({ mood: statues.length ? 'proud' : 'cracked' })}</i>${statues.length === 1 ? L(`Statua runde: ${statues[0]?.avatar} <b>${esc(statues[0]?.name ?? '')}</b>`, `Statue of the round: ${statues[0]?.avatar} <b>${esc(statues[0]?.name ?? '')}</b>`) : statues.length ? L(`Izdržali: <b>${statues.length}</b>`, `Still standing: <b>${statues.length}</b>`) : L('Svi su prosuli 💦', 'Everyone spilled 💦')}</h1>
        <ol ${resultsAttrs(g.result.length)}>${rows}</ol>
      </section>`;
  }

  const cards = g.ids.map((id) => {
    const p = ctx.player(id);
    const out = g.out.includes(id);
    return `
      <div class="statue-card ${out ? 'out' : ''}">
        <div class="sc-top">${cup(out ? 0 : g.levels[id] ?? 100)}<span class="avatar">${p?.avatar ?? '❔'}</span></div>
        ${out ? `<span class="bad">${g.why?.[id] === 'gone' ? '📵' : '💦'} ${outNth(g.out.indexOf(id) + 1)}</span>` : ''}
        <span class="name">${esc(p?.name ?? '?')}</span>
        ${out ? `${crackArt()}<span class="sc-drops">${bits(8, { cls: 'water-bits', arc: 170, from: -90, near: 1.6, far: 3.6 })}</span>` : ''}
      </div>`;
  }).join('');
  // Svako prosipanje: veliki 💦 natpis preko ekrana (jednom, za svako novo prosipanje).
  const sp = g.splash;
  const who = sp && ctx.player(sp.id);
  const splash = sp ? `
      <div class="statue-splash" data-seq="${sp.seq}">
        <span class="drops">${sp.why === 'gone' ? '📵' : splashArt()}</span>
        <b>${who?.avatar ?? ''} ${esc(who?.name ?? '?')}</b>
        <span>${sp.why === 'gone' ? L('je nestao/la — prosuto!', 'vanished — spilled!') : L('je prosuo/la!', 'spilled it!')}</span>
      </div>` : '';

  return `
    <section class="statue-live ${g.music ? 'dancing' : ''}">
      ${label}
      ${twistBadge(twistOf(g))}
      <div class="cmd-wrap">
        <div class="command ${g.command ? 'show' : ''} ${g.music ? 'music' : ''}" ${g.command ? `data-seq="${g.command.seq}"` : ''}>${g.command ? esc(g.command.text) : L('Ni mrd… 🤫', 'Freeze… 🤫')}</div>
        ${pigeonArt()}
      </div>
      ${g.out.length ? `<p class="muted">${L('Ko je ispao: zasmejavaj ostale! 🤡', 'If you’re out: make the others laugh! 🤡')}</p>` : ''}
      <div class="statue-grid">${cards}</div>
      ${splash}
      ${leavesArt()}
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

const motion = { ok: false, listening: false, needsPermission: false, granted: false };
let activePc = null;

// Osetljivost (sve je „procenata vode u sekundi“ po jedinici preko praga):
const GYRO_FREE = 6;     // °/s okretanja koje se ne računa (prirodno drhtanje)
const GYRO_RATE = 0.9;
const TILT_FREE = 10;    // ° nagiba u odnosu na početni položaj koji se ne računa
const TILT_RATE = 1.6;
const JOLT_FREE = 0.6;   // m/s² trzaja koji se ne računa
const JOLT_RATE = 12;
const GRACE = 1200;      // ms na početku runde kad se ne računa
// „Previše mirno“: ruka uvek malo drhti; telefon na stolu ne. (Pragovi su procena — proveriti na pravom telefonu.)
const STILL_GYRO = 0.25; // °/s (prosek)
const STILL_ACC = 0.03;  // m/s² promene između dva očitavanja (prosek)
const STILL_WARN = 2500; // ms mirovanja → „Podigni telefon!“
const STILL_DRAIN = 4000; // ms mirovanja → voda curi
const STILL_RATE = 22;   // % u sekundi dok curi
const HEARTBEAT = 900;   // ms — javljamo se glavnom ekranu bar ovoliko često

function listen() {
  if (motion.listening || typeof window === 'undefined') return;
  motion.listening = true;
  motion.needsPermission = typeof window.DeviceMotionEvent?.requestPermission === 'function';
  window.addEventListener('devicemotion', (event) => {
    const a = event.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    const first = !motion.ok;
    motion.ok = true;
    if (first) activePc?.render();

    const now = performance.now();
    const dt = Math.min(0.1, (now - (motion.t ?? now)) / 1000);
    motion.t = now;

    // Pravac gravitacije (ublažen) = kako je telefon nagnut.
    const g = motion.grav;
    motion.grav = g ? { x: g.x + (a.x - g.x) * 0.2, y: g.y + (a.y - g.y) * 0.2, z: g.z + (a.z - g.z) * 0.2 } : { x: a.x, y: a.y, z: a.z };
    // Trzaj: ubrzanje bez gravitacije (ako ga telefon ne daje, razlika od ublaženog).
    const lin = event.acceleration?.x != null ? event.acceleration
      : { x: a.x - motion.grav.x, y: a.y - motion.grav.y, z: a.z - motion.grav.z };
    const jolt = Math.hypot(lin.x ?? 0, lin.y ?? 0, lin.z ?? 0);
    // Žiroskop: koliko brzo se telefon okreće (°/s).
    const r = event.rotationRate;
    const hasGyro = r?.alpha != null || r?.beta != null;
    const gyro = Math.hypot(r?.alpha ?? 0, r?.beta ?? 0, r?.gamma ?? 0);
    const tilt = motion.base ? angle(motion.grav, motion.base) : 0;
    motion.tilt = tilt;
    // Drhtanje ruke: prosek okretanja i promene ubrzanja između dva očitavanja.
    const prev = motion.prevA ?? a;
    const dAcc = Math.hypot(a.x - prev.x, a.y - prev.y, a.z - prev.z);
    motion.prevA = { x: a.x, y: a.y, z: a.z };
    motion.gyroAvg = (motion.gyroAvg ?? 1) * 0.92 + gyro * 0.08;
    motion.accAvg = (motion.accAvg ?? 1) * 0.92 + dAcc * 0.08;
    const still = (!hasGyro || motion.gyroAvg < STILL_GYRO) && motion.accAvg < STILL_ACC;

    if (!activePc) return;
    const pc = activePc;
    // Tokom početnog predaha (i dok traje ples) samo pamtimo kako je telefon „mirno“ postavljen.
    const free = dancing(pc, now);
    if (playing(pc) && (performance.now() - pc.local.liveAt < GRACE || free)) motion.base = { ...motion.grav };
    paintLevel();
    if (free) { pc.local.stillSince = null; drain(pc, 0); return; }
    let amount = Math.max(0, gyro - GYRO_FREE) * GYRO_RATE
      + Math.max(0, tilt - TILT_FREE) * TILT_RATE
      + Math.max(0, jolt - JOLT_FREE) * JOLT_RATE;
    amount *= pc.state.game?.sens ?? 1; // „Puna čaša“: osetljivije
    amount += tooStill(pc, still, now);
    drain(pc, amount * dt);
  });
}

// „Ples“: dok svira muzika (i sekund posle) pokret se ne računa.
function dancing(pc, now) {
  const g = pc.state?.game;
  if (g?.twist !== 'dance') return false;
  return !!g.music || now - (pc.local.musicOffAt ?? -1e9) < DANCE_GRACE;
}

// Telefon na stolu: posle 2,5 s „Podigni telefon!“, posle 4 s voda curi.
function tooStill(pc, still, now) {
  const { local } = pc;
  if (!playing(pc) || now - local.liveAt < GRACE) { local.stillSince = null; return 0; }
  if (!still) local.stillSince = null;
  else local.stillSince ??= now;
  const quiet = local.stillSince == null ? 0 : now - local.stillSince;
  const warn = quiet > STILL_WARN;
  if (warn !== !!local.stillWarn) { local.stillWarn = warn; pc.render(); }
  return quiet > STILL_DRAIN ? STILL_RATE : 0;
}

function angle(u, v) {
  const dot = u.x * v.x + u.y * v.y + u.z * v.z;
  const len = Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z) || 1;
  return (Math.acos(Math.max(-1, Math.min(1, dot / len))) * 180) / Math.PI;
}

// Libela: mehurić beži od centra koliko je telefon nagnut u odnosu na početak.
function paintLevel() {
  const bubble = document.getElementById('bubble');
  if (!bubble || !motion.grav) return;
  const base = motion.base ?? motion.grav;
  const dx = Math.max(-1, Math.min(1, (motion.grav.x - base.x) / 4));
  const dy = Math.max(-1, Math.min(1, (base.y - motion.grav.y) / 4));
  bubble.style.transform = `translate(${dx * 44}px, ${dy * 44}px)`;
  // Voda u čaši se naginje kako se naginje telefon.
  document.querySelector('.cup.big')?.style.setProperty('--slosh', `${(-dx * 18).toFixed(1)}deg`);
  bubble.classList.toggle('warn', (motion.tilt ?? 0) > TILT_FREE);
}

function askPermission(pc) {
  window.DeviceMotionEvent.requestPermission()
    .then((answer) => { motion.granted = answer === 'granted'; pc.render(); })
    .catch(() => pc.render());
}

function playing(pc) {
  const g = pc.state?.game;
  return g && g.id === 'statue' && g.step === 'live' && g.ids.includes(pc.id) && !g.out.includes(pc.id) && !pc.local.spilled && pc.local.liveAt != null;
}

function drain(pc, amount) {
  if (!playing(pc)) return;
  const { local } = pc;
  const g = pc.state.game;
  const now = performance.now();
  if (amount > 0 && now - local.liveAt >= GRACE) {
    local.level = Math.max(0, local.level - amount);
    paint(pc);
    if (local.level <= 0) {
      local.spilled = true;
      navigator.vibrate?.([200, 80, 200]);
      pc.send('spill', { nonce: g.nonce, round: g.round });
      pc.render();
      return;
    }
  }
  // Javljamo nivo glavnom ekranu (ne prečesto) — i kad se ne menja, da zna da smo tu.
  const changed = Math.abs(local.level - (local.sentLevel ?? 100)) >= 3;
  if ((changed && now - (local.sentAt ?? 0) > 300) || now - (local.sentAt ?? 0) > HEARTBEAT) {
    local.sentAt = now;
    local.sentLevel = local.level;
    pc.send('lvl', { nonce: g.nonce, round: g.round, level: local.level });
  }
}

let spillTimer = null;
function paint(pc) {
  const el = document.querySelector('.cup.big');
  if (!el) return;
  const mood = moodOf(pc.local.level);
  el.style.setProperty('--lvl', pc.local.level.toFixed(1));
  el.classList.toggle('low', mood === 'low');
  el.classList.toggle('mid', mood === 'mid');
  // Baš sad se prosipa: čaša se trese i kapljice lete (dok god voda otiče).
  el.classList.add('spilling');
  clearTimeout(spillTimer);
  spillTimer = setTimeout(() => document.querySelector('.cup.big')?.classList.remove('spilling'), 280);
}

// Telefon bez senzora (npr. laptop) ne može da igra Statuu — ovu igru gleda, bez gubitka poena.
function checkSensor(pc) {
  const g = pc.state.game;
  const key = `${g.nonce}:${g.round}`;
  if (pc.local.noSensorSent === key) return;
  setTimeout(() => {
    if (motion.ok || pc.local.noSensorSent === key || !playing(pc)) return;
    pc.local.noSensorSent = key;
    pc.send('nosensor', { nonce: g.nonce, round: g.round });
  }, GRACE);
}

const noSensorText = () => (motion.needsPermission && !motion.granted
  ? `<button class="btn primary big" data-statue="perm">🔓 ${L('Uključi senzore', 'Turn on motion sensors')}</button><p class="muted small">${L('Na računaru Statua ne radi — tad samo gledaš 🍿', 'Statue doesn’t work on a computer — there you just watch 🍿')}</p>`
  : `<p class="muted">${L('Ovaj uređaj nema senzore pokreta — Statuu igraš samo sa telefona. Ovu igru gledaš 🍿', 'This device has no motion sensors — Statue is phone-only. You’re watching this one 🍿')}</p>`);

const cheer = () => reactBar(L('Zasmejavaj ih:', 'Make them laugh:'));

export function renderPlayer(pc) {
  listen();
  activePc = pc;
  const g = pc.state.game;
  const { local, id } = pc;

  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) {
    local.key = key;
    local.level = 100;
    local.spilled = false;
    local.liveAt = null;
    local.sentLevel = 100;
    local.stillSince = null;
    local.stillWarn = false;
    local.lastMusic = false;
    local.musicOffAt = null;
    motion.base = null;
  }
  // „Ples“: muzika je upravo stala — sekund predaha od trenutka kad je telefon to saznao.
  if (!!g.music !== local.lastMusic) {
    if (local.lastMusic) local.musicOffAt = performance.now();
    local.lastMusic = !!g.music;
    if (g.music) navigator.vibrate?.(60);
  }

  if (g.step === 'intro') {
    return `
      <section class="tap-zone intro duel-intro">
        <div class="huge">${moaiArt()}</div>
        <h2>${meta.name}</h2>
        <p>${rulesText(pc.state.online)}</p>
        ${motion.ok ? `<p class="muted">${L('Senzori rade ✅ Drži telefon ispred sebe — u ruci, ne na stolu!', 'Sensors working ✅ Hold your phone out in front of you — in your hand, not on a table!')}</p>` : noSensorText()}
      </section>`;
  }

  if (g.step === 'skip') {
    return `
      <section class="tap-zone intro">
        <div class="huge">🗿</div>
        <h2>${L('Statua se preskače 😢', 'Skipping Statue 😢')}</h2>
        <p class="muted">${L('Premalo telefona sa senzorima pokreta. Idemo dalje!', 'Not enough phones with motion sensors. Moving on!')}</p>
      </section>`;
  }

  if (g.step === 'result') {
    const r = g.result.find((x) => x.id === id);
    const place = g.result.findIndex((x) => x.id === id) + 1;
    return `
      <section class="tap-zone result">
        <div class="huge ${r ? 'statue-end' : ''}">${r?.survived ? moaiArt({ mood: 'proud' }) : r ? spilledArt() : '🍿'}</div>
        <h2>${r ? (r.survived ? L('Izdržao/la si!', 'You held still!') : L(`${place}. mesto u rundi`, `Place #${place} this round`)) : L('Gledao/la si', 'You watched')}</h2>
        ${r ? `<p class="pts-big">+${r.pts}</p>` : ''}
      </section>`;
  }

  if (!g.ids.includes(id)) {
    return `<section class="tap-zone intro"><div class="huge">🤡</div><h2>${L('Zasmejavaj ostale!', 'Make the others laugh!')}</h2>${motion.ok ? `<p class="muted">${L('Igraš od sledeće runde', 'You play from next round')}</p>` : noSensorText()}${cheer()}</section>`;
  }

  if (g.out.includes(id) || local.spilled) {
    const gone = g.why?.[id] === 'gone';
    return `
      <section class="tap-zone done out">
        <div class="huge ${gone ? '' : 'statue-end'}">${gone ? '📵' : spilledArt()}</div>
        <h2>${gone ? L('Telefon se nije javljao — prosuto!', 'Your phone went quiet — spilled!') : L('Prosuo/la si!', 'You spilled it!')}</h2>
        <p><b>${L('Sad zasmejavaj ostale 🤡', 'Now make the others laugh 🤡')}</b></p>
        ${cheer()}
      </section>`;
  }

  if (g.step === 'ready') {
    return `
      <section class="tap-zone statue-phone ready">
        <div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>
        ${twistBadge(twistOf(g), true)}
        ${cup(100, true)}
        <h2>${g.twist === 'tray' ? L('Telefon na otvoren dlan, ekranom gore 🍽️', 'Phone flat on your open palm, screen up 🍽️') : L('Drži telefon ispred sebe — mirno', 'Hold your phone out in front of you — steady')}</h2>
        ${motion.ok ? '' : noSensorText()}
      </section>`;
  }

  // live
  if (local.liveAt == null) local.liveAt = performance.now();
  checkSensor(pc);
  return `
    <section class="tap-zone statue-phone ${local.stillWarn ? 'too-still' : ''} ${g.music ? 'dancing' : ''}">
      <div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>
      ${g.twist !== 'classic' ? `<div class="statue-tw">${twistOf(g).emoji} ${twistOf(g).name}</div>` : ''}
      ${local.stillWarn ? `<p class="phone-command still-warn">✋ ${L('Podigni telefon! Na stolu se ne važi — voda curi!', 'Pick up your phone! No tables — it’s leaking!')}</p>`
        : `<p class="phone-command">${g.command ? esc(g.command.text) : L('Ni mrd… 🤫', 'Freeze… 🤫')}</p>`}
      ${cup(local.level, true)}
      <div class="level"><div class="level-ring"></div><div id="bubble" class="bubble"></div></div>
      <p class="muted">${g.music ? L('Pleši! Dok svira, pokret se ne računa 🎶', 'Dance! While it plays, moving doesn’t count 🎶') : L('Mehurić u krug — drži mirno…', 'Keep the bubble in the circle — hold steady…')}</p>
    </section>`;
}

// iOS daje dozvolu za senzore samo na „pravi“ dodir (pointerup).
export function playerRelease(pc, event) {
  if (event?.target?.closest?.('[data-statue="perm"]')) askPermission(pc);
}
