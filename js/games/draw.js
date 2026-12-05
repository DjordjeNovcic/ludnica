// 🎨 Nacrtaj!
// Jedan igrač dobije tajnu reč i crta prstom na telefonu; crtež se uživo vidi na TV-u
// (i na telefonima ostalih). Ostali pogađaju kucanjem. Prvi +3, drugi +2, ostali +1,
// a crtač +1 za svakog ko pogodi (najviše +3). Svako crta jednom; sa više igrača runda je kraća.
// Negde oko pola vremena stiže pomoć (jedno nasumično slovo i dužina reči). Pogađanje „skoro tačno“
// se na TV-u ne ispisuje (odalo bi reč) — piše samo „🔥 blizu!“.
// Raznolikost: reč je laka ★ / srednja ★★ / teška ★★★ (teža = više poena), vreme crtanja i trenutak
// pomoći su nasumični, a svaka runda može imati „preokret“ (jedan potez, bez boja, naslepo, blic…).
import { esc, shuffle } from '../ui.js';
import { P, editDistance, intro, introPhone, normalize, pickFresh, pickTwists, randStep, reactBar, sameAnswer, startTimer, stopTimer, takeDraft, textForm, timerPhone, twistBadge } from './common.js';
import { sparks, stamp, starPts } from '../art/bfx.js';
import { paletteArt, pencilArt, tapes } from '../art/draw.js';
import { L, getLang } from '../i18n.js';

export const meta = {
  id: 'draw',
  get name() { return L('Nacrtaj!', 'Draw It!'); },
  emoji: '🎨',
  min: 3,
  get rules() { return L('Jedan crta tajnu reč prstom, ostali pogađaju kucanjem. Prvi koji pogodi <b>+3</b>, drugi <b>+2</b>, ostali <b>+1</b> — crtač <b>+1</b> za svakog ko pogodi (do +3). Teže reči ★★★ donose više.', 'One player draws a secret word with their finger, the rest type their guesses. First to guess <b>+3</b>, second <b>+2</b>, others <b>+1</b> — the artist gets <b>+1</b> for everyone who guesses (up to +3). Harder words ★★★ pay more.'); },
};

// Crtež umesto emotikona na uvodnom ekranu (TV i telefon).
const hero = () => ({ ...meta, emoji: `<span class="intro-art ia-draw">${paletteArt()}</span>` });

const REVEAL_MS = 6000;
const DRAWER_CAP = 3;
// Vreme za crtež: svako crta jednom, a cela igra da stane u ~5 minuta (najmanje 40 s po crtežu).
const drawMs = (n) => Math.max(40, Math.min(75, Math.floor((300 / n - 6) / 5) * 5)) * 1000;
const COLORS = ['#111111', '#e53935', '#1e63e9', '#1fae4e', '#f97316', '#9333ea', '#ffffff'];
// Reči po težini: ★ laka (predmet), ★★ srednja, ★★★ teška (radnja, pojam, mesto, lik).
const WORDS = {
  sr: {
    easy: [
      'kuća', 'sunce', 'mačka', 'pas', 'auto', 'drvo', 'cvet', 'riba', 'avion', 'brod', 'lopta', 'sat',
      'jabuka', 'banana', 'srce', 'zvezda', 'mesec', 'oblak', 'kruna', 'šešir', 'cipela', 'čaša', 'flaša', 'stolica',
      'krevet', 'lampa', 'knjiga', 'olovka', 'zub', 'oko', 'nos', 'pica', 'sladoled', 'torta', 'jaje', 'pečurka',
      'slon', 'zec', 'pčela', 'pauk', 'leptir', 'robot', 'raketa', 'duh', 'sneško', 'jelka', 'poklon', 'duga',
      'kišobran', 'ključ', 'voz', 'makaze', 'naočare', 'zmija', 'kapa', 'balon', 'kolač', 'dugme', 'mač', 'vrata',
    ],
    medium: [
      'gitara', 'telefon', 'bicikl', 'most', 'planina', 'kornjača', 'žirafa', 'dinosaurus', 'gusar', 'zamak',
      'vulkan', 'kamera', 'sidro', 'hobotnica', 'pingvin', 'sendvič', 'šator', 'ljuljaška', 'merdevine', 'sveća',
      'zmaj', 'sirena', 'vanzemaljac', 'kauboj', 'frižider', 'usisivač', 'kompas', 'ostrvo', 'svetionik', 'tobogan',
      'helikopter', 'podmornica', 'kengur', 'krokodil', 'sova', 'jež', 'puž', 'kaktus', 'palma', 'harmonika',
      'bubanj', 'mikrofon', 'kofer', 'padobran', 'vatromet', 'iglo', 'piramida', 'mumija', 'veštica', 'skejtbord',
    ],
    hard: [
      'astronaut', 'žurka', 'svadba', 'rođendan', 'zemljotres', 'odmor', 'saobraćajna gužva', 'hrkanje', 'kijanje', 'ljubomora',
      'magla', 'selfi', 'pecanje', 'skijanje', 'ronjenje', 'žongliranje', 'tornado', 'superheroj', 'vampir', 'roštilj',
      'bioskop', 'pijaca', 'zoološki vrt', 'pozorište', 'bolnica', 'lift', 'pokretne stepenice', 'tetovaža', 'mehur od sapunice', 'Ajfelova kula',
      'Kip slobode', 'Deda Mraz', 'Pepeljuga', 'gravitacija', 'eho', 'senka', 'domaći zadatak', 'ponedeljak', 'štucanje', 'šišanje',
    ],
  },
  en: {
    easy: [
      'house', 'sun', 'cat', 'dog', 'car', 'tree', 'flower', 'fish', 'plane', 'boat', 'ball', 'clock',
      'apple', 'banana', 'heart', 'star', 'moon', 'cloud', 'crown', 'hat', 'shoe', 'glass', 'bottle', 'chair',
      'bed', 'lamp', 'book', 'pencil', 'tooth', 'eye', 'nose', 'pizza', 'cake', 'egg', 'mushroom', 'rabbit',
      'bee', 'spider', 'butterfly', 'robot', 'rocket', 'ghost', 'snowman', 'present', 'rainbow', 'snake',
      'kite', 'candle', 'balloon', 'umbrella', 'key', 'train', 'scissors', 'glasses', 'sword', 'cookie', 'button', 'spoon', 'door', 'cup',
    ],
    medium: [
      'guitar', 'phone', 'bicycle', 'bridge', 'mountain', 'turtle', 'giraffe', 'elephant', 'dinosaur', 'pirate',
      'castle', 'volcano', 'camera', 'anchor', 'octopus', 'penguin', 'sandwich', 'tent', 'swing', 'ladder',
      'dragon', 'mermaid', 'alien', 'cowboy', 'fridge', 'vacuum cleaner', 'compass', 'island', 'lighthouse', 'slide',
      'helicopter', 'submarine', 'kangaroo', 'crocodile', 'owl', 'hedgehog', 'snail', 'cactus', 'palm tree', 'drum',
      'microphone', 'toothbrush', 'suitcase', 'parachute', 'fireworks', 'igloo', 'pyramid', 'mummy', 'witch', 'skateboard',
    ],
    hard: [
      'astronaut', 'party', 'wedding', 'birthday', 'earthquake', 'holiday', 'traffic jam', 'snoring', 'sneezing', 'jealousy',
      'fog', 'selfie', 'fishing', 'skiing', 'scuba diving', 'juggling', 'tornado', 'superhero', 'vampire', 'barbecue',
      'cinema', 'market', 'zoo', 'theatre', 'hospital', 'elevator', 'escalator', 'tattoo', 'soap bubble', 'Eiffel Tower',
      'Statue of Liberty', 'Santa Claus', 'Cinderella', 'gravity', 'echo', 'shadow', 'homework', 'Monday', 'hiccups', 'haircut',
    ],
  },
};
const TIERS = {
  easy: { stars: '★☆☆', get name() { return L('laka reč', 'easy word'); }, bonus: '' },
  medium: { stars: '★★☆', get name() { return L('srednja reč', 'medium word'); }, get bonus() { return L('crtač +1', 'artist +1'); } },
  hard: { stars: '★★★', get name() { return L('teška reč', 'hard word'); }, get bonus() { return L('svako ko pogodi +1, crtač +1', 'every guesser +1, artist +1'); } },
};
const pickTier = () => { const r = Math.random(); return r < 0.35 ? 'easy' : r < 0.75 ? 'medium' : 'hard'; };

// --- 🌀 Preokreti runde ------------------------------------------------------
const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🎨', get name() { return L('Klasika', 'Classic'); }, hint: '' },
  { id: 'oneline', emoji: '✍️', get name() { return L('Jedan potez', 'One stroke'); }, get hint() { return L('Ne smeš da podigneš prst — sve jednom linijom!', 'Don\'t lift your finger — all in one line!'); } },
  { id: 'mono', emoji: '⚫', get name() { return L('Bez boja', 'No colours'); }, get hint() { return L('Samo crna olovka', 'Black pen only'); } },
  { id: 'limit', emoji: '🔢' }, // tekst zavisi od broja poteza (badgeFor)
  { id: 'flash', emoji: '📸', get name() { return L('Blic', 'Flash'); }, get hint() { return L('Crtež se vidi samo u bljeskovima', 'The drawing only shows in flashes'); } },
  { id: 'blind', emoji: '🙈', get name() { return L('Naslepo', 'Blindfolded'); }, get hint() { return L('Crtač NE vidi šta crta — svi ostali vide', 'The artist can\'t see the drawing — everyone else can'); } },
  { id: 'fast', emoji: '⏱️', get name() { return L('Brzo!', 'Quick!'); }, get hint() { return L('Samo pola minuta', 'Only half a minute'); } },
  { id: 'nohint', emoji: '🤐', get name() { return L('Bez pomoći', 'No hints'); }, get hint() { return L('Nema slova pomoći — ali svaki pogodak +1', 'No letter hints — but every right guess +1'); } },
  { id: 'upside', emoji: '🙃', get name() { return L('Naopačke', 'Upside down'); }, get hint() { return L('Gledaoci vide crtež okrenut naopačke', 'Everyone else sees the drawing upside down'); } },
  { id: 'thick', emoji: '🖍️', get name() { return L('Debela olovka', 'Fat crayon'); }, get hint() { return L('Samo debela linija — bez sitnica', 'Thick lines only — no details'); } },
  { id: 'otherhand', emoji: '🤚', get name() { return L('Druga ruka', 'Other hand'); }, get hint() { return L('Crtaj rukom kojom NE pišeš (časna reč!)', 'Draw with your OTHER hand (honour system!)'); } },
];
function badgeFor(g) {
  const id = g?.twist;
  if (!id || id === 'classic') return null;
  const t = TWISTS.find((x) => x.id === id) ?? TWISTS[0];
  if (id === 'limit') return { id, emoji: t.emoji, name: L(`Najviše ${g.limit} poteza`, `${g.limit} strokes max`), hint: L('Svaki dodir papira je jedan potez — štedi ih!', 'Every touch of the paper is one stroke — save them!') };
  return t;
}
const THICK = 34;
// Koliko poteza sme (0 = bez ograničenja): „jedan potez“ 1, „najviše N“ N.
const strokeCap = (g) => (g.twist === 'oneline' ? 1 : g.twist === 'limit' ? g.limit : 0);
// Pomoć: otkrivena slova, ostala „_“, razmak između reči „·“.
const hintOf = (word, shown) => [...word].map((ch, i) => (ch === ' ' ? '·' : shown.includes(i) ? ch.toUpperCase() : '_')).join(' ');

// Tačno: ista reč (bez kvačica, velikih slova, ćirilica = latinica) ili jedna greška / drugi padež.
const isRight = (guess, word) => normalize(guess) === normalize(word) || sameAnswer(guess, word);
// Blizu: još jedno-dva slova razlike (kod kratkih reči samo jedno), ili reč sadrži traženu.
function isClose(guess, word) {
  const x = normalize(guess);
  const y = normalize(word);
  if (!x || !y) return false;
  if (x.split(' ').includes(y) || (y.length >= 4 && x.includes(y))) return true;
  return editDistance(x, y) <= (y.length <= 4 ? 1 : 2);
}

let flush = null;
const MAX_STROKES = 400;
const MAX_POINTS = 8000;

export function start(ctx) {
  const ids = ctx.activePlayers().map((p) => p.id);
  const order = shuffle(ids);
  ctx.state.game = {
    id: 'draw', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds: order.length,
    step: 'intro', order, drawMs: drawMs(order.length),
    twist: 'classic', limit: 0, tier: 'easy', strokeCount: 0,
    // Tajne (samo glavni ekran): preokreti po rundama i trenutna reč.
    _twists: pickTwists('draw', TWISTS, order.length).map((t) => t.id),
    _word: '',
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  // Ko je otišao, preskače svoj red.
  do g.round += 1; while (g.round <= g.rounds && !ctx.player(g.order[g.round - 1])?.connected);
  if (g.round > g.rounds) { g.round = g.rounds; return ctx.finish(); }
  const drawer = g.order[g.round - 1];
  // Težina reči je nasumična svake runde; reči se ne ponavljaju dok se ne prođe ceo spisak.
  const lang = getLang() === 'en' ? 'en' : 'sr';
  const tier = pickTier();
  const twist = g._twists[g.round - 1] ?? 'classic';
  g._word = pickFresh(`draw-${lang}-${tier}`, WORDS[lang][tier], 1)[0];
  // Vreme: osnovno ±15 % (korak 5 s), teška reč +5 s, „brzo“ 25–30 s.
  let ms = Math.max(30, Math.round((g.drawMs / 1000) * randStep(0.85, 1.15, 0.05) / 5) * 5 + (tier === 'hard' ? 5 : 0)) * 1000;
  if (twist === 'fast') ms = randStep(25, 30, 5) * 1000;
  Object.assign(g, {
    step: 'draw', drawer, strokes: [], _pts: 0, _open: false, guessed: [], feed: [], hint: null, word: null, gained: null,
    tier, twist, limit: twist === 'limit' ? randStep(4, 8, 1) : 0, strokeCount: 0, ms,
  });
  g.ids = ctx.activePlayers().map((p) => p.id);
  if (!g.ids.includes(drawer)) g.ids.push(drawer);
  startTimer(ctx, g, ms);
  ctx.sound('go');
  ctx.broadcast();
  sendWord(ctx);
  const round = g.round;
  // Pomoć: jedno nasumično slovo negde između 40 % i 60 % vremena (teška reč i drugo, na ~78 %).
  const letters = [...g._word].map((ch, i) => (ch === ' ' ? -1 : i)).filter((i) => i >= 0);
  const shown = shuffle(letters);
  const hints = twist === 'nohint' ? [] : tier === 'hard' && letters.length > 4 ? [randStep(0.4, 0.6, 0.05), 0.78] : [randStep(0.4, 0.6, 0.05)];
  hints.forEach((at, k) => ctx.after(ms * at, () => {
    if (g.round !== round || g.step !== 'draw') return;
    g.hint = hintOf(g._word, shown.slice(0, k + 1));
    ctx.sound('pass');
    ctx.broadcast();
  }));
  ctx.after(ms, () => endRound(ctx, round));
  // Crtač izašao — runda se završava odmah (inače 75 s praznog papira).
  const watch = () => {
    if (g.round !== round || g.step !== 'draw') return;
    if (!ctx.player(drawer)?.connected) return endRound(ctx, round);
    ctx.after(1000, watch);
  };
  ctx.after(1000, watch);
}

function sendWord(ctx) {
  const g = ctx.state.game;
  ctx.sendTo(g.drawer, 'draw-word', { nonce: g.nonce, round: g.round, word: g._word, tier: g.tier });
}

// Crtež se šalje najviše 4 puta u sekundi (svaki paket nosi celo stanje).
function flushSoon(ctx) {
  const nonce = ctx.state.game?.nonce;
  flush ??= setTimeout(() => { flush = null; if (ctx.state.game?.id === 'draw' && ctx.state.game.nonce === nonce) ctx.broadcast(); }, 250);
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || g.step !== 'draw' || payload?.nonce !== g.nonce || payload.round !== g.round) return;

  // Telefon crtača se osvežio i nema reč — pošalji ponovo.
  if (type === 'need-word' && from === g.drawer) return sendWord(ctx);

  if (type === 'ink' && from === g.drawer && Array.isArray(payload.ops)) {
    const cap = strokeCap(g);
    for (const op of payload.ops.slice(0, 80)) {
      if (!op || typeof op !== 'object') continue;
      if (op.t === 'start') {
        // Potez preko ograničenja se odbacuje (zajedno sa svojim tačkama).
        // Granice: najviše 400 poteza i 8000 tačaka ukupno (stanje mora da ostane malo).
        g._open = (!cap || g.strokeCount < cap) && g.strokes.length < MAX_STROKES && (g._pts ?? 0) < MAX_POINTS;
        if (!g._open) continue;
        g._pts = (g._pts ?? 0) + 1;
        g.strokeCount += 1;
        // Preokreti: bez boja = samo crna (gumica ostaje), debela olovka = uvek debelo.
        const c = g.twist === 'mono' && op.c !== '#ffffff' ? COLORS[0] : COLORS.includes(op.c) ? op.c : COLORS[0];
        const w = g.twist === 'thick' ? THICK : Math.max(2, Math.min(40, Number(op.w) || 8));
        g.strokes.push({ c, w, p: [clampPt(op.p)] });
      } else if (op.t === 'pts' && g.strokes.length && g._open !== false) {
        const s = g.strokes[g.strokes.length - 1];
        for (const pt of (Array.isArray(op.p) ? op.p : []).slice(0, 200)) {
          if (g._pts >= MAX_POINTS) { g._open = false; break; }
          if (s.p.length < 600) { s.p.push(clampPt(pt)); g._pts += 1; }
        }
      } else if (op.t === 'clear') {
        g.strokes = [];
        g._pts = 0;
        g._open = false;
        // Jedan potez: brisanje = kreni ispočetka. Ograničen broj poteza: potrošeni ostaju potrošeni.
        if (g.twist === 'oneline') g.strokeCount = 0;
      }
    }
    flushSoon(ctx);
    return;
  }

  if (type === 'guess' && from !== g.drawer && g.ids.includes(from) && !g.guessed.includes(from)) {
    const text = String(payload.text ?? '').trim().slice(0, 30);
    if (!text) return;
    if (isRight(text, g._word)) {
      g.guessed.push(from);
      g.feed = [...g.feed, { id: from, ok: true, k: feedKey(g) }].slice(-6);
      ctx.sound('cash');
      ctx.sendTo(from, 'draw-guess', { nonce: g.nonce, round: g.round, text, res: 'ok' });
      const guessers = g.ids.filter((id) => id !== g.drawer && ctx.player(id)?.connected);
      if (guessers.every((id) => g.guessed.includes(id))) return endRound(ctx, g.round);
    } else if (isClose(text, g._word)) {
      // Skoro pogođeno: na TV-u bez teksta (odalo bi reč), a pogađač dobije „blizu!“.
      g.feed = [...g.feed, { id: from, close: true, k: feedKey(g) }].slice(-6);
      ctx.sendTo(from, 'draw-guess', { nonce: g.nonce, round: g.round, text, res: 'close' });
    } else {
      g.feed = [...g.feed, { id: from, text, k: feedKey(g) }].slice(-6);
      ctx.sendTo(from, 'draw-guess', { nonce: g.nonce, round: g.round, text, res: 'no' });
    }
    ctx.broadcast();
  }
}

// Redni broj pokušaja (ključ za animaciju: nov pokušaj = nov element na vrhu liste).
const feedKey = (g) => (g.feedN = (g.feedN ?? 0) + 1);

const clampPt = (pt) => [Math.max(0, Math.min(1000, Math.round(Number(pt?.[0]) || 0))), Math.max(0, Math.min(1000, Math.round(Number(pt?.[1]) || 0)))];

function endRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'draw') return;
  ctx.clearTimers();
  clearTimeout(flush);
  flush = null;
  stopTimer(g);
  const gained = {};
  // Teška reč (ili „bez pomoći“): svaki pogađač +1; srednja/teška: crtač +1.
  const extra = (g.tier === 'hard' ? 1 : 0) + (g.twist === 'nohint' ? 1 : 0);
  g.guessed.forEach((id, i) => { gained[id] = ([3, 2][i] ?? 1) + extra; });
  if (g.guessed.length) gained[g.drawer] = Math.min(DRAWER_CAP, g.guessed.length) + (g.tier === 'easy' ? 0 : 1);
  for (const [id, pts] of Object.entries(gained)) {
    const p = ctx.player(id);
    if (p) p.score += pts;
  }
  g.word = g._word;
  g.gained = gained;
  g.step = 'reveal';
  ctx.sound('end');
  ctx.broadcast();
  ctx.after(REVEAL_MS, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Klase za crtež kod gledalaca (TV i pogađači): blic / naopačke.
const viewCls = (g) => (g.step === 'draw' && (g.twist === 'flash' || g.twist === 'upside') ? `tw-${g.twist}` : '');
const tierTag = (g) => `<span class="draw-tier tier-${g.tier}" data-tier="${g.tier}">${TIERS[g.tier].stars} ${TIERS[g.tier].name}${TIERS[g.tier].bonus ? ` · ${TIERS[g.tier].bonus}` : ''}</span>`;

export function drawingSvg(strokes, cls = '') {
  return `
    <svg class="drawing ${cls}" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid meet">
      <rect width="1000" height="1000" fill="#fffdf7"/>
      ${(strokes ?? []).map((s) => (s.p.length === 1
        ? `<circle cx="${s.p[0][0]}" cy="${s.p[0][1]}" r="${s.w / 2}" fill="${s.c}"/>`
        : `<polyline points="${s.p.map((pt) => pt.join(',')).join(' ')}" fill="none" stroke="${s.c}" stroke-width="${s.w}" stroke-linecap="round" stroke-linejoin="round"/>`)).join('')}
    </svg>`;
}

// Tajmer na TV-u: nov element za svako odbrojavanje (data-key) i stalan stil. timerHost iz common.js
// pri svakom osvežavanju table menja animation-delay, a browser tada „računa dvaput“ (traka ide duplo brže).
const tvTimer = (g, key) => (g.until ? `<div class="word-timer" data-key="tt-${key}"><div style="animation-duration:${Math.round(g.total)}ms"></div></div>` : '');

// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'draw' ? g.ids.filter((id) => id !== g.drawer && !g.guessed.includes(id)) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Ko je crtao (i koliko ih je pogodilo), ko je pogodio prvi, drugi… a ko nije.
export function roundNote(g, p) {
  if (!g.ids?.includes(p.id)) return '';
  const got = g.guessed ?? [];
  if (p.id === g.drawer) {
    const all = g.ids.filter((id) => id !== g.drawer).length;
    return `🎨 ${L('crtao/la', 'drew')} · ${got.length ? L(`pogodilo: ${got.length}/${all}`, `${got.length}/${all} got it`) : L('niko nije pogodio 😅', 'nobody got it 😅')}`;
  }
  const i = got.indexOf(p.id);
  if (i < 0) return `❌ ${L('nije pogodio/la', 'didn’t get it')}`;
  return i === 0 ? `🥇 ${L('pogodio/la prvi/a', 'got it first')}` : i === 1 ? `🥈 ${L('pogodio/la drugi/a', 'got it second')}` : `✅ ${L('pogodio/la', 'got it')}`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return intro(hero(), L(`${g.rounds} ${g.rounds < 5 ? 'runde' : 'rundi'} · svako crta jednom · oko ${g.drawMs / 1000} s po crtežu · ★ laka / ★★ srednja (crtač +1) / ★★★ teška reč (svi +1) · pazi na preokrete! 🌀`, `${g.rounds} rounds · everyone draws once · about ${g.drawMs / 1000} s per drawing · ★ easy / ★★ medium (artist +1) / ★★★ hard word (everyone +1) · watch for twists! 🌀`));
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>`;
  const drawer = P(players, g.drawer);
  // Najnoviji pokušaj je na vrhu (sa ključem): samo on „uleti“, ostali se samo pomere.
  const feed = [...(g.feed ?? [])].reverse().map((f) => `<li class="${f.ok ? 'ok' : f.close ? 'close' : ''}" data-key="f${f.k ?? ''}">${P(players, f.id)?.avatar ?? ''} ${f.ok ? `<b>${esc(P(players, f.id)?.name ?? '')} ${L('je pogodio/la!', 'got it!')} ✅</b>` : f.close ? `<b>🔥 ${L('blizu!', 'close!')}</b>` : esc(f.text)}</li>`).join('');
  // Tačan pogodak: pečat „TAČNO!“ sa konfetama (nov element za svakog ko pogodi).
  const last = g.step === 'draw' && g.guessed?.length ? P(players, g.guessed[g.guessed.length - 1]) : null;
  const hit = `<div class="draw-hit-slot">${last ? `<div class="draw-hit" data-key="h${g.guessed.length}"><svg class="dh-burst" viewBox="0 0 300 300"><polygon points="${starPts(14, 300, 300, 0.76)}"/></svg>${sparks(16, '', [0, 360], [2.2, 4.4])}<span class="dh-who"><span class="avatar">${last.avatar ?? ''}</span><b>${esc(last.name ?? '')}</b></span>${stamp(L('TAČNO!', 'CORRECT!'), 'green')}</div>` : ''}</div>`;
  // Olovka prati poslednji potez (ne u „blicu“ — odala bi crtež dok je sakriven).
  const tip = g.step === 'draw' && g.twist !== 'flash' ? g.strokes?.[g.strokes.length - 1]?.p.slice(-1)[0] : null;
  const flip = g.twist === 'upside';
  const pencil = `<div class="draw-pen-layer">${tip ? `<div class="draw-pen" style="--x:${flip ? 1000 - tip[0] : tip[0]}; --y:${flip ? 1000 - tip[1] : tip[1]}">${pencilArt()}</div>` : ''}</div>`;
  // Online (bez TV-a): crtež je veliki na telefonu, pa ga tabla ne ponavlja (stiže samo jednom).
  const art = ctx.online ? '' : `<div class="draw-easel">${drawingSvg(g.strokes, `tv ${viewCls(g)}`)}${tapes()}${pencil}${hit}</div>`;
  const cap = strokeCap(g);
  return `
    <section class="draw-live ${ctx.online ? 'no-art' : ''}" data-twist="${g.twist}">
      <div class="draw-side">
        ${label}
        ${twistBadge(badgeFor(g))}
        <h2 class="draw-who">${paletteArt()} ${L('Crta', 'Drawing')}: ${drawer?.avatar ?? ''} ${esc(drawer?.name ?? '')}</h2>
        ${tierTag(g)}
        ${cap && g.step === 'draw' ? `<p class="draw-cap">✏️ ${L('Potezi', 'Strokes')}: <b>${Math.min(cap, g.strokeCount)}/${cap}</b></p>` : ''}
        ${g.step === 'reveal' ? `<div class="draw-card"><div class="dc-in"><span class="dc-back">?</span><h1 class="accent">${esc(g.word.toUpperCase())}</h1></div></div>` : `<p class="hint">${g.hint ? esc(g.hint) : L('Pogađajte na telefonu!', 'Guess on your phone!')}</p>`}
        ${g.step === 'draw' ? tvTimer(g, g.round) : ''}
        <ul class="guess-feed">${feed}</ul>
        ${ctx.online ? hit : ''}
        ${g.step === 'reveal' ? `<div class="scoreboard">${Object.entries(g.gained).map(([id, pts]) => `<span class="score-chip">${P(players, id)?.avatar ?? ''} ${esc(P(players, id)?.name ?? '')} <b>+${pts}</b></span>`).join('') || `<span class="muted">${L('Niko nije pogodio 😅', 'Nobody got it 😅')}</span>`}</div>` : ''}
      </div>
      ${art}
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

export function onPrivate(pc, type, payload) {
  const key = `${payload.nonce}:${payload.round}`;
  if (type === 'draw-word') {
    pc.local.word = { key, word: payload.word, tier: payload.tier };
    if (pc.state?.game?.id === 'draw') { pc.local.forceRender = true; pc.render(); }
  }
  // Šta je bilo sa mojim pokušajem (vidi samo pogađač): blizu ili ne.
  if (type === 'draw-guess') {
    pc.local.guess = { key, text: payload.text, res: payload.res, n: (pc.local.guess?.n ?? 0) + 1 };
    if (payload.res === 'close') navigator.vibrate?.([30, 40, 30]);
    if (pc.state?.game?.id === 'draw') pc.render();
  }
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const players = pc.state.players;
  if (g.step === 'intro') return introPhone(hero(), L('Kad si ti na redu — crtaj prstom, bez slova i brojeva! ✍️', 'When it\'s your turn — draw with your finger, no letters or numbers! ✍️'));
  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) { local.key = key; local.draft = {}; local.myStrokes = []; local.color = COLORS[0]; local.used = 0; }
  const twist = badgeFor(g);

  if (g.step === 'draw' && g.drawer === id) {
    // Dok crtaš, ekran se ne crta ispočetka (prekinulo bi potez) — osim kad stigne reč.
    const mounted = document.getElementById('draw-canvas')?.dataset.key === key;
    const hasWord = local.word?.key === key;
    // Osvežen telefon: reč se traži ponovo (najviše jednom u 2 s), a crtež se vrati sa glavnog ekrana.
    if (!hasWord && mayAsk(pc, key)) pc.send('need-word', { nonce: g.nonce, round: g.round });
    if (!local.myStrokes.length && g.strokes?.length && !local.drawing) {
      local.myStrokes = g.strokes.map((s) => ({ ...s, p: [...s.p] }));
      local.used = Math.max(local.used ?? 0, g.strokeCount ?? 0);
    }
    if (mounted && !local.forceRender) return null;
    local.forceRender = false;
    const word = hasWord ? local.word.word : '…';
    const tier = hasWord ? TIERS[local.word.tier] : null;
    requestAnimationFrame(() => repaint(pc));
    // Bez boja: samo crna i gumica.
    const colors = g.twist === 'mono' ? [COLORS[0], '#ffffff'] : COLORS;
    return `
      <section class="tap-zone draw-phone ${g.twist === 'blind' ? 'blind' : ''}" data-twist="${g.twist}">
        ${twistBadge(twist)}
        <p class="muted">${L('Nacrtaj (ne piši slova!):', 'Draw (no letters!):')} ${tier ? `<b class="draw-tier tier-${local.word.tier}">${tier.stars}</b>` : ''}</p>
        <h2 class="secret-word">${esc(word.toUpperCase())}</h2>
        <div class="canvas-wrap">
          <canvas id="draw-canvas" data-key="${esc(key)}" width="1000" height="1000"></canvas>${tapes()}
          ${g.twist === 'blind' ? `<div class="blind-note">🙈 ${pc.state.online ? L('Crtaš naslepo — videćeš na kraju!', 'Drawing blind — see it at the end!') : L('Crtaš naslepo — gledaj TV posle!', 'Drawing blind — check the TV later!')}</div>` : ''}
        </div>
        <div class="palette">
          ${colors.map((c) => `<button class="swatch ${c === local.color ? 'on' : ''}" data-d="color" data-v="${c}" style="background:${c}" aria-label="${L('boja', 'colour')}"></button>`).join('')}
          <button class="btn" data-d="clear">🗑️</button>
          ${strokeCap(g) ? `<span class="strokes-left" id="strokes-left">${strokesLeft(g, local)}</span>` : ''}
        </div>
        ${timerPhone(g, local)}
      </section>`;
  }

  // Ušao/la usred runde: pogađa od sledeće (pokušaji ne bi ni stigli).
  if (g.step === 'draw' && !g.ids?.includes(id)) {
    return `
      <section class="tap-zone talk-phone guess-phone">
        ${twistBadge(twist)}
        <h2>👀 ${L('Gledaš ovu rundu', 'You’re watching this round')}</h2>
        <p class="muted">${L('Crta', 'Drawing')}: ${P(players, g.drawer)?.avatar ?? ''} ${esc(P(players, g.drawer)?.name ?? '')}</p>
        ${g.strokes ? `<div class="draw-paper">${drawingSvg(g.strokes, `phone ${viewCls(g)}`)}${tapes()}</div>` : ''}
        ${reactBar(L('Navijaj:', 'Cheer:'))}
      </section>`;
  }

  if (g.step === 'draw') {
    const done = g.guessed?.includes(id);
    const mine = local.guess?.key === key ? local.guess : null;
    const note = mine && !done
      ? `<p class="draw-note ${mine.res}" data-fx="g${mine.n}">${mine.res === 'close' ? `🔥 ${L('Blizu!', 'Close!')} „${esc(mine.text)}“` : `❌ „${esc(mine.text)}“`}</p>`
      : '';
    return `
      <section class="tap-zone talk-phone guess-phone ${done ? 'got' : ''}">
        ${twistBadge(twist)}
        <p class="muted">${L('Crta', 'Drawing')}: ${P(players, g.drawer)?.avatar ?? ''} ${esc(P(players, g.drawer)?.name ?? '')} · <b class="draw-tier tier-${g.tier}">${TIERS[g.tier].stars}</b> ${g.hint ? `· <b>${esc(g.hint)}</b>` : ''}</p>
        ${g.strokes ? `<div class="draw-paper">${drawingSvg(g.strokes, `phone ${viewCls(g)}`)}${tapes()}${done ? `<div class="draw-got">${sparks(14, '', [0, 360], [2, 4])}${stamp(L('TAČNO!', 'CORRECT!'), 'green')}</div>` : ''}</div>` : ''}
        ${timerPhone(g, local)}
        ${done ? `<h2 class="ok-text">${L('✅ Pogodio/la si!', '✅ You got it!')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}` : `${note}${textForm(local, { name: 'g-guess', placeholder: L('Šta je to?', 'What is it?'), button: L('Pogađam', 'Guess'), max: 30 })}`}
      </section>`;
  }

  const pts = g.gained?.[id] ?? 0;
  return `
    <section class="tap-zone result draw-result">
      ${g.strokes ? `<div class="draw-paper">${drawingSvg(g.strokes, 'phone')}${tapes()}</div>` : ''}
      <h2>${L('Bilo je', 'It was')}: <span class="draw-word">${esc((g.word ?? '').toUpperCase())}</span></h2>
      <p class="pts-big">+${pts}</p>
    </section>`;
}

// Crtanje na telefonu: lokalno odmah, a ka glavnom ekranu u paketima na ~120 ms (TV osvežava na ~250 ms).
function canvasPoint(event) {
  const canvas = document.getElementById('draw-canvas');
  const rect = canvas.getBoundingClientRect();
  return [Math.round(((event.clientX - rect.left) / rect.width) * 1000), Math.round(((event.clientY - rect.top) / rect.height) * 1000)];
}

function queue(pc, op) {
  const { local } = pc;
  local.ops ??= [];
  local.ops.push(op);
  local.sender ??= setTimeout(() => {
    local.sender = null;
    const g = pc.state.game;
    const ops = local.ops.splice(0);
    if (ops.length && g.step === 'draw') pc.send('ink', { nonce: g.nonce, round: g.round, ops });
  }, 120);
}

// Naslepo: crtač ne vidi svoje linije (papir ostaje prazan).
const blind = (pc) => pc.state.game?.twist === 'blind';

function strokesLeft(g, local) {
  const cap = strokeCap(g);
  return cap ? `✏️ ${L('još', 'left')} ${Math.max(0, cap - (local.used ?? 0))}/${cap}` : '';
}

function repaint(pc) {
  const canvas = document.getElementById('draw-canvas');
  if (!canvas) return;
  const c2 = canvas.getContext('2d');
  c2.fillStyle = '#fffdf7';
  c2.fillRect(0, 0, 1000, 1000);
  if (blind(pc)) return;
  for (const s of pc.local.myStrokes ?? []) drawStroke(c2, s);
}

function drawStroke(c2, s) {
  c2.strokeStyle = s.c;
  c2.fillStyle = s.c;
  c2.lineWidth = s.w;
  c2.lineCap = 'round';
  c2.lineJoin = 'round';
  if (s.p.length === 1) {
    c2.beginPath();
    c2.arc(s.p[0][0], s.p[0][1], s.w / 2, 0, Math.PI * 2);
    c2.fill();
    return;
  }
  c2.beginPath();
  c2.moveTo(...s.p[0]);
  for (const pt of s.p.slice(1)) c2.lineTo(...pt);
  c2.stroke();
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

export function playerTap(pc, event) {
  const g = pc.state.game;
  if (g.step !== 'draw' || g.drawer !== pc.id) return;
  const { local } = pc;
  const btn = event.target.closest?.('[data-d]');
  if (btn?.dataset.d === 'color') {
    local.color = btn.dataset.v;
    document.querySelectorAll('.swatch').forEach((el) => el.classList.toggle('on', el === btn));
    return;
  }
  if (btn?.dataset.d === 'clear') {
    local.myStrokes = [];
    if (g.twist === 'oneline') local.used = 0; // jedan potez: brisanje = ispočetka
    queue(pc, { t: 'clear' });
    repaint(pc);
    updateLeft(pc);
    return;
  }
  if (event.target.id !== 'draw-canvas') return;
  // Potrošeni potezi (jedan potez / najviše N): papir više ne prima.
  const cap = strokeCap(g);
  if (cap && (local.used ?? 0) >= cap) { navigator.vibrate?.(120); return; }
  local.used = (local.used ?? 0) + 1;
  updateLeft(pc);
  const pt = canvasPoint(event);
  const w = g.twist === 'thick' ? THICK : local.color === '#ffffff' ? 36 : 10;
  const stroke = { c: local.color, w, p: [pt] };
  local.myStrokes.push(stroke);
  local.drawing = stroke;
  queue(pc, { t: 'start', c: stroke.c, w: stroke.w, p: pt });
  if (!blind(pc)) drawStroke(document.getElementById('draw-canvas').getContext('2d'), stroke);
}

function updateLeft(pc) {
  const el = document.getElementById('strokes-left');
  if (el) el.textContent = strokesLeft(pc.state.game, pc.local);
}

export function playerMove(pc, event) {
  const s = pc.local.drawing;
  if (!s || !document.getElementById('draw-canvas')) return;
  const pt = canvasPoint(event);
  const last = s.p[s.p.length - 1];
  if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 6) return;
  s.p.push(pt);
  pc.local.pending ??= [];
  pc.local.pending.push(pt);
  if (blind(pc)) {
    if (pc.local.pending.length >= 4) queue(pc, { t: 'pts', p: pc.local.pending.splice(0) });
    return;
  }
  const c2 = document.getElementById('draw-canvas').getContext('2d');
  c2.strokeStyle = s.c;
  c2.lineWidth = s.w;
  c2.lineCap = 'round';
  c2.beginPath();
  c2.moveTo(...last);
  c2.lineTo(...pt);
  c2.stroke();
  if (pc.local.pending.length >= 4) { queue(pc, { t: 'pts', p: pc.local.pending.splice(0) }); }
}

export function playerRelease(pc) {
  if (!pc.local.drawing) return;
  if (pc.local.pending?.length) queue(pc, { t: 'pts', p: pc.local.pending.splice(0) });
  pc.local.drawing = null;
}

export function playerSubmit(pc, form) {
  const g = pc.state.game;
  if (form.dataset.form !== 'g-guess' || g.step !== 'draw') return;
  const text = takeDraft(pc.local, 'g-guess').trim();
  if (text) pc.send('guess', { nonce: g.nonce, round: g.round, text });
  pc.render();
}
