// ⚡ Refleks
// Telefon je mračan. U nekom trenutku pozeleni i piše „SAD!“ — ko prvi tapne, nosi poene.
// Usput iskaču lažni signali; ko tapne na njih (ili pre vremena), gubi poen i ispada iz runde.
// Svaka runda je drugačija: broj, vreme i izgled lažnjaka su nasumični (veliki bazen reči i boja),
// a skoro svaka runda ima „preokret“ — drugi pravi znak (druga boja, STOJ!, zadata reč, broj, treći SAD!,
// dva SAD! zaredom, znak koji samo blesne, kiša lažnjaka). Pravi znak runde piše na TV-u i na telefonu.
// Vreme reakcije meri SAM telefon (od trenutka kad je prikazao signal), pa kašnjenje mreže
// ne utiče na rezultat. Na TV-u znak kasni ~0,7 s (tv-late), a zvuk i vibracija na telefonu
// su ISTI za svaku promenu znaka — po zvuku se ne može znati da li je lažnjak.
// Ko je tapnuo i ko je pao je tajna do kraja runde (polja sa „_“ ostaju na glavnom ekranu).
import { esc, shuffle } from '../ui.js';
import { L, byLang } from '../i18n.js';
import { phoneCue, pickTwists, randPick, reactBar, resultsAttrs, revealSound, twistBadge } from './common.js';
import { bits, rays } from '../art/a-fx.js';
import { boltArt, shatterArt, shockArt } from '../art/reflex.js';

export const meta = {
  id: 'reflex',
  get name() { return L('Refleks', 'Reflex'); },
  emoji: '⚡',
  blitz: true,
  get rules() {
    return L(
      'Kad telefon pozeleni i piše <b>SAD!</b> — tapni što brže. Tapneš pre toga ili na lažni signal? <b>−1 poen</b>. Pazi na preokrete: ponekad je pravi znak drugačiji — piše na ekranu.',
      'When your phone turns green and says <b>NOW!</b> — tap as fast as you can. Tap too early or on a fake signal? <b>−1 point</b>. Watch for twists: sometimes the real signal is different — it’s shown on screen.',
    );
  },
};

// 🌀 Preokreti (prvi je klasika).
const POOL = [
  { id: 'classic', weight: 2, emoji: '⚡', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'color', emoji: '🎨', get name() { return L('Druga boja', 'Other colour'); }, get hint() { return L('Pravi znak je u drugoj boji — zeleni SAD! je lažan!', 'The real signal has another colour — green NOW! is a fake!'); } },
  { id: 'third', emoji: '3️⃣', get name() { return L('Treći put', 'Third time'); }, get hint() { return L('Zeleni SAD! blesne 3 puta — tapni tek na TREĆI', 'Green NOW! flashes 3 times — tap only on the THIRD'); } },
  { id: 'reverse', emoji: '🔄', get name() { return L('Obrnuto', 'Reverse'); }, get hint() { return L('Ne tapći zeleno! Tapni na crveno STOJ!', 'Don’t tap the green one! Tap the red STOP!'); } },
  { id: 'word', emoji: '🔤', get name() { return L('Reč', 'Word'); }, get hint() { return L('Tapni samo na zadatu reč — boje lažu', 'Tap only on the given word — the colours lie'); } },
  { id: 'double', emoji: '✌️', get name() { return L('Duplo', 'Double'); }, get hint() { return L('Dva SAD! zaredom — tapni oba, sabira se vreme', 'Two NOW!s in a row — tap both, times add up'); } },
  { id: 'dark', emoji: '🌑', get name() { return L('Mrak', 'Blackout'); }, get hint() { return L('Znak samo blesne — tapni posle, dok je mrak', 'The signal only flashes — tap right after, in the dark'); } },
  { id: 'count', emoji: '🔢', get name() { return L('Brojanje', 'Numbers'); }, get hint() { return L('Iskaču brojevi — tapni samo na zadati broj', 'Numbers pop up — tap only on the given number'); } },
  { id: 'rain', emoji: '🌧️', get name() { return L('Kiša lažnjaka', 'Fake storm'); }, get hint() { return L('Gomila lažnjaka, brzo jedan za drugim', 'Loads of fakes, one right after another'); } },
];
const twistOf = (g) => POOL.find((t) => t.id === g.twist) ?? POOL[0];

const ROUNDS = 5;
const POINTS = [3, 2, 1];
const COLORS = ['orange', 'blue', 'purple', 'pink', 'yellow', 'red', 'cyan', 'brown']; // nikad zeleno za lažnjake
const GO = () => ({ word: L('SAD!', 'NOW!'), color: 'green' });
const STOP = () => ({ word: L('STOJ!', 'STOP!'), color: 'red' });
// Lažne reči: liče na SAD!/NOW! (jedno slovo, znak pitanja, rima) ili su „skoro signal“. Biraju se na jeziku sobe.
const FAKE_WORDS = () => byLang({
  sr: ['SAN!', 'SAT!', 'SAĐ!', 'SAD?', 'SAM!', 'SAV!', 'SAP!', 'ZAD!', 'DAS!', 'SUD!', 'SED!', 'SOD!', 'SADA?', 'SALA!', 'SADE!', 'SAJ!', 'ŠAD!', 'CAD!', 'SAD…', 'SAAD!', 'NAD!', 'RAD!', 'JAD!', 'HAD!', 'GAD!', 'PAD!', 'SAR!', 'SAC!', 'SAKO!', 'SODA!', 'SAĆ!', 'ZAD?',
    'PUŽ!', 'STANI!', 'ČEKAJ!', 'NE!', 'JOŠ NE!', 'HOP!', 'BUM!', 'EVO!', 'SKORO!', 'PAZI!', 'SPREMI…', 'TAP?', 'AJDE?', 'ODMAH?'],
  en: ['NOW?', 'NOW…', 'NO!', 'KNOW!', 'SNOW!', 'MOW!', 'WOW!', 'HOW!', 'COW!', 'BOW!', 'ROW!', 'SOW!', 'TOW!', 'LOW!', 'NEW!', 'NOR!', 'NOD!', 'NOT!', 'OWN!', 'WON!', 'NAW!', 'NOOW!', 'MEOW!', 'VOW!', 'YOW!', 'POW!', 'NOWT!', 'NOM!', 'NUN!', 'NAN!', 'NOVA!', 'WON?',
    'WAIT!', 'NOT YET!', 'HOLD!', 'SOON!', 'ALMOST!', 'NEXT!', 'READY?', 'GO?', 'NOPE!', 'LATER!', 'OOPS!', 'HEY!', 'BOO!', 'TAP?'],
});
// „Reč“: zadata reč runde i njene „skoro iste“ varijante.
const WORDS = () => byLang({
  sr: ['BANANA', 'ŽABA', 'PICA', 'TAKSI', 'LOPTA', 'MAČKA', 'RAKETA', 'PATKA', 'KOKA', 'SIR', 'ŠEŠIR', 'TORTA', 'LAMA', 'PANDA'],
  en: ['BANANA', 'FROG', 'PIZZA', 'TAXI', 'ROCKET', 'DUCK', 'CHEESE', 'PANDA', 'LLAMA', 'TACO', 'MONKEY', 'CAKE', 'GHOST', 'ROBOT'],
});
const LOOKALIKE = { A: 'E', E: 'A', O: 'U', U: 'O', I: 'E', B: 'P', P: 'B', D: 'T', T: 'D', K: 'G', G: 'K', M: 'N', N: 'M', R: 'L', L: 'R', S: 'Z', Z: 'S', C: 'Č', Č: 'Ć' };
function nearMiss(word) {
  const w = [...word];
  const i = Math.floor(Math.random() * w.length);
  const roll = Math.random();
  if (roll < 0.5 && LOOKALIKE[w[i]]) w[i] = LOOKALIKE[w[i]];
  else if (roll < 0.75 && w.length > 3) w.splice(i, 1);
  else if (i < w.length - 1) [w[i], w[i + 1]] = [w[i + 1], w[i]];
  else w.push(w[i]);
  const out = w.join('');
  return out === word ? `${word}?` : out;
}

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const fakeWord = () => ({ word: randPick(FAKE_WORDS()), color: randPick(COLORS) });

// ---------------------------------------------------------------------------
// Plan runde: šta je pravi znak (rule) i vremenska linija znakova (events).
// Vremena su u „igri“ (ctx.after ih skalira), dužina prikaza je nasumična.
// ---------------------------------------------------------------------------
function planRound(round, twist) {
  const ev = [];
  let t = twist === 'classic' ? 0 : 1800; // preokret: malo vremena da se pročita natpis
  const fake = (look, show = rand(550, 1000), gap = rand(900, 2400)) => {
    t += gap;
    ev.push({ at: t, kind: 'fake', look });
    t += show;
    ev.push({ at: t, kind: 'wait' });
  };
  const go = (look, gap = rand(1000, 3600)) => { t += gap; ev.push({ at: t, kind: 'go', look }); };
  // Broj lažnjaka raste sa rundom, ali uz nasumično odstupanje (nekad nijedan, nekad tri).
  const fakeCount = () => Math.max(0, Math.min(3, [0, 1, 1, 2, 2][round - 1] + randInt(-1, 1)));
  let rule = { ...GO() };

  if (twist === 'color') {
    rule = { word: GO().word, color: randPick(COLORS.filter((c) => c !== 'yellow')) };
    const list = shuffle([GO(), ...Array.from({ length: randInt(0, 2) }, () => (Math.random() < 0.5 ? fakeWord() : { word: GO().word, color: randPick(COLORS.filter((c) => c !== rule.color)) }))]);
    for (const look of list) fake(look);
    go(rule);
  } else if (twist === 'third') {
    const n = randInt(0, 2); // pre trećeg SAD! može da upadne i običan lažnjak
    const extras = Array.from({ length: n }, () => Math.floor(Math.random() * 3));
    for (let k = 1; k <= 2; k++) {
      for (const at of extras) if (at === k - 1) fake(fakeWord());
      fake({ ...GO(), nth: k }, rand(500, 800));
    }
    if (extras.includes(2)) fake(fakeWord());
    go(GO(), rand(900, 2600));
    rule.nth = 3;
  } else if (twist === 'reverse') {
    rule = STOP();
    const list = shuffle([GO(), ...Array.from({ length: randInt(0, 2) }, () => (Math.random() < 0.6 ? fakeWord() : GO()))]);
    for (const look of list) fake(look);
    go(rule);
  } else if (twist === 'word') {
    const pool = WORDS();
    const word = randPick(pool);
    rule = { word, color: 'any' };
    const list = shuffle([
      { word: nearMiss(word), color: randPick([...COLORS, 'green']) },
      ...Array.from({ length: randInt(1, 2) }, () => (Math.random() < 0.5
        ? { word: nearMiss(word), color: randPick([...COLORS, 'green']) }
        : { word: randPick(pool.filter((w) => w !== word)), color: randPick([...COLORS, 'green']) })),
      ...(Math.random() < 0.6 ? [GO()] : []),
    ]);
    for (const look of list) fake(look);
    go({ word, color: randPick([...COLORS, 'green']) });
  } else if (twist === 'double') {
    for (let k = 0; k < fakeCount() - 1; k++) fake(fakeWord());
    go(GO());
    // Drugi SAD! posle kratkog mraka (ponekad uz lažnjak između).
    t += rand(900, 1500);
    ev.push({ at: t, kind: 'wait' });
    if (Math.random() < 0.4) fake(fakeWord(), rand(450, 750), rand(500, 900));
    go(GO(), rand(600, 1800));
    rule.need = 2;
  } else if (twist === 'dark') {
    const flash = randInt(220, 380);
    for (let k = 0; k < fakeCount(); k++) fake({ ...fakeWord(), flash }, flash + 200);
    go({ ...GO(), flash });
    rule.flash = flash;
  } else if (twist === 'count') {
    const digit = randInt(1, 9);
    rule = { word: String(digit), color: 'any', digit };
    const others = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => d !== digit));
    const before = randInt(2, 6);
    t += rand(400, 1200);
    for (let k = 0; k < before; k++) fake({ word: String(others[k % others.length]), color: randPick(COLORS) }, rand(550, 800), rand(150, 450));
    go({ word: String(digit), color: randPick(COLORS) }, rand(150, 450));
  } else if (twist === 'rain') {
    const n = randInt(4, 7);
    for (let k = 0; k < n; k++) fake(Math.random() < 0.15 ? { word: L('STOJ!', 'STOP!'), color: 'green' } : fakeWord(), rand(350, 650), rand(300, 900));
    go(GO(), rand(600, 2200));
  } else {
    // Klasika: lažnjaci nasumično; od 3. runde ponekad i „zelena zamka“ (STOJ! na zelenom) ili SAD! u pogrešnoj boji.
    const list = Array.from({ length: fakeCount() }, fakeWord);
    if (round >= 3 && Math.random() < 0.45) list.splice(randInt(0, list.length), 0, Math.random() < 0.5 ? { word: L('STOJ!', 'STOP!'), color: 'green' } : { word: GO().word, color: randPick(COLORS) });
    for (const look of list) fake(look);
    go(GO());
  }
  return { rule, events: ev };
}

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------


export function start(ctx) {
  ctx.state.game = {
    id: 'reflex',
    nonce: Math.random().toString(36).slice(2, 7),
    round: 0,
    rounds: ROUNDS,
    step: 'intro',
    twist: 'classic',
    rule: null,
    signal: null,
    last: null, // poslednji pravi/lažni znak (TV ga gasi sa zakašnjenjem)
    seq: 0,
    ids: [],
    _twists: pickTwists('reflex', POOL, ROUNDS).map((t) => t.id),
    _taps: {},
    _out: {},
    _sigs: {},
    result: [],
  };
  ctx.broadcast();
  ctx.after(5000, () => nextRound(ctx));
}

// Korak igre je „live“ cele runde (da se scena na TV-u ne pravi iznova pri svakom znaku);
// koji je znak trenutno — piše u g.signal.
function setSignal(ctx, kind, look = {}) {
  const g = ctx.state.game;
  g.seq += 1;
  g.signal = { kind, seq: g.seq, ...look };
  // Domaćin pamti svaki znak runde: tap se boduje po znaku koji je telefon VIDEO (seq), ne po trenutnom.
  g._sigs[g.seq] = { kind, at: performance.now(), word: look.nth ? `${look.word} ${look.nth}.` : look.word };
  if (kind !== 'wait') g.last = g.signal;
  g.step = 'live';
  // Isti neutralni „blip“ za svaki znak (i lažni i pravi): zvuk ne sme da oda lažnjak.
  // TV ga pušta sa zakašnjenjem; telefon ga pušta sam kad iscrta znak (phoneCue).
  if (kind !== 'wait') ctx.sound('blip', { tvLate: true, freq: CUE_FREQ });
  ctx.broadcast();
}
const CUE_FREQ = 880;
const SHOW_GO_MS = 1100; // stvarno vreme koliko SAD! najmanje stoji (TV ga pokaže tek posle 0,7 s)
const need = (g) => g.rule?.need ?? 1;
const MIN_MS = 80; // brže od ovoga niko ne reaguje — manje vreme sa telefona se ne prihvata

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  g._taps = {};
  g._out = {};
  g._sigs = {};
  g.result = [];
  g.last = null;
  g.twist = g._twists[g.round - 1] ?? 'classic';
  const plan = planRound(g.round, g.twist);
  g.rule = plan.rule;
  g.gos = 0;
  g.ids = ctx.activePlayers().map((p) => p.id);
  setSignal(ctx, 'wait');

  // Vremenska linija runde: (pauza → lažni signal → mrak) × N → SAD! (×2 u „Duplo“)
  const round = g.round;
  for (const e of plan.events) {
    ctx.after(e.at, () => {
      if (g.round !== round || g.step !== 'live') return;
      if (e.kind === 'go') {
        g.gos += 1;
        g._goAt = performance.now();
        setSignal(ctx, 'go', e.look);
        if (g.gos >= need(g)) ctx.after(3000, () => endRound(ctx, round));
      } else setSignal(ctx, e.kind, e.look);
    });
  }
}

// Šta je ovaj igrač već uradio u rundi (samo njemu — npr. posle osvežene stranice).
const mineOf = (g, id) => (Object.hasOwn(g._out, id) ? { out: g._out[id] } : Object.hasOwn(g._taps, id) ? { hits: g._taps[id].map((h) => h.ms), seqs: g._taps[id].map((h) => h.seq) } : null);
const finished = (g, id) => Object.hasOwn(g._out, id) || (g._taps[id]?.length ?? 0) >= need(g);

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!['tap', 'ask'].includes(type) || !g || payload?.nonce !== g.nonce || payload.round !== g.round) return;
  if (g.step !== 'live' || !g.ids.includes(from)) return;
  const known = mineOf(g, from);
  if (type === 'ask' || finished(g, from)) {
    if (known) ctx.sendTo(from, 'mine', { nonce: g.nonce, round: g.round, ...known });
    return;
  }

  const kind = g.signal?.kind;
  // Znak koji je telefon video (stari klijent bez seq → trenutni znak).
  const seq = Object.hasOwn(g._sigs, payload.seq) ? Number(payload.seq) : g.signal?.seq;
  const seen = g._sigs[seq];
  if (payload.saw === 'go' && seen?.kind === 'go') {
    const hits = g._taps[from] ?? [];
    if (hits.some((h) => h.seq === seq)) return; // isti znak dvaput — ne računa se
    // Provera vremena sa telefona: ne brže od ljudskog refleksa, ne duže nego što je znak stvarno stajao.
    const upTo = performance.now() - seen.at + 1000;
    const ms = Math.round(Math.min(upTo, Math.max(MIN_MS, Number(payload.ms) || 0)));
    g._taps[from] = [...hits, { seq, ms }];
  } else {
    // Telefon je video lažnjak — ili je tapnuo baš kad se znak menjao: važi ono što je video.
    // Na TV ide samo reč koju je domaćin stvarno pokazao.
    const word = payload.saw === 'fake' && seen?.kind === 'fake' ? String(seen.word || '').slice(0, 16) : '';
    g._out[from] = word || 'prerano';
    // Bez zvuka i bez oznake na tabli — to bi odalo da je neko pao.
  }

  if (g.ids.every((id) => finished(g, id)) && g.gos >= need(g)) {
    // Svi su tapnuli (ili ispali pre signala) — nema potrebe da čekamo.
    // Ali SAD! ostaje bar sekund, da se vidi i na TV-u (gde kasni 0,7 s).
    ctx.clearTimers();
    const shown = kind === 'go' ? performance.now() - g._goAt : Infinity;
    if (shown >= SHOW_GO_MS) endRound(ctx, g.round);
    else ctx.after((SHOW_GO_MS - shown) / ctx.speed, () => endRound(ctx, g.round));
  } else if (g.ids.every((id) => Object.hasOwn(g._out, id))) {
    // Svi su pali pre SAD! — runda je gotova.
    ctx.clearTimers();
    ctx.after(900, () => endRound(ctx, g.round));
  }
}

function endRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step === 'result') return;
  ctx.clearTimers();

  const full = Object.entries(g._taps).filter(([id, hits]) => hits.length >= need(g) && !(Object.hasOwn(g._out, id)))
    .map(([id, hits]) => [id, hits.reduce((s, h) => s + h.ms, 0), hits.map((h) => h.ms)])
    .sort((a, b) => a[1] - b[1]);
  const result = full.map(([id, ms, parts], i) => ({ id, ms, parts: parts.length > 1 ? parts : undefined, pts: POINTS[i] ?? 0 }));
  for (const id of g.ids) if (!result.some((r) => r.id === id) && !(Object.hasOwn(g._out, id))) result.push({ id, miss: true, half: !!g._taps[id]?.length, pts: 0 });
  for (const [id, word] of Object.entries(g._out)) result.push({ id, out: word, pts: -1 });

  for (const r of result) {
    const p = ctx.player(r.id);
    if (p) p.score += r.pts;
  }
  g.result = result;
  g.step = 'result';
  g.signal = null;
  g.last = null;
  ctx.broadcast();
  revealSound(ctx, result.length);
  ctx.after(4500 + result.length * 250, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Mali uzorak pravog znaka runde („Tapni na: [SAD!]“) — na TV-u i na telefonu.
function ruleChip(g) {
  const r = g.rule ?? GO();
  const chip = (look) => `<span class="sig-chip color-${look.color === 'any' ? 'any' : look.color}">${esc(look.word)}</span>`;
  if (g.twist === 'third') return `${L('3.', '3rd')} ${chip(r)}`;
  if (g.twist === 'double') return `${chip(r)} + ${chip(r)}`;
  if (g.twist === 'dark') return `${chip(r)} <small>${L('(samo blesne)', '(just a flash)')}</small>`;
  if (g.twist === 'word' || g.twist === 'count') return `${chip(r)} <small>${L('(bilo koje boje)', '(any colour)')}</small>`;
  return chip(r);
}
const ruleLine = (g) => `<p class="reflex-rule">${L('Tapni na', 'Tap on')}: ${ruleChip(g)}</p>`;

// Šta je igrač uradio u rundi: red u rezultatima na TV-u i opis u spisku „posle runde“ na telefonu.
const whatOf = (r) => (r.out
  ? { cls: 'bad', text: `🙈 ${r.out === 'prerano' ? L('prerano', 'too early') : L(`pao/la na „${esc(r.out)}“`, `fell for “${esc(r.out)}”`)}` }
  : r.miss ? { cls: 'muted', text: `💤 ${r.half ? L('samo jedan tap', 'only one tap') : L('nije tapnuo/la', 'no tap')}` }
    : { cls: 'ms', text: `${r.parts ? `${r.parts.join(' + ')} = ` : ''}${r.ms} ms` });
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  const r = g.result?.find((x) => x.id === p.id);
  return r ? whatOf(r).text : '';
}

export function renderHost(ctx) {
  const { state } = ctx;
  const g = state.game;

  if (g.step === 'intro') {
    return `
      <section class="game-intro">
        <div class="huge">${boltArt({ face: true })}</div>
        <h1>${meta.name}</h1>
        <p class="rules">${meta.rules}</p>
        <p class="muted">${L(`Gledaj u svoj telefon · ${g.rounds} rundi · lažnjaci su svaki put drugačiji 😈`, `Watch your phone · ${g.rounds} rounds · the fakes are different every time 😈`)}</p>
      </section>`;
  }

  const roundLabel = `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;

  if (g.step === 'result') {
    const rows = g.result.map((r, i) => {
      const p = ctx.player(r.id);
      const w = whatOf(r);
      const what = `<span class="${w.cls}">${w.text}</span>`;
      const pts = r.pts > 0 ? `+${r.pts}` : String(r.pts);
      return `
        <li class="result-row ${r.out ? 'is-out' : ''}" style="--i:${i}">
          <span class="place">${r.ms != null ? i + 1 : '–'}</span>
          <span class="avatar">${p?.avatar ?? '❔'}</span>
          <span class="name">${esc(p?.name ?? '?')}</span>
          ${what}
          <span class="pts ${r.pts > 0 ? 'plus' : r.pts < 0 ? 'minus' : ''}">${pts}</span>
        </li>`;
    }).join('');
    return `
      <section class="game-result reflex-result ${g.result[0]?.ms != null ? 'strike' : ''}" style="--rows:${g.result.length}">
        ${roundLabel}
        <ol ${resultsAttrs(g.result.length)}>${rows}${g.result[0]?.ms != null ? `<li class="rfx-strike" aria-hidden="true"><i class="rfx-bolt ink"></i><i class="rfx-bolt"></i>${bits(8, { cls: 'rfx-sparks', arc: 200, from: -90, near: 1.5, far: 3.4 })}</li>` : ''}</ol>
        ${shameLine(ctx, g)}
        ${renderScoreboard(state)}
      </section>`;
  }

  const sig = g.signal ?? { kind: 'wait' };
  const chips = g.ids.map((id) => {
    const p = ctx.player(id);
    // Dok runda traje ne vidi se ko je tapnuo ni ko je pao — da se niko ne ravna po drugima.
    return `<li class="player-chip"><span class="avatar">${p?.avatar}</span><span class="name">${esc(p?.name)}</span><span>⏳</span></li>`;
  }).join('');

  return `
    <section class="game-live">
      ${roundLabel}
      ${twistBadge(twistOf(g), true)}
      ${ruleLine(g)}
      ${signalStack(sig, g.last,
    // Svaki znak (i lažni i pravi) uleti ISTO: tresne uz zrake udara — po animaciji se ne može znati koji je pravi.
    (s) => `<div class="signal signal-${s.kind} color-${s.color ?? 'none'} slam ${s.flash ? 'blinky' : ''}" ${s.flash ? `style="--flash:${s.flash}ms"` : ''}>${rays(14, 'sig-rays')}<span class="sig-word">${esc(s.word)}</span></div>`,
    '<div class="signal signal-wait color-none"><span class="sig-dots" aria-label="…"><i></i><i></i><i></i></span></div>')}
      <ul class="player-row">${chips}</ul>
    </section>`;
}

// Znak na TV-u: ispod je „mrak“, a preko njega poslednji pravi/lažni znak.
// Na pravom TV-u znak se pojavi ~0,7 s kasnije (tv-late) i isto toliko kasnije nestane (tv-gone),
// da telefon uvek bude prvi. Na tabli online sobe (board-body) nema kašnjenja.
export function signalStack(sig, last, draw, base) {
  const shown = sig.kind !== 'wait' ? sig : last;
  const top = shown ? `<div class="sig-layer ${sig.kind === 'wait' ? 'tv-gone' : ''}" data-seq="${shown.seq}"><div class="tv-late">${draw(shown)}</div></div>` : '';
  return `<div class="sig-stack">${base}${top}</div>`;
}

// „🙈 Mika je pao/la na PUŽ!“ — ko je pao na koju zamku (smešniji deo rezultata).
function shameLine(ctx, g) {
  const fell = g.result.filter((r) => r.out);
  if (!fell.length) return '';
  const lines = fell.map((r) => {
    const p = ctx.player(r.id);
    const who = `${p?.avatar ?? ''} <b>${esc(p?.name ?? '?')}</b>`;
    return r.out === 'prerano'
      ? L(`🙈 ${who} je tapnuo/la u mraku!`, `🙈 ${who} tapped in the dark!`)
      : L(`🙈 ${who} je pao/la na <span class="fake-word">${esc(r.out)}</span>`, `🙈 ${who} fell for <span class="fake-word">${esc(r.out)}</span>`);
  });
  // Sa mnogo igrača: najviše tri reda (lažnjaci pre „preranih“), ostali samo brojem.
  const fakesFirst = lines.map((l, i) => ({ l, early: fell[i].out === 'prerano' })).sort((x, y) => x.early - y.early).map((x) => x.l);
  const more = fakesFirst.length - 3;
  return `<div class="shame" style="--n:${g.result.length}">${fakesFirst.slice(0, 3).map((l) => `<p>${l}</p>`).join('')}${more > 0 ? `<p class="muted">${L(`…i još ${more} 🙈`, `…and ${more} more 🙈`)}</p>` : ''}</div>`;
}

function renderScoreboard(state) {
  const ranked = [...state.players].sort((a, b) => b.score - a.score);
  return `
    <div class="scoreboard">
      ${ranked.map((p) => `<span class="score-chip">${p.avatar} ${esc(p.name)} <b>${p.score}</b></span>`).join('')}
    </div>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) { local.key = key; local.mine = null; local.hits = []; local.hitSeqs = []; local.asked = false; local.tapXY = null; }

  if (g.step === 'intro') {
    return `
      <section class="tap-zone intro">
        <div class="huge">${boltArt({ face: true })}</div>
        <h2>${meta.name}</h2>
        <p>${meta.rules}</p>
        <p class="muted">${L('Ceo ekran je dugme. Spremi palac!', 'The whole screen is a button. Thumbs ready!')}</p>
      </section>`;
  }

  if (g.step === 'result') {
    const r = g.result.find((x) => x.id === id);
    const place = g.result.filter((x) => x.ms != null).findIndex((x) => x.id === id) + 1;
    let big = '💤'; let line = r?.half ? L('Samo jedan tap', 'Only one tap') : L('Nisi tapnuo/la', 'You didn’t tap');
    if (r?.out) { big = '🙈'; line = r.out === 'prerano' ? L('Prerano!', 'Too early!') : L(`Pao/la si na „${esc(r.out)}“`, `You fell for “${esc(r.out)}”`); }
    else if (r?.ms != null) { big = ['🥇', '🥈', '🥉'][place - 1] ?? '👍'; line = `${r.ms} ms`; }
    const pts = r ? (r.pts > 0 ? `+${r.pts}` : String(r.pts)) : '0';
    return `
      <section class="tap-zone result">
        <div class="huge ${place === 1 ? 'rfx-first' : ''}">${big}${place === 1 ? boltArt({ cls: 'strike' }) : ''}</div>
        <h2>${line}</h2>
        <p class="pts-big">${pts} ${Math.abs(r?.pts ?? 0) === 1 ? L('poen', 'point') : L('poena', 'points')}</p>
      </section>`;
  }

  if (!g.ids.includes(id)) {
    return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', 'You play from next round')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  }

  // Ko je tapnuo je tajna (ne stiže u stanju) — telefon to pamti sam; posle osvežavanja pita glavni ekran.
  if (!local.mine && !local.hits.length && !local.asked) {
    local.asked = true;
    pc.send('ask', { nonce: g.nonce, round: g.round });
  }
  const mine = local.mine;
  if (mine?.out) {
    return `
      <section class="tap-zone done out">
        ${shatterArt(local.tapXY)}
        <div class="huge">🙈</div>
        <h2>${mine.out === 'prerano' ? L('Prerano!', 'Too early!') : L(`Pao/la si na „${esc(mine.out)}“!`, `You fell for “${esc(mine.out)}”!`)}</h2>
        <p>${L('−1 poen. Pssst — ne odaj ostalima 🤫', '−1 point. Shhh — don’t tell the others 🤫')}</p>
      </section>`;
  }
  if (local.hits.length >= need(g)) {
    return `
      <section class="tap-zone done ok">
        ${shockArt(local.tapXY)}
        <div class="huge">✅</div>
        <h2>${local.hits.length > 1 ? `${local.hits.join(' + ')} ms` : `${local.hits[0]} ms`}</h2>
        <p>${L('Čekamo ostale…', 'Waiting for the others…')}</p>
      </section>`;
  }

  const sig = g.signal ?? { kind: 'wait' };
  if (sig.kind !== 'wait' && local.cueSeq !== sig.seq) {
    local.cueSeq = sig.seq;
    local.cueAt = performance.now();
    // Isti zvuk i ista vibracija za SVAKI znak — i za lažni i za pravi.
    phoneCue(pc, `${key}:${sig.seq}`, 'blip', { freq: CUE_FREQ });
    navigator.vibrate?.(40);
    if (sig.kind === 'go') {
      // Merimo od trenutka kad se znak zaista iscrta.
      local.goSeq = sig.seq;
      local.goAt = performance.now();
      requestAnimationFrame(() => { local.goAt = performance.now(); });
    }
  }
  // „Mrak“: znak se vidi samo `flash` ms, pa ga prekrije mrak (CSS) — tap i dalje važi.
  const cover = sig.flash && sig.kind !== 'wait' ? `<div class="blink-cover" style="--flash:${sig.flash}ms; --since:${Math.round((local.cueAt ?? performance.now()) - performance.now())}ms"></div>` : '';
  const halfDone = local.hits.length ? `<p class="reflex-half">✅ 1/2 — ${L('još jedan!', 'one more!')}</p>` : '';
  return `
    <section class="tap-zone signal-${sig.kind} color-${sig.color ?? 'none'}">
      ${sig.kind === 'wait' ? '' : rays(12, 'tap-rays')}
      <div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>
      ${g.twist !== 'classic' ? `<div class="reflex-top">${twistBadge(twistOf(g))}</div>` : ''}
      ${sig.kind === 'wait' ? ruleLine(g) : ''}
      <div class="tap-word">${sig.kind === 'wait' ? L('Čekaj…', 'Wait…') : esc(sig.word)}</div>
      ${halfDone}
      ${cover}
    </section>`;
}

export function onPrivate(pc, type, payload) {
  const g = pc.state?.game;
  if (type !== 'mine' || !g || g.id !== 'reflex' || payload?.nonce !== g.nonce || payload.round !== g.round) return;
  if (payload.out) pc.local.mine = { out: payload.out };
  else if (payload.hits?.length > pc.local.hits.length) { pc.local.hits = payload.hits; pc.local.hitSeqs = payload.seqs ?? []; }
  pc.render();
}

export function playerTap(pc, event) {
  const g = pc.state.game;
  if (!g || g.step !== 'live') return;
  const { local, id } = pc;
  if (local.mine || local.hits.length >= need(g)) return;
  if (!g.ids.includes(id)) return; // ušao usred runde — igra od sledeće
  // Gde je prst — odatle kreće talas (ili pukotina, ako je prerano).
  local.tapXY = event?.clientX != null ? [Math.round(event.clientX), Math.round(event.clientY)] : null;

  const saw = g.signal?.kind ?? 'wait';
  const payload = { nonce: g.nonce, round: g.round, saw, seq: g.signal?.seq };
  if (saw === 'go' && local.goSeq === g.signal.seq) {
    if (local.hitSeqs.includes(g.signal.seq)) return; // već tapnut ovaj znak („Duplo“: čekaj drugi)
    payload.ms = Math.round(performance.now() - local.goAt);
    local.hits = [...local.hits, payload.ms];
    local.hitSeqs = [...local.hitSeqs, g.signal.seq];
    navigator.vibrate?.(20);
  } else {
    if (saw === 'go') payload.saw = 'wait'; // znak još nije iscrtan
    // „Treći put“: lažni SAD! nosi redni broj, da se na TV-u vidi na koji je pao.
    const word = g.signal?.nth ? `${g.signal.word} ${g.signal.nth}.` : g.signal?.word;
    if (saw === 'fake') payload.word = word;
    local.mine = { out: saw === 'fake' ? word : 'prerano' };
    navigator.vibrate?.([80, 40, 80]);
  }
  pc.send('tap', payload);
  pc.render();
}

// 🏅 Lični rekord (stats.js): najbrža pojedinačna reakcija u ovoj rundi.
export function record(g, id) {
  if (g?.step !== 'result') return null;
  const r = g.result?.find((x) => x.id === id);
  if (r?.ms == null) return null;
  return { id: 'reflex', v: Math.min(...(r.parts ?? [r.ms])), low: true };
}

// 🤖 Robot („Probaj sam“): na pravi znak tapne za 260–620 ms; retko nasedne na lažnjak.
export function bot(ctx, id, act) {
  const g = ctx.state.game;
  if (g?.step !== 'live' || !g.ids.includes(id) || !g.signal) return;
  const { kind, seq } = g.signal;
  const round = g.round;
  const tap = (saw, ms) => onMessage(ctx, id, 'tap', { nonce: g.nonce, round, seq, saw, ms });
  if (kind === 'go') {
    const ms = Math.round(260 + Math.random() * 360);
    act(`r${round}:s${seq}`, ms, () => tap('go', ms));
  } else if (kind === 'fake' && Math.random() < 0.08) {
    act(`r${round}:s${seq}`, 350, () => tap('fake', 350));
  }
}
