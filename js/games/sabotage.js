// 🕵️ Saboter
// Svake runde jedan igrač je tajni saboter (samo on to zna, uloga mu stiže privatno).
// Ostali rešavaju brze zadatke sa TV-a (svaki put drugačija mešavina: boja reči, boja slova,
// prebroj tačke, strelica, uljez među sličicama, račun, najveći broj, čega ima najviše) i
// tapkaju odgovor na telefonu. Saboter za to vreme kvari ekrane drugima (zamrzne, izmeša,
// smanji, okrene, magla, lažna dugmad, lepljiva dugmad — svake runde druge 4 moći).
// Na kraju svi glasaju ko je bio saboter (ili „🤷 Niko“ — ponekad saboter i ne postoji!).
//
// Svi telefoni izgledaju ISTO (da se ništa ne vidi preko ramena): ulogu vidiš samo dok držiš
// prst na ekranu, saboter ima ista dugmad kao svi (njegovi odgovori se ne broje), a svoje moći
// otvara dugim pritiskom na prazan deo ekrana — iskoče na tren, pa nestanu.
//
// Raznolikost: broj zadataka (5–8), vrste zadataka, tempo, moći, koliko sabotaža i punjenje,
// koliko često TV sam sabotira — sve se bira nasumično svake runde, plus „preokreti“ (TWISTS).
//
// Poeni po rundi: bar ~3/4 tačnih +1 · pogodio/la sabotera +2 · saboter +1 po sabotaži
// (najviše +3) i +3 ako se izvuče · runda bez sabotera: glas „Niko“ +2.
import { esc, shuffle } from '../ui.js';
import { L } from '../i18n.js';
import { REVEAL_STEP, pickTwists, randPick, randStep, reactBar, resultsAttrs, revealSound, since, twistBadge } from './common.js';
import { ballotBox, burstBack, sparks, spot, spyArt } from '../art/bfx.js';
import { cloudArt, evilTvArt, frostArt, honeyArt, iceCubeArt, sirenArt, swirlArt } from '../art/sabotage.js';

export const meta = {
  id: 'sabotage',
  get name() { return L('Saboter', 'Saboteur'); },
  emoji: '🕵️',
  min: 3,
  get rules() {
    return L(
      'Jedan od vas je <b>tajni saboter</b> i kvari ekrane ostalima dok rešavaju zadatke sa TV-a. Na kraju runde — <b>glasajte ko je to bio</b>. Svi telefoni izgledaju isto: ulogu vidiš dok držiš prst, a saboter moći otvara <b>dugim pritiskom</b>. (I TV ponekad nasumično sabotira 😈)',
      'One of you is a <b>secret saboteur</b>, messing up everyone else\'s screens while they solve the tasks on the TV. At the end of the round — <b>vote on who it was</b>. All phones look the same: hold your finger to see your role, and the saboteur opens their powers with a <b>long press</b>. (The TV also sabotages people at random 😈)',
    );
  },
};

const ROUNDS = 4;
const VOTE_MS = 20000;
const CATCH = 2;
const ESCAPE = 3;
const NOBODY = 2; // runda bez sabotera: glas „Niko“
const SAB_CAP = 3; // najviše poena za sabotaže po rundi
const HOLD_MS = 600; // dug pritisak za moći
const PANEL_MS = 3500; // koliko moći ostaju otvorene bez dodira
const HONEY_TAPS = 3; // 🍯 lepljiva dugmad: toliko tapova za jedan odgovor
const goalOf = (tasks) => Math.ceil(tasks * 0.75); // toliko tačnih za +1

const COLORS = [
  { id: 'red', get word() { return L('CRVENA', 'RED'); } },
  { id: 'blue', get word() { return L('PLAVA', 'BLUE'); } },
  { id: 'green', get word() { return L('ZELENA', 'GREEN'); } },
  { id: 'yellow', get word() { return L('ŽUTA', 'YELLOW'); } },
  { id: 'purple', get word() { return L('LJUBIČASTA', 'PURPLE'); } },
  { id: 'orange', get word() { return L('NARANDŽASTA', 'ORANGE'); } },
];
const colorWord = (id) => COLORS.find((c) => c.id === id)?.word ?? id;
const colorIds = () => COLORS.map((c) => c.id);

export const POWERS = {
  freeze: { emoji: '🧊', get name() { return L('Zamrzni', 'Freeze'); }, ms: 1800, get tv() { return L('je zamrznut/a!', 'is frozen!'); } },
  shuffle: { emoji: '🌀', get name() { return L('Izmešaj', 'Shuffle'); }, ms: 3000, get tv() { return L('ima izmešana dugmad!', 'has shuffled buttons!'); } },
  shrink: { emoji: '🔍', get name() { return L('Smanji', 'Shrink'); }, ms: 3000, get tv() { return L('ima mikro dugmad!', 'has tiny buttons!'); } },
  flip: { emoji: '🙃', get name() { return L('Obrni', 'Flip'); }, ms: 3500, get tv() { return L('gleda naopačke!', 'is upside down!'); } },
  fog: { emoji: '🌫️', get name() { return L('Magla', 'Fog'); }, ms: 3000, get tv() { return L('je u magli!', 'is lost in the fog!'); } },
  swap: { emoji: '🔀', get name() { return L('Lažna dugmad', 'Fake labels'); }, ms: 3000, get tv() { return L('ima dugmad koja lažu!', 'has lying buttons!'); } },
  honey: { emoji: '🍯', get name() { return L('Med', 'Honey'); }, ms: 3500, get tv() { return L('ima lepljiva dugmad!', 'has sticky buttons!'); } },
};

// --- 🌀 Preokreti runde ------------------------------------------------------
const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🕵️', get name() { return L('Klasika', 'Classic'); }, hint: '' },
  { id: 'two', emoji: '👯', min: 5, get name() { return L('Dva sabotera!', 'Two saboteurs!'); }, get hint() { return L('Rade u paru i znaju jedan za drugog. Pogodiš bilo kog: +2', 'They work as a pair and know each other. Catch either: +2'); } },
  // Skriven preokret: tokom runde se ne vidi (izgleda kao klasika), otkriva se tek na kraju.
  { id: 'none', emoji: '🤷', hidden: true, get name() { return L('Nije bilo sabotera!', 'There was no saboteur!'); }, get hint() { return L(`Sve je kvario TV. Ko je glasao „Niko“ +${NOBODY}`, `The TV did it all. Everyone who voted “Nobody” +${NOBODY}`); } },
  { id: 'silent', emoji: '🤫', get name() { return L('Tihi saboter', 'Silent saboteur'); }, get hint() { return L('Samo 2 sabotaže — ali traju duplo duže', 'Only 2 sabotages — but they last twice as long'); } },
  { id: 'chaos', emoji: '📺', get name() { return L('TV haos', 'TV chaos'); }, get hint() { return L('TV sabotira bez prestanka — saboter se krije u gužvi', 'The TV sabotages nonstop — the saboteur hides in the chaos'); } },
  { id: 'turbo', emoji: '⚡', get name() { return L('Turbo', 'Turbo'); }, get hint() { return L('Više zadataka, a manje vremena za svaki', 'More tasks, less time for each'); } },
  { id: 'hush', emoji: '🙊', get name() { return L('Tajne sabotaže', 'Secret sabotage'); }, get hint() { return L('TV ne kaže koga su sabotirali — pričajte!', 'The TV won\'t say who got hit — talk!'); } },
  { id: 'clue', emoji: '🔦', get name() { return L('Trag', 'Clue'); }, get hint() { return L('Na pola runde TV otkrije jednog nevinog', 'Halfway through, the TV clears one innocent player'); } },
];
const twistOf = (id) => TWISTS.find((t) => t.id === id) ?? TWISTS[0];

// --- Zadaci ------------------------------------------------------------------
// Svaki zadatak: make() → { show (šta je na TV-u), opts (dugmad na telefonu), answer, btn (vrsta dugmeta) }.
const DIRS = ['up', 'right', 'down', 'left'];
const DIR_CH = { up: '⬆', right: '➡', down: '⬇', left: '⬅' };
const dirWord = (d) => ({ up: L('GORE', 'UP'), right: L('DESNO', 'RIGHT'), down: L('DOLE', 'DOWN'), left: L('LEVO', 'LEFT') })[d];
// Parovi sličnih sličica za „Koja je drugačija?“
const ODD = [
  ['😀', '😃'], ['🍎', '🍅'], ['⭐', '🌟'], ['🐟', '🐠'], ['🌲', '🌳'], ['🚗', '🚙'], ['🍋', '🍌'], ['🐶', '🐺'],
  ['🌙', '🌛'], ['🍩', '🍪'], ['⚽', '🏀'], ['🐸', '🐢'], ['🔑', '🗝️'], ['🐝', '🐞'], ['😺', '😸'], ['🍊', '🍑'],
  ['🌻', '🌼'], ['🐭', '🐹'], ['🍇', '🫐'], ['🎈', '🎀'], ['🐧', '🐦'], ['😐', '😑'], ['🔔', '🛎️'], ['🧀', '🍰'],
];
const MORE = ['🍎', '🍌', '🍇', '🍓', '🍒', '🍋', '🥕', '🍄', '🐸', '🐟', '⭐', '❤️', '🎈', '⚽', '🐝', '🌵'];
const near = (ans, spread, min = 0) => {
  const out = new Set([ans]);
  while (out.size < 4) {
    const v = ans + randPick([-1, 1]) * randStep(1, spread, 1);
    if (v >= min) out.add(v);
  }
  return shuffle([...out]);
};
// Mesta za razbacane stvari (tačke, voće): mreža 7×3 sa malo nasumičnog pomeranja, bez preklapanja
// (u procentima polja, sa marginom da ništa ne viri preko ivice).
const scatter = (n) => shuffle(Array.from({ length: 21 }, (_, i) => i)).slice(0, n)
  .map((i) => [Math.round(6 + ((i % 7) + 0.2 + Math.random() * 0.6) / 7 * 88), Math.round(16 + ((Math.floor(i / 7) + 0.2 + Math.random() * 0.6) / 3) * 68)]);

const KINDS = {
  // Klasika: piše jedna boja, obojena drugom — tapni boju koja PIŠE.
  word: {
    ms: 3500,
    get q() { return L('Tapni boju koja PIŠE', 'Tap the colour that\'s WRITTEN'); },
    make() {
      const [word, ink] = shuffle(colorIds());
      return { show: { word, ink }, opts: colorIds(), answer: word, btn: 'color' };
    },
  },
  // Obrnuto: tapni boju SLOVA (ne ono što piše).
  ink: {
    ms: 3600,
    get q() { return L('Tapni BOJU SLOVA (ne ono što piše)', 'Tap the INK colour (not the word)'); },
    make() {
      const [word, ink] = shuffle(colorIds());
      return { show: { word, ink }, opts: colorIds(), answer: ink, btn: 'color' };
    },
  },
  dots: {
    ms: 4200,
    get q() { return L('Koliko ima tačaka?', 'How many dots?'); },
    make() {
      const n = randStep(4, 11, 1);
      const pos = scatter(n);
      return { show: { dots: pos.map(([x, y]) => [x, y, randPick(colorIds())]) }, opts: near(n, 2, 1), answer: n, btn: 'num' };
    },
  },
  arrow: {
    ms: 3000,
    get q() { return L('Kuda pokazuje STRELICA?', 'Where does the ARROW point?'); },
    make() {
      const [dir, fake] = shuffle([...DIRS]);
      return { show: { dir, fake, ink: randPick(colorIds()) }, opts: [...DIRS], answer: dir, btn: 'arrow' };
    },
  },
  odd: {
    ms: 4000,
    get q() { return L('Koja sličica je DRUGAČIJA?', 'Which picture is DIFFERENT?'); },
    make() {
      const [pair, ...rest] = shuffle([...ODD]);
      const [same, odd] = shuffle([...pair]);
      const cols = randPick([4, 5, 6]);
      const cells = Array(cols * 2).fill(same);
      cells[Math.floor(Math.random() * cells.length)] = odd;
      const decoys = rest.slice(0, 2).map((p) => p[0]);
      return { show: { cells, cols }, opts: shuffle([same, odd, ...decoys]), answer: odd, btn: 'emoji' };
    },
  },
  math: {
    ms: 4600,
    get q() { return L('Koliko je?', 'What\'s the answer?'); },
    make() {
      const op = randPick(['+', '+', '−', '×']);
      let a; let b; let ans;
      if (op === '+') { a = randStep(4, 29, 1); b = randStep(3, 19, 1); ans = a + b; }
      else if (op === '−') { a = randStep(12, 40, 1); b = randStep(3, a - 2, 1); ans = a - b; }
      else { a = randStep(2, 9, 1); b = randStep(2, 6, 1); ans = a * b; }
      return { show: { a, b, op }, opts: near(ans, randPick([2, 3, 10]), 0), answer: ans, btn: 'num' };
    },
  },
  // Najveći BROJ (ne najveća slova): tapni boju kartice sa najvećim brojem.
  biggest: {
    ms: 3800,
    get q() { return L('Tapni boju NAJVEĆEG BROJA', 'Tap the colour of the BIGGEST NUMBER'); },
    make() {
      const cols = shuffle(colorIds()).slice(0, 4);
      const nums = new Set();
      while (nums.size < 4) nums.add(randStep(11, 99, 1));
      const list = [...nums];
      // Veličina slova laže: najveći broj je napisan najsitnije ili srednje.
      const sizes = shuffle([0.55, 0.8, 1.05, 1.35]);
      const max = Math.max(...list);
      const bi = list.indexOf(max);
      if (sizes[bi] > 1) { const small = sizes.indexOf(Math.min(...sizes)); [sizes[bi], sizes[small]] = [sizes[small], sizes[bi]]; }
      return { show: { cards: cols.map((c, i) => [c, list[i], sizes[i]]) }, opts: cols, answer: cols[bi], btn: 'color' };
    },
  },
  more: {
    ms: 4200,
    get q() { return L('Čega ima NAJVIŠE?', 'Which is there MOST of?'); },
    make() {
      const kinds = shuffle([...MORE]).slice(0, 3);
      const top = randStep(5, 7, 1);
      const counts = [top, top - randStep(1, 2, 1), top - randStep(1, 3, 1)];
      const list = shuffle(kinds.flatMap((e, i) => Array(counts[i]).fill(e)));
      const pos = scatter(list.length);
      return { show: { items: list.map((e, i) => [...pos[i], e, randStep(-25, 25, 5)]) }, opts: shuffle([...kinds]), answer: kinds[0], btn: 'emoji' };
    },
  },
};

const pick = randPick;
// Koliko traje otkrivanje glasova red po red, pre nego što se pokaže saboter.
const unmaskAt = (n) => 250 + Math.min(n, 10) * REVEAL_STEP;

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------

export function start(ctx) {
  const ids = ctx.activePlayers().map((p) => p.id);
  const pool = TWISTS.filter((t) => !t.min || ids.length >= t.min);
  // Saboter se bira nasumično SVAKE runde — može isti dvaput zaredom, a neko nijednom,
  // pa se ne može zaključiti „ostao je još samo on“.
  ctx.state.game = {
    id: 'sabotage',
    nonce: Math.random().toString(36).slice(2, 7),
    round: 0,
    rounds: ROUNDS,
    speed: ctx.speed,
    step: 'intro',
    ids,
    twist: 'classic', // javno: preokret ove runde (skriveni „nema sabotera“ se ovde vidi tek na kraju)
    cfg: null,
    task: null,
    effects: {},
    alert: null,
    clue: null,
    votes: {}, // javno tek na otkrivanju
    voted: {}, // ko je glasao (ne i za koga)
    _votes: {},
    reveal: null,
    // Tajne (samo glavni ekran): saboteri po rundama, pravi preokret, odgovor, sabotaže, tačni odgovori.
    _twists: pickTwists('sabotage', pool, ROUNDS).map((t) => t.id),
    _twist: 'classic',
    _sabs: [],
    _answer: null,
    _tvRate: 0.5,
    _uses: {},
    _lastUse: {},
    _right: {},
    _answered: {},
  };
  ctx.broadcast();
  ctx.after(7000, () => nextRound(ctx));
}

const sabsOf = (g) => g._sabs[g.round - 1] ?? [];

// Uloga ide privatno (na početku runde i kad telefon pita — npr. posle osvežavanja).
function sendRole(ctx, id) {
  const g = ctx.state.game;
  const sabs = sabsOf(g);
  const mine = sabs.includes(id);
  ctx.sendTo(id, 'role', { nonce: g.nonce, round: g.round, saboteur: mine, partner: mine ? sabs.find((s) => s !== id) ?? null : null });
}

// Podešavanja runde: sve nasumično, pa preokret pomeri šta treba.
function roundCfg(twist) {
  const kinds = shuffle(Object.keys(KINDS)).slice(0, randStep(3, 5, 1));
  const cfg = {
    kinds,
    tasks: randStep(5, 8, 1),
    tempo: randStep(0.85, 1.15, 0.05),
    maxUses: randStep(4, 6, 1),
    cool: randStep(2800, 4200, 100),
    dur: 1,
    powers: shuffle(Object.keys(POWERS)).slice(0, 4),
  };
  let tvRate = randStep(0.35, 0.7, 0.05);
  if (twist === 'turbo') { cfg.tasks += 2; cfg.tempo *= 0.72; }
  if (twist === 'chaos') { tvRate = 1; cfg.cool = Math.round(cfg.cool * 0.6); cfg.maxUses += 2; }
  if (twist === 'silent') { cfg.maxUses = 2; cfg.dur = 2; tvRate = 0.3; }
  if (twist === 'none') tvRate = Math.max(tvRate, 0.65); // TV glumi sabotera
  cfg.goal = goalOf(cfg.tasks);
  return { cfg, tvRate };
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g.ids = ctx.activePlayers().map((p) => p.id);
  let twist = g._twists[g.round - 1] ?? 'classic';
  if (twist === 'two' && g.ids.length < 5) twist = 'classic';
  // Nasumično, ali isti igrač najviše dva puta zaredom (inače bi ga brzo provalili).
  const prev = (k) => g._sabs[g.round - 1 - k]?.[0];
  const candidates = prev(1) && prev(1) === prev(2) && g.ids.length > 1 ? g.ids.filter((id) => id !== prev(1)) : g.ids;
  const first = pick(candidates);
  const sabs = twist === 'none' ? [] : twist === 'two' ? [first, pick(g.ids.filter((id) => id !== first))] : [first];
  g._sabs[g.round - 1] = sabs;
  const { cfg, tvRate } = roundCfg(twist);
  Object.assign(g, {
    _twist: twist, twist: twistOf(twist).hidden ? 'classic' : twist, cfg, _tvRate: tvRate,
    _uses: {}, _lastUse: {}, _right: {}, _answered: {}, _answer: null, task: null, effects: {}, alert: null, clue: null,
    votes: {}, voted: {}, _votes: {}, reveal: null, step: 'secret',
  });
  ctx.broadcast();
  for (const id of g.ids) sendRole(ctx, id);
  ctx.after(g.twist === 'classic' ? 6000 : 7000, () => nextTask(ctx, g.round, 1));
}

function nextTask(ctx, round, n) {
  const g = ctx.state.game;
  if (g.round !== round) return;
  const { cfg } = g;
  if (n > cfg.tasks) return startVote(ctx, round);
  // Ista vrsta najviše dvaput zaredom.
  const prevKind = g.task?.kind;
  const kinds = cfg.kinds.length > 1 && g.task?.kind2 === prevKind ? cfg.kinds.filter((k) => k !== prevKind) : cfg.kinds;
  const kind = pick(kinds);
  const t = KINDS[kind].make();
  const ms = Math.round(KINDS[kind].ms * cfg.tempo * randStep(0.9, 1.1, 0.05) / 50) * 50;
  g.step = 'tasks';
  g.task = { n, total: cfg.tasks, seq: `${round}:${n}`, kind, kind2: prevKind, show: t.show, opts: t.opts, btn: t.btn, ms };
  g._answer = t.answer;
  lastAnswer = { seq: g.task.seq, answer: t.answer };
  g._answered = {};
  // 🔦 Trag: na pola runde TV otkrije jednog sigurno nevinog.
  if (g._twist === 'clue' && n === Math.ceil(cfg.tasks / 2) && !g.clue) {
    const innocent = g.ids.filter((id) => !sabsOf(g).includes(id));
    if (innocent.length) { g.clue = pick(innocent); ctx.sound('ready'); }
  }
  ctx.sound('pass');
  ctx.broadcast();
  // Mamac: TV ponekad sam sabotira nekog (često baš sabotera), pa „nikad dirnut“ ne znači „kriv“.
  const hits = g._twist === 'chaos' ? randStep(1, 2, 1) : Math.random() < g._tvRate ? 1 : 0;
  for (let k = 0; k < hits; k++) {
    const sabs = sabsOf(g);
    const victim = sabs.length && Math.random() < 0.45 ? pick(sabs) : pick(g.ids);
    ctx.after(400 + Math.random() * Math.max(400, ms - 1200), () => {
      if (g.round !== round || g.task?.n !== n) return;
      applyEffect(ctx, victim, pick(cfg.powers));
    });
  }
  ctx.after(ms, () => nextTask(ctx, round, n + 1));
}

function startVote(ctx, round) {
  const g = ctx.state.game;
  g.step = 'vote';
  g.task = null;
  g._answer = null;
  g.effects = {};
  g.alert = null;
  g.votes = {};
  g.voted = {};
  g._votes = {};
  ctx.sound('fake');
  ctx.broadcast();
  ctx.after(VOTE_MS, () => reveal(ctx, round));
  // Ako neko izađe usred glasanja, ne čekamo ceo tajmer na njegov glas.
  const check = () => {
    if (g.round !== round || g.step !== 'vote') return;
    if (allVoted(ctx)) reveal(ctx, round);
    else ctx.after(1000, check);
  };
  ctx.after(1000, check);
}

const allVoted = (ctx) => {
  const g = ctx.state.game;
  return g.ids.every((id) => Object.hasOwn(g._votes, id) || !ctx.player(id)?.connected);
};

let effectSeq = 0;
// Samo za automatske probe (tests/sabotage.cjs) — čita se iz stranice glavnog ekrana, nikad ne ide telefonima.
let lastAnswer = null;
export const testAnswer = () => lastAnswer;
function applyEffect(ctx, target, powerKey) {
  const g = ctx.state.game;
  effectSeq += 1;
  const fx = { power: powerKey, seq: `${g.nonce}:${effectSeq}`, ms: Math.round(POWERS[powerKey].ms * (g.cfg?.dur ?? 1)) };
  // Žrtva saznaje privatno (uvek); TV pokazuje koga — osim u „tajnim sabotažama“.
  ctx.sendTo(target, 'sab-fx', { nonce: g.nonce, round: g.round, ...fx });
  if (g._twist === 'hush') {
    g.alert = { hush: true, seq: effectSeq };
  } else {
    g.effects[target] = fx;
    g.alert = { target, power: powerKey, seq: effectSeq };
  }
  ctx.sound('out');
  ctx.broadcast();
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids.includes(from)) return;
  const sabs = sabsOf(g);

  if (type === 'need-role' && g.step !== 'intro') return sendRole(ctx, from);

  // Odgovor: svi mogu da tapnu (i saboter — da mu telefon izgleda isto), ali saboteru se ne broji.
  // Ko je odgovorio i da li tačno — zna samo taj telefon (TV to ne pokazuje).
  if (type === 'ans' && g.step === 'tasks' && g.task && payload.seq === g.task.seq && !(Object.hasOwn(g._answered, from))) {
    const ok = String(payload.v) === String(g._answer);
    g._answered[from] = ok;
    if (ok && !sabs.includes(from)) g._right[from] = (g._right[from] ?? 0) + 1;
    ctx.sendTo(from, 'sab-ans', { nonce: g.nonce, round: g.round, seq: g.task.seq, ok });
    return;
  }

  if (type === 'sabotage' && g.step === 'tasks' && sabs.includes(from)) {
    const target = payload.target;
    const now = performance.now();
    const cool = g.cfg.cool * ctx.speed;
    const uses = g._uses[from] ?? 0;
    const last = g._lastUse[from] ?? -1e9;
    const ack = (ok) => ctx.sendTo(from, 'sab-ack', { nonce: g.nonce, round: g.round, ok, uses: g._uses[from] ?? 0, cool: Math.max(0, cool - (now - (g._lastUse[from] ?? -1e9))) });
    if (!g.cfg.powers.includes(payload.power) || !g.ids.includes(target) || sabs.includes(target)) return ack(false);
    if (uses >= g.cfg.maxUses || now - last < cool) return ack(false);
    g._uses[from] = uses + 1;
    g._lastUse[from] = now;
    applyEffect(ctx, target, payload.power);
    return ack(true);
  }

  const validVote = payload.on === 'none' || (g.ids.includes(payload.on) && payload.on !== from);
  if (type === 'vote' && g.step === 'vote' && validVote && !(Object.hasOwn(g._votes, from))) {
    // Za koga je ko glasao — tajna do otkrivanja (javno je samo da je glasao).
    g._votes[from] = payload.on;
    g.voted[from] = true;
    ctx.broadcast();
    if (allVoted(ctx)) reveal(ctx, g.round);
  }
}

function reveal(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'vote') return;
  ctx.clearTimers();
  const sabs = sabsOf(g);

  const tally = {};
  g.votes = { ...g._votes };
  for (const on of Object.values(g.votes)) tally[on] = (tally[on] ?? 0) + 1;
  const top = Math.max(0, ...Object.values(tally));
  // Uhvaćen: najviše glasova (i „Niko“ se računa kao kandidat).
  const caught = Object.fromEntries(sabs.map((s) => [s, (tally[s] ?? 0) > 0 && tally[s] === top]));

  const gained = {};
  const add = (id, pts) => { if (pts) gained[id] = (gained[id] ?? 0) + pts; };
  for (const [id, n] of Object.entries(g._right)) if (n >= g.cfg.goal) add(id, 1);
  for (const [voter, on] of Object.entries(g.votes)) {
    if (sabs.includes(voter)) continue;
    if (sabs.includes(on)) add(voter, CATCH);
    if (!sabs.length && on === 'none') add(voter, NOBODY);
  }
  for (const s of sabs) add(s, Math.min(SAB_CAP, g._uses[s] ?? 0) + (caught[s] ? 0 : ESCAPE));
  for (const [id, pts] of Object.entries(gained)) {
    const p = ctx.player(id);
    if (p) p.score += pts;
  }

  const uses = sabs.reduce((a, s) => a + (g._uses[s] ?? 0), 0);
  g.reveal = { sabs, caught, tally, gained, uses, right: { ...g._right }, goal: g.cfg.goal, tasks: g.cfg.tasks };
  g.twist = g._twist; // skriveni preokret („nije bilo sabotera“) sada izlazi na videlo
  g.step = 'reveal';
  g.clue = null;
  // Glasovi se otkrivaju red po red (tik), pa saboter — uz sirenu ili prasak.
  revealSound(ctx, g.ids.length);
  const allCaught = sabs.length && sabs.every((s) => caught[s]);
  ctx.after(unmaskAt(g.ids.length) + 300, () => ctx.sound(!sabs.length ? 'win' : allCaught ? 'end' : 'boom'));
  ctx.broadcast();
  ctx.after(unmaskAt(g.ids.length) + 6000, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Prikaz zadatka na TV-u.
function taskView(t) {
  const s = t.show;
  if (t.kind === 'word' || t.kind === 'ink') return `<div class="sab-word ink-${s.ink}">${colorWord(s.word)}</div>`;
  if (t.kind === 'arrow') return `<div class="sab-arrow"><span class="arr dir-${s.dir}">➜</span><b class="ink-${s.ink}">${dirWord(s.fake)}</b></div>`;
  if (t.kind === 'dots') return `<div class="sab-field">${s.dots.map(([x, y, c]) => `<i class="dot c-${c}" style="left:${x}%;top:${y}%"></i>`).join('')}</div>`;
  if (t.kind === 'more') return `<div class="sab-field">${s.items.map(([x, y, e, r]) => `<i class="emo" style="left:${x}%;top:${y}%;--r:${r}deg">${e}</i>`).join('')}</div>`;
  if (t.kind === 'odd') return `<div class="sab-odd" style="--cols:${s.cols}">${s.cells.map((e) => `<span>${e}</span>`).join('')}</div>`;
  if (t.kind === 'math') return `<div class="sab-word sab-math">${s.a} ${s.op} ${s.b} = ?</div>`;
  if (t.kind === 'biggest') return `<div class="sab-cards">${s.cards.map(([c, num, size]) => `<span class="c-${c}" style="--s:${size}">${num}</span>`).join('')}</div>`;
  return '';
}

const twistLine = (g, big = false) => twistBadge(g.twist && g.twist !== 'classic' ? twistOf(g.twist) : null, big);

// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'vote' ? g.ids.filter((id) => !g.voted?.[id]) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js) —
// uloga (saboter / koliko zadataka je rešio) i za koga je glasao.
export function roundNote(g, p, players) {
  const r = g.reveal;
  if (!r || !g.ids?.includes(p.id)) return '';
  const vote = g.votes?.[p.id];
  const who = vote ? `🗳️ → ${vote === 'none' ? '🤷' : players.find((x) => x.id === vote)?.avatar ?? '?'}` : L('nije glasao/la', 'didn\'t vote');
  const role = r.sabs?.includes(p.id)
    ? `🕵️ ${L('saboter', 'saboteur')}${r.caught?.[p.id] ? ` · ${L('uhvaćen/a', 'caught')}` : ''}`
    : `✅ ${r.right?.[p.id] ?? 0}/${r.tasks ?? '?'}`;
  return `${role} · ${who}`;
}
// Spisak „posle runde“ (sa ulogama i poenima) stiže tek kad se saboter otkrije — da ne pokvari iznenađenje.
export const roundDelay = (g) => unmaskAt(g.ids?.length ?? 0);

export function renderHost(ctx) {
  const g = ctx.state.game;
  const P = (id) => ctx.player(id);

  if (g.step === 'intro') {
    return `
      <section class="game-intro">
        <div class="huge"><span class="intro-art ia-sab">${spyArt()}</span></div>
        <h1>${meta.name}</h1>
        <p class="rules">${meta.rules}</p>
        <p class="muted">${L(`${g.rounds} runde · zadaci su svaki put drugačiji · bar ¾ tačnih +1 · pogodiš sabotera +${CATCH} · saboter +1 po sabotaži (do +${SAB_CAP}), +${ESCAPE} ako se izvuče · možda nekad nema sabotera — glasaj „🤷 Niko“<br>Ne pokazuj nikome svoj telefon 🤫`, `${g.rounds} rounds · the tasks change every time · ¾ right +1 · catch the saboteur +${CATCH} · saboteur +1 per sabotage (up to +${SAB_CAP}), +${ESCAPE} for getting away · maybe there's no saboteur at all — vote “🤷 Nobody”<br>Don't show your phone to anyone 🤫`)}</p>
      </section>`;
  }

  const label = `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;

  if (g.step === 'secret') {
    return `
      <section class="sab-live">
        ${label}
        ${twistLine(g, true)}
        <div class="sab-hero">${spot()}${spyArt()}<b class="sab-qm q1">?</b><b class="sab-qm q2">?</b><b class="sab-qm q3">?</b></div>
        <h1>${L('Drži prst na telefonu da vidiš ulogu', 'Hold your finger on your phone to see your role')}</h1>
        <p class="rules">${g.twist === 'two' ? L('Krišom! Dvoje od vas su upravo postali saboteri…', 'Secretly! Two of you just became saboteurs…') : L('Krišom! Jedan od vas je upravo postao saboter…', 'Secretly! One of you just became the saboteur…')}</p>
        <p class="muted">${L(`${g.cfg.tasks} zadataka · za +1 treba ${g.cfg.goal} tačnih · moći ove runde`, `${g.cfg.tasks} tasks · ${g.cfg.goal} right for +1 · powers this round`)}: ${g.cfg.powers.map((k) => POWERS[k].emoji).join(' ')}</p>
      </section>`;
  }

  if (g.step === 'tasks') {
    const t = g.task;
    // Namerno NE pokazujemo ko je odgovorio: to zna samo telefon koji je odgovorio.
    const chips = g.ids.map((id) => {
      const p = P(id);
      const fx = g.effects[id];
      // Ikonica moći je poslednja u čipu i ima ključ: nova sabotaža = nov element = „tres“.
      return `<li class="player-chip ${g.clue === id ? 'cleared' : ''} ${fx ? `sab-hit hit-${fx.power}` : ''}">
        <span class="avatar">${p?.avatar ?? '❔'}</span><span class="name">${esc(p?.name ?? '?')}</span>
        <span class="sab-fx-ico" data-key="${g.clue === id ? 'clue' : fx ? `fx${fx.seq}` : 'ok'}">${g.clue === id ? '😇' : fx ? POWERS[fx.power].emoji : '🙂'}</span></li>`;
    }).join('');
    const a = g.alert;
    // Uzbuna: sirena + crveni blesak preko cele scene (nov element za svaku sabotažu).
    const alert = a
      ? `<div class="sab-alert" data-seq="${a.seq}">${sirenArt()}<span>${a.hush ? `💥 ${L('Neko je upravo sabotiran!', 'Someone just got sabotaged!')}` : `${POWERS[a.power].emoji} ${esc(P(a.target)?.name ?? '?')} ${POWERS[a.power].tv}`}</span>${sirenArt()}<i class="sab-flash"></i></div>`
      : '<div class="sab-alert empty"></div>';
    const clue = g.clue ? `<div class="sab-clue">🔦 ${L('Trag', 'Clue')}: ${P(g.clue)?.avatar ?? ''} <b>${esc(P(g.clue)?.name ?? '?')}</b> ${L('sigurno NIJE saboter', 'is definitely NOT the saboteur')}</div>` : '';
    return `
      <section class="sab-live">
        ${label}
        ${twistLine(g)}
        <p class="sab-q"><span class="muted">${L(`Zadatak ${t.n}/${t.total}`, `Task ${t.n}/${t.total}`)} ·</span> ${KINDS[t.kind].q}</p>
        <div class="sab-slot"><div class="sab-task kind-${t.kind}" data-seq="${t.seq}" data-kind="${t.kind}">${taskView(t)}</div></div>
        <div class="sab-slot"><div class="sab-timer" style="animation-duration:${Math.round(t.ms * ctx.speed)}ms" data-seq="${t.seq}"></div></div>
        <div class="sab-alert-slot">${clue || alert}</div>
        <ul class="player-row">${chips}</ul>
      </section>`;
  }

  if (g.step === 'vote') {
    const voted = Object.keys(g.voted ?? {}).length;
    return `
      <section class="sab-live">
        ${label}
        ${twistLine(g)}
        <div class="vote-hero">${ballotBox(voted)}</div>
        <h1>${g.twist === 'two' ? L('Ko su saboteri?', 'Who are the saboteurs?') : L('Ko je saboter?', 'Who\'s the saboteur?')}</h1>
        <p class="rules">${L('Glasajte na telefonu · glasalo', 'Vote on your phones · voted')}: <b>${voted}/${g.ids.length}</b></p>
        <ul class="player-row">${g.ids.map((id) => `<li class="player-chip ${g.voted?.[id] ? 'cashed' : ''}"><span class="avatar">${P(id)?.avatar}</span><span class="name">${esc(P(id)?.name ?? '?')}</span><span>${g.voted?.[id] ? '✅' : '🤔'}</span></li>`).join('')}</ul>
      </section>`;
  }

  // reveal: prvo glasovi red po red (najviše glasova poslednji), pa saboter(i)
  const r = g.reveal;
  const rows = g.ids
    .map((id) => ({ id, votes: r.tally[id] ?? 0, pts: r.gained[id] ?? 0 }))
    .sort((a, b) => b.votes - a.votes);
  const late = `style="--late:${unmaskAt(rows.length)}ms"`;
  const target = (on) => (on === 'none' ? '🤷' : P(on)?.avatar ?? '');
  const nobody = r.tally.none ?? 0;
  let verdict;
  if (!r.sabs.length) {
    verdict = `
      <div class="sab-unmask"><span class="sab-spy tv">${burstBack('red')}${evilTvArt()}</span></div>
      ${twistBadge(twistOf('none'), true)}`;
  } else {
    const one = r.sabs.length === 1;
    const allCaught = r.sabs.every((s) => r.caught[s]);
    verdict = `
      <div class="sab-unmask ${allCaught ? 'all-caught' : 'got-away'}"><span class="sab-spy">${spot()}${spyArt(allCaught ? 'caught' : 'smug')}${allCaught ? sparks(12) : ''}</span>${r.sabs.map((s) => `<span class="sab-who ${r.caught[s] ? 'is-caught' : ''}"><span class="avatar">${P(s)?.avatar ?? '❔'}</span> ${esc(P(s)?.name ?? '?')}</span>`).join(' ')}</div>
      <h1 class="sab-stamp ${allCaught ? 'caught' : 'escaped'}">${one
        ? (allCaught ? L('UHVAĆEN/A! 🚨', 'CAUGHT! 🚨') : L(`Izvukao/la se! 😎 (+${ESCAPE})`, `Got away with it! 😎 (+${ESCAPE})`))
        : (allCaught ? L('OBA UHVAĆENA! 🚨', 'BOTH CAUGHT! 🚨') : r.sabs.some((s) => r.caught[s]) ? L(`Jedan uhvaćen, drugi se izvukao! (+${ESCAPE})`, `One caught, one got away! (+${ESCAPE})`) : L(`Oba se izvukla! 😎 (+${ESCAPE})`, `Both got away! 😎 (+${ESCAPE})`))}</h1>`;
  }
  return `
    <section class="sab-live sab-reveal ${r.sabs.length && r.sabs.every((s) => r.caught[s]) ? 'quake' : ''}" ${late}>
      ${label}
      <p class="muted">${L('Glasovi…', 'The votes…')}${nobody ? ` · 🤷 ${L('Niko', 'Nobody')}: <b>${nobody}</b>` : ''}</p>
      <ol ${resultsAttrs(rows.length)}>
        ${rows.map((row, i) => `
          <li class="result-row sab-vote-row" style="--i:${i}">
            <span class="place" title="${L('glasova', 'votes')}">${row.votes}×</span>
            <span class="avatar">${P(row.id)?.avatar ?? '❔'}</span>
            <span class="name">${esc(P(row.id)?.name ?? '?')} <span class="sab-late sab-badge" ${late}>${r.sabs.includes(row.id) ? '🕵️' : r.right[row.id] >= r.goal ? `✅ ${r.right[row.id]}/${r.tasks}` : ''}</span></span>
            <span class="muted">${g.votes[row.id] ? `🗳️ → ${target(g.votes[row.id])}` : L('nije glasao/la', 'didn\'t vote')}</span>
            <span class="pts sab-late ${row.pts > 0 ? 'plus' : ''}" ${late}>+${row.pts}</span>
          </li>`).join('')}
      </ol>
      <div class="sab-late sab-verdict ${r.sabs.length ? '' : 'none'}" ${late}>
        ${verdict}
        <p class="muted">${L('Sabotaža u rundi', 'Sabotages this round')}: ${r.uses}</p>
      </div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

export function onPrivate(pc, type, payload) {
  const g = pc.state?.game;
  const { local } = pc;
  const here = g?.id === 'sabotage';
  if (type === 'role') {
    const before = local.role;
    local.role = { key: `${payload.nonce}:${payload.round}`, saboteur: !!payload.saboteur, partner: payload.partner ?? null };
    if (here && (before?.key !== local.role.key || before?.saboteur !== local.role.saboteur)) pc.render();
  }
  if (type === 'sab-ans') {
    local.result = { seq: payload.seq, ok: !!payload.ok };
    if (here) pc.render();
  }
  // Sabotaža stiže privatno žrtvi (u „tajnim sabotažama“ TV ne kaže koga su pogodili).
  if (type === 'sab-fx') {
    local.fxIn = { key: `${payload.nonce}:${payload.round}`, seq: payload.seq, power: payload.power, ms: payload.ms };
    if (here) pc.render();
  }
  // Glavni ekran javlja koliko je sabotaža stvarno prošlo (i koliko još traje punjenje).
  if (type === 'sab-ack' && local.roundKey === `${payload.nonce}:${payload.round}`) {
    local.uses = payload.uses;
    local.coolUntil = performance.now() + (payload.cool ?? 0);
    if (here) pc.render();
    if (payload.cool) setTimeout(() => pc.render(), payload.cool + 30);
  }
}

function amSaboteur(pc) {
  const g = pc.state.game;
  const role = pc.local.role;
  return !!role && role.key === `${g.nonce}:${g.round}` && role.saboteur;
}

// Tajna nije stigla (npr. telefon se osvežio)? Pitaj glavni ekran — ali tek ako ne stigne ni posle 1,5 s
// (obično stigne odmah), i najviše jednom u 2 s.
function mayAsk(pc, key) {
  const { local } = pc;
  const now = performance.now();
  if (local.askKey !== key) { local.askKey = key; local.askFirst = now; local.askedAt = -1e9; setTimeout(() => pc.render(), 1600); return false; }
  if (now - local.askFirst < 1500 || now - local.askedAt < 2000) return false;
  local.askedAt = now;
  return true;
}

function askRole(pc) {
  const g = pc.state.game;
  const key = `${g.nonce}:${g.round}`;
  if (pc.local.role?.key === key || !mayAsk(pc, key)) return;
  pc.send('need-role', { nonce: g.nonce, round: g.round });
}

// Efekat sabotaže na mom telefonu: traje `ms` od trenutka kad je stigao.
function myEffect(pc) {
  const g = pc.state.game;
  const { local } = pc;
  const fx = local.fxIn?.key === `${g.nonce}:${g.round}` ? local.fxIn : null;
  if (fx && local.fxSeq !== fx.seq) {
    local.fxSeq = fx.seq;
    local.fx = { power: fx.power, until: performance.now() + fx.ms };
    local.honey = {};
    navigator.vibrate?.([60, 40, 60, 40, 60]);
    setTimeout(() => pc.render(), fx.ms + 20);
    if (fx.power === 'shuffle' || fx.power === 'swap') {
      clearInterval(local.shuffler);
      local.shuffler = setInterval(() => {
        if (!local.fx || performance.now() > local.fx.until) { clearInterval(local.shuffler); return; }
        if (local.fx.power === 'shuffle') local.order = shuffle([...local.order]);
        else local.swapBy = (local.swapBy ?? 1) + 1;
        pc.render();
      }, local.fx.power === 'shuffle' ? 450 : 900);
    }
  }
  if (local.fx && performance.now() < local.fx.until) return local.fx.power;
  return null;
}

const panelOpen = (local) => local.panelUntil && performance.now() < local.panelUntil;

// Dugme za odgovor: `v` je pravi odgovor (data-v), a `shown` je ono što piše/kako izgleda
// (isto, osim kad je saboter pustio 🔀 lažna dugmad).
function optButton(t, v, shown, honey) {
  const sticky = honey != null ? `<i class="honey-left">🍯${HONEY_TAPS - honey}</i>` : '';
  if (t.btn === 'color') return `<button class="color-btn c-${shown}" data-sab="ans" data-v="${esc(String(v))}" aria-label="${esc(String(shown))}">${sticky}</button>`;
  const text = t.btn === 'arrow' ? DIR_CH[shown] : shown;
  return `<button class="color-btn opt-btn ${t.btn}" data-sab="ans" data-v="${esc(String(v))}">${esc(String(text))}${sticky}</button>`;
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const P = (pid) => pc.state.players.find((p) => p.id === pid);
  const roundKey = `${g.nonce}:${g.round}`;
  if (local.roundKey !== roundKey) {
    local.roundKey = roundKey;
    local.voted = null;
    local.coolUntil = 0;
    local.fx = null;
    local.uses = 0;
    local.panelUntil = 0;
    local.peek = false;
  }
  const twist = g.twist && g.twist !== 'classic' ? twistOf(g.twist) : null;

  if (g.step === 'intro') {
    return `
      <section class="tap-zone intro">
        <div class="huge"><span class="intro-art ia-sab">${spyArt()}</span></div>
        <h2>${meta.name}</h2>
        <p>${meta.rules}</p>
        <p class="muted">${L('Drži telefon tako da ga niko ne vidi 🤫', 'Keep your phone where nobody can see it 🤫')}</p>
      </section>`;
  }

  if (!g.ids.includes(id)) {
    return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Gledaj i sumnjaj', 'Watch and suspect')}</h2><p class="muted">${L('Igraš od sledeće runde', 'You\'re in from next round')}</p>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  }

  if (g.step !== 'reveal') askRole(pc);
  const sab = amSaboteur(pc);
  const hasRole = local.role?.key === roundKey;

  // Uloga: isti neutralan ekran za sve — tekst se vidi samo dok je prst na ekranu.
  if (g.step === 'secret') {
    const peek = local.peek;
    let body = `<div class="huge">👆</div><h2>${L('Drži prst ovde', 'Hold your finger here')}</h2><p class="muted">${L('…da vidiš svoju tajnu ulogu. Pustiš — nestane.', '…to see your secret role. Let go — it disappears.')}</p>`;
    if (peek && !hasRole) body = `<div class="huge">⏳</div><h2>${L('Čekaj…', 'Hold on…')}</h2><p class="muted">&nbsp;</p>`;
    else if (peek && sab) {
      const partner = local.role.partner ? P(local.role.partner) : null;
      body = `<div class="huge sab-role">${spyArt()}</div><h2>${L('Ti si SABOTER', 'You\'re the SABOTEUR')}</h2>
        ${partner ? `<p><b>${L('Tvoj saučesnik', 'Your partner')}: ${partner.avatar} ${esc(partner.name)}</b></p>` : ''}
        <p class="muted">${L('Tapkaj odgovore kao svi. Za moći <b>drži prst na praznom delu</b> ekrana.', 'Tap answers like everyone. For powers, <b>long-press an empty spot</b>.')}</p>`;
    } else if (peek) body = `<div class="huge sab-role">${spyArt('good')}</div><h2>${L('Ti si igrač', 'You\'re a player')}</h2><p class="muted">${L('Rešavaj zadatke i <b>gledaj ko se čudno ponaša</b>.', 'Solve the tasks and <b>watch who\'s acting weird</b>.')}</p>`;
    return `<section class="tap-zone sab-phone secret ${peek ? 'peek' : ''}" data-sab="peek">${twistBadge(twist)}${body}</section>`;
  }

  if (g.step === 'tasks') {
    const t = g.task;
    if (local.taskSeq !== t.seq) {
      local.taskSeq = t.seq;
      local.order = shuffle(t.opts.map((_, i) => i));
      local.answered = null;
      local.honey = {};
    }
    const fx = myEffect(pc);
    const result = local.result?.seq === t.seq ? local.result.ok : null;
    const answer = result ?? local.answered;
    const n = t.opts.length;
    const swap = fx === 'swap' ? (local.swapBy ?? 1) % n || 1 : 0;
    const inner = answer != null
      ? `<div class="sab-done ${answer === true ? 'ok' : answer === false ? 'out' : ''}" style="--since:${since(local, 'sab-done', `${t.seq}:${answer}`)}">
          <div class="huge">${answer === true ? `${sparks(10)}✅` : answer === false ? '❌' : '⏳'}</div>
          <h2>${answer === true ? L('Tačno!', 'Correct!') : answer === false ? L('Pogrešno', 'Wrong') : L('Poslato…', 'Sent…')}</h2>
          <p class="muted">${L('Sledeći zadatak stiže…', 'Next task coming…')}</p>
        </div>`
      : `<div class="sab-grid-wrap">${fx === 'shuffle' ? swirlArt() : ''}<div class="color-grid opts-${n} btn-${t.btn}">
          ${local.order.map((oi, k) => optButton(t, t.opts[oi], t.opts[local.order[(k + swap) % n]], fx === 'honey' ? local.honey?.[oi] ?? 0 : null)).join('')}
        </div>${fx === 'honey' ? honeyArt() : ''}</div>`;
    // Online soba (bez TV-a): sam zadatak, sat, uzbune i ko je pogođen su na telefonu (u sobi sa TV-om to pokazuje TV).
    const online = pc.state.online;
    const clock = since(local, 'sab-task', t.seq);
    const a = g.alert;
    const news = g.clue
      ? `<p class="sab-news clue">🔦 ${L('Trag', 'Clue')}: ${P(g.clue)?.avatar ?? ''} <b>${esc(P(g.clue)?.name ?? '?')}</b> ${L('sigurno NIJE saboter', 'is definitely NOT the saboteur')}</p>`
      : a ? `<p class="sab-news alert" style="--since:${since(local, 'sab-news', a.seq)}">${a.hush ? `💥 ${L('Neko je upravo sabotiran!', 'Someone just got sabotaged!')}` : `${POWERS[a.power].emoji} ${esc(P(a.target)?.name ?? '?')} ${POWERS[a.power].tv}`}</p>`
        : '<p class="sab-news empty">&nbsp;</p>';
    const row = `<ul class="sab-row">${g.ids.map((pid) => {
      const hit = g.effects?.[pid];
      return `<li class="${g.clue === pid ? 'cleared' : hit ? 'hit' : ''}"><span class="avatar">${P(pid)?.avatar ?? '❔'}</span>${g.clue === pid ? '<i>😇</i>' : hit ? `<i>${POWERS[hit.power].emoji}</i>` : ''}</li>`;
    }).join('')}</ul>`;
    return `
      <section class="tap-zone sab-phone tasks fx-${fx ?? 'none'} ${online ? 'solo-screen' : ''}">
        ${twistBadge(twist)}
        <p class="muted">${L('Zadatak', 'Task')} ${t.n}/${t.total}${online ? '' : ` · ${L('gledaj TV', 'watch the TV')} ⬆️`}</p>
        <p class="sab-q-phone">${KINDS[t.kind].q}</p>
        ${online ? `<div class="sab-task sab-stim kind-${t.kind}" style="--since:${clock}">${taskView(t)}</div>
        <div class="sab-timer" style="animation-duration:${Math.round(t.ms * (pc.state.gate?.speed ?? 1))}ms; animation-delay:${clock}"></div>` : ''}
        ${inner}
        ${fx === 'freeze' ? `<div class="freeze-overlay">${frostArt()}<div class="freeze-msg">${iceCubeArt()}<b>${L('Zamrznut/a si!', 'You\'re frozen!')}</b></div></div>` : ''}
        ${fx === 'fog' ? `<div class="fog-overlay" aria-hidden="true">${cloudArt('c1')}${cloudArt('c2')}${cloudArt('c3')}${cloudArt('c4')}</div>` : ''}
        ${online ? `${news}${row}` : ''}
        <p class="fx-note ${fx ? 'on' : ''}">${fx ? `${POWERS[fx].emoji} ${L('Neko te sabotira!', 'Someone\'s sabotaging you!')}` : '&nbsp;'}</p>
      </section>
      ${panelOpen(local) ? renderPanel(pc, sab) : ''}`;
  }

  if (g.step === 'vote') {
    const mine = local.voted;
    if (mine || g.voted?.[id]) {
      return `
        <section class="tap-zone intro vote-sent">
          <div class="vote-hero phone">${ballotBox(1)}<span class="vote-who">${mine === 'none' ? '🤷' : P(mine)?.avatar ?? ''}</span></div>
          <h2>${mine ? `${L('Glas', 'Vote')}: ${mine === 'none' ? L('Niko', 'Nobody') : esc(P(mine)?.name ?? '?')}` : L('Glasao/la si', 'You voted')}</h2>
          <p class="muted">${L('Čekamo ostale…', 'Waiting for the others…')}</p>
          ${reactBar(L('Navijaj:', 'Cheer:'))}
        </section>`;
    }
    return `
      <section class="tap-zone intro bet-zone">
        ${twistBadge(twist)}
        <h2>${g.twist === 'two' ? L('Glasaj za jednog sabotera 🕵️', 'Vote for one saboteur 🕵️') : L('Ko je saboter? 🕵️', 'Who\'s the saboteur? 🕵️')}</h2>
        <div class="throw-grid">
          ${g.ids.filter((pid) => pid !== id).map((pid) => `
            <button class="throw-target" data-sab="vote" data-v="${esc(pid)}">
              <span class="avatar">${P(pid)?.avatar ?? '❔'}</span><span class="name">${esc(P(pid)?.name ?? '?')}</span>
            </button>`).join('')}
          <button class="throw-target nobody" data-sab="vote" data-v="none">
            <span class="avatar">🤷</span><span class="name">${L('Niko', 'Nobody')}</span>
          </button>
        </div>
      </section>`;
  }

  // reveal — telefon kaže rezultat tek kad ga TV otkrije
  const r = g.reveal;
  const pts = r.gained[id] ?? 0;
  const names = r.sabs.map((s) => esc(P(s)?.name ?? '?')).join(' + ');
  let big = '🤷'; let line = ''; let art = '';
  if (!r.sabs.length) { big = g.votes[id] === 'none' ? '🎯' : '🙈'; line = L('Nije bilo sabotera — sve je kvario TV!', 'There was no saboteur — the TV did it all!'); }
  else if (r.sabs.includes(id)) { big = r.caught[id] ? '🚨' : '😎'; art = spyArt(r.caught[id] ? 'caught' : 'smug'); line = r.caught[id] ? L('Provalili su te!', 'They got you!') : L('Izvukao/la si se!', 'You got away with it!'); }
  else if (r.sabs.includes(g.votes[id])) { big = '🎯'; line = L('Pogodio/la si sabotera!', 'You caught the saboteur!'); }
  else line = L(`Saboter: ${names}`, `Saboteur: ${names}`);
  const tasks = r.sabs.includes(id) ? '' : `<p class="muted">${L('Zadaci', 'Tasks')}: ${r.right[id] ?? 0}/${r.tasks} ${(r.right[id] ?? 0) >= r.goal ? '✅ +1' : ''}</p>`;
  // Online soba (bez TV-a): dok „bubanj“ traje, telefon sam pokazuje ko je dobio koliko glasova.
  const nobody = r.tally?.none ?? 0;
  const tally = g.ids.map((pid) => ({ pid, n: r.tally?.[pid] ?? 0 })).filter((x) => x.n).sort((x, y) => y.n - x.n);
  const drum = pc.state.online
    ? `<h2>${L('Glasovi…', 'The votes…')}</h2>
       <p class="sab-tally">${tally.map((x) => `<span>${P(x.pid)?.avatar ?? '❔'} <b>${x.n}×</b></span>`).join('')}${nobody ? `<span>🤷 <b>${nobody}×</b></span>` : ''}${tally.length || nobody ? '' : L('Niko nije glasao', 'Nobody voted')}</p>`
    : `<h2>${L('Gledaj tablu…', 'Watch the board…')}</h2>`;
  return `
    <section class="tap-zone result sab-phone-reveal" style="--late:${unmaskAt(g.ids.length)}ms">
      <div class="sab-drum"><div class="huge">🥁</div>${drum}</div>
      <div class="sab-late-phone">
        <div class="huge ${art ? 'sab-role' : ''}">${art || big}</div>
        <h2>${line}</h2>
        ${tasks}
        <p class="pts-big">+${pts}</p>
      </div>
    </section>`;
}

// Moći (samo saboter) ili poruka „nisi saboter“ — iskoče posle dugog pritiska i same se sklone.
function renderPanel(pc, sab) {
  const g = pc.state.game;
  const { local, id } = pc;
  if (!sab) {
    return `
      <div class="sab-panel">
        <div class="huge sab-role">${spyArt('good')}</div>
        <h2>${L('Nisi saboter', 'You\'re not the saboteur')}</h2>
        <p class="muted">${L('Rešavaj zadatke i pazi ko se čudno ponaša.', 'Solve tasks and watch who acts weird.')}</p>
        <button class="btn" data-sab="close">✖</button>
      </div>`;
  }
  const P = (pid) => pc.state.players.find((p) => p.id === pid);
  const powers = g.cfg.powers;
  if (!powers.includes(local.power)) local.power = powers[0];
  const left = g.cfg.maxUses - (local.uses ?? 0);
  const cooling = local.coolUntil && performance.now() < local.coolUntil;
  const partner = local.role?.partner;
  return `
    <div class="sab-panel powers">
      <p class="muted">🕵️ ${L('Preostalo', 'Left')}: <b>${left}</b>${cooling ? L(' · ⏳ punjenje…', ' · ⏳ recharging…') : ''}</p>
      <div class="power-row">
        ${powers.map((key) => `
          <button class="power ${local.power === key ? 'on' : ''}" data-sab="power" data-v="${esc(key)}">${POWERS[key].emoji}<span>${POWERS[key].name}</span></button>`).join('')}
      </div>
      <div class="throw-grid">
        ${g.ids.filter((pid) => pid !== id && pid !== partner).map((pid) => `
          <button class="throw-target ${cooling || left <= 0 ? 'dim' : ''}" data-sab="target" data-v="${esc(pid)}">
            <span class="avatar">${P(pid)?.avatar ?? '❔'}</span><span class="name">${esc(P(pid)?.name ?? '?')}</span>
          </button>`).join('')}
      </div>
      <button class="btn" data-sab="close">✖</button>
    </div>`;
}

function openPanel(pc, ms = PANEL_MS) {
  const { local } = pc;
  local.panelUntil = performance.now() + ms;
  clearTimeout(local.panelTimer);
  local.panelTimer = setTimeout(() => pc.render(), ms + 20);
  pc.render();
}

export function playerTap(pc, event) {
  const g = pc.state.game;
  if (!g) return;
  const { local } = pc;
  const btn = event?.target?.closest?.('[data-sab]');
  const base = { nonce: g.nonce, round: g.round };
  const what = btn?.dataset.sab;
  const value = btn?.dataset.v;

  // Uloga: vidi se dok je prst na ekranu.
  if (g.step === 'secret') {
    local.peek = true;
    pc.render();
    return;
  }

  if (g.step === 'tasks') {
    const sab = amSaboteur(pc);
    if (what === 'ans' && local.answered == null && !panelOpen(local)) {
      const fx = myEffect(pc);
      if (fx === 'freeze') { navigator.vibrate?.(150); return; }
      // 🍯 Lepljivo: isto dugme treba tapnuti nekoliko puta.
      if (fx === 'honey') {
        const oi = g.task.opts.findIndex((o) => String(o) === value);
        local.honey ??= {};
        local.honey[oi] = (local.honey[oi] ?? 0) + 1;
        if (local.honey[oi] < HONEY_TAPS) { navigator.vibrate?.(20); pc.render(); return; }
      }
      // Naopačke / magla / lažna dugmad: samo izgled je pokvaren, dodir je pošten.
      local.answered = 'sent';
      pc.send('ans', { ...base, seq: g.task.seq, v: value });
      pc.render();
      return;
    }
    if (what === 'close') { local.panelUntil = 0; pc.render(); return; }
    if (what === 'power' && sab) { local.power = value; openPanel(pc); return; }
    if (what === 'target' && sab) {
      if (myEffect(pc) === 'freeze' || (local.uses ?? 0) >= g.cfg.maxUses) { navigator.vibrate?.(150); return; }
      if (local.coolUntil && performance.now() < local.coolUntil) { navigator.vibrate?.(100); return; }
      const cool = g.cfg.cool * (g.speed ?? 1);
      local.coolUntil = performance.now() + cool; // glavni ekran potvrdi (sab-ack) i ispravi brojač
      pc.send('sabotage', { ...base, power: local.power ?? g.cfg.powers[0], target: value });
      navigator.vibrate?.(30);
      local.panelUntil = 0; // moći se odmah sklone — da niko ne vidi preko ramena
      pc.render();
      return;
    }
    // Dug pritisak na prazan deo ekrana: saboteru moći, ostalima „nisi saboter“ (isti pokret za sve).
    if (!btn && !panelOpen(local)) {
      clearTimeout(local.holdTimer);
      local.holdTimer = setTimeout(() => {
        local.holdTimer = null;
        if (pc.state.game?.step !== 'tasks' || myEffect(pc) === 'freeze') return;
        navigator.vibrate?.(25);
        openPanel(pc);
      }, HOLD_MS);
    }
    return;
  }

  if (what === 'vote' && g.step === 'vote' && !local.voted) {
    local.voted = value;
    pc.send('vote', { ...base, on: value });
    pc.render();
  }
}

export function playerRelease(pc) {
  const { local } = pc;
  clearTimeout(local.holdTimer);
  local.holdTimer = null;
  if (local.peek) { local.peek = false; pc.render(); }
}
