// 🔤 Najduža reč
// Svi dobiju ista slova (11–15, u njima se krije bar jedna duga reč). Za 40–60 sekundi složi
// što dužu pravu reč — može više puta, računa se najduža. Reči proverava rečnik
// (srpski: latinica sa svim oblicima — kuća, kuće, kućama…; engleski).
// Poeni po rundi: najduža reč +3, druga po dužini +2, svaka druga ispravna +1 (iste dužine = isti poeni).
// Do otkrivanja se vidi samo DUŽINA tuđih reči — same reči zna samo glavni ekran.
// Raznolikost: broj rundi, broj slova, vreme i „preokreti“ (zlatno slovo, prvo slovo, bez jednog
// samoglasnika, kratke reči — ko nađe najviše, svako svoja slova, slova na kapaljku, bar N slova).
import { esc, shuffle } from '../ui.js';
import { L, getLang } from '../i18n.js';
import { play } from '../sound.js';
import { pickTwists, randPick, randStep, reactBar, resultsAttrs, revealSound, since, twistBadge } from './common.js';
import { sparks } from '../art/bfx.js';
import { cupArt, glint } from '../art/words.js';

export const meta = {
  id: 'words',
  get name() { return L('Najduža reč', 'Longest Word'); },
  emoji: '🔤',
  get rules() {
    return L(
      'Od ponuđenih slova složi <b>što dužu pravu reč</b> pre isteka vremena. Najduža reč u rundi <b>+3</b>, druga po dužini <b>+2</b>, svaka druga ispravna <b>+1</b>.',
      'Use the letters to make <b>the longest real word</b> you can before time runs out. Longest word of the round <b>+3</b>, second longest <b>+2</b>, any other valid word <b>+1</b>.',
    );
  },
};

const HURRY_MS = 10000; // poslednjih 10 s: otkucaji i crven tajmer
const MAX_LETTERS = 15;
const SHORT_MIN = 3; // „kratke reči“: računaju se reči od bar 3 slova
const LONGEST_BONUS = 3;
const VOWELS = { sr: ['a', 'e', 'i', 'o'], en: ['a', 'e', 'i', 'o'] };

// --- 🌀 Preokreti runde ------------------------------------------------------
// Tekst natpisa zavisi od slova runde (g.rule), pa ga pravi badgeFor().
const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🔤', get name() { return L('Klasika', 'Classic'); }, hint: '' },
  { id: 'gold', emoji: '⭐' },
  { id: 'start', emoji: '🚩' },
  { id: 'without', emoji: '🚫' },
  { id: 'short', emoji: '🐜' },
  { id: 'own', emoji: '🎁' },
  { id: 'drip', emoji: '💧' },
  { id: 'min', emoji: '📏' },
];
const up = (l) => esc(String(l ?? '').toUpperCase());
function badgeFor(rule) {
  const id = rule?.twist;
  if (!id || id === 'classic') return null;
  const t = TWISTS.find((x) => x.id === id) ?? TWISTS[0];
  const text = {
    gold: [L(`Zlatno slovo ★${up(rule.gold)}`, `Golden letter ★${up(rule.gold)}`), L(`Reč mora da sadrži slovo ${up(rule.gold)}`, `Your word must contain ${up(rule.gold)}`)],
    start: [L(`Sve na ${up(rule.start)}!`, `All on ${up(rule.start)}!`), L(`Reč mora da POČNE slovom ${up(rule.start)}`, `Your word must START with ${up(rule.start)}`)],
    without: [L(`Bez slova ${up(rule.without)}`, `No ${up(rule.without)}`), L(`Među slovima nema ${up(rule.without)} — snađi se`, `There's no ${up(rule.without)} in the letters — cope`)],
    short: [L('Kratke reči', 'Short words'), L(`Pobeđuje ko nađe NAJVIŠE različitih reči (bar ${SHORT_MIN} slova)`, `Whoever finds the MOST different words wins (${SHORT_MIN}+ letters)`)],
    own: [L('Svako svoja slova', 'Everyone has their own letters'), L('Svaki telefon ima druga slova — gleda se samo dužina', 'Every phone gets different letters — only length counts')],
    drip: [L('Slova na kapaljku', 'Letter drip'), L('Slova stižu jedno po jedno — počni odmah!', 'Letters arrive one by one — start right away!')],
    min: [L(`Bar ${rule.min} slova`, `At least ${rule.min} letters`), L(`Reči kraće od ${rule.min} slova se ne računaju`, `Words shorter than ${rule.min} letters don't count`)],
  }[id] ?? ['', ''];
  return { id, emoji: t.emoji, name: text[0], hint: text[1] };
}
const LETTER_MS = 70; // otkrivanje reči slovo po slovo
// Dopunska slova, otprilike po učestalosti u jeziku (srpski / engleski).
const BAGS = {
  sr: 'aaaaaaeeeeeiiiiioooooouuunnnnrrrrssssttttjjjkkklllmmmdddvvvpppgggzzbbcčćšž',
  en: 'eeeeeeeaaaaaiiiiiooooouuttttnnnnnsssssrrrrrllllddddccchhhmmmpppggbbyywfkv',
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// --- rečnik (učitava ga samo glavni ekran, kad igra počne) -----------------
// Rečnik po jeziku sobe (vendor/words-<lang>.txt). Ako fali — srpski.
const dicts = {};
const DICT_TIMEOUT_MS = 10000;
let gameLang = 'sr'; // jezik rečnika za igru koja traje
function loadDict(lang = gameLang) {
  if (!BAGS[lang]) lang = 'sr';
  if (dicts[lang]) return dicts[lang];
  // Bez odgovora 10 s — odustajemo (inače bi igra zauvek čekala „Učitavam…“).
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), DICT_TIMEOUT_MS) : null;
  dicts[lang] = fetch(new URL(`vendor/words-${lang}.txt`, document.baseURI), ctrl ? { signal: ctrl.signal } : undefined)
    .then((r) => {
      if (!r.ok) throw new Error(`words-${lang}.txt: ${r.status}`);
      return r.text();
    })
    .then((text) => {
      clearTimeout(timer);
      const list = text.split('\n').map((w) => w.trim()).filter(Boolean);
      const seeds = list.filter((w) => w.length >= 8 && w.length <= 12);
      if (!seeds.length) throw new Error(`words-${lang}.txt: empty`);
      return { lang, set: new Set(list), list, seeds };
    })
    .catch((err) => {
      clearTimeout(timer);
      if (lang === 'sr') { delete dicts.sr; throw err; }
      console.warn('Rečnik nije učitan, ide srpski:', err);
      return loadDict('sr');
    });
  return dicts[lang];
}

const countLetters = (letters) => {
  const c = {};
  for (const l of letters) c[l] = (c[l] ?? 0) + 1;
  return c;
};

function fits(word, counts) {
  const used = {};
  for (const l of word) {
    used[l] = (used[l] ?? 0) + 1;
    if (used[l] > (counts[l] ?? 0)) return false;
  }
  return true;
}

// Slova za rundu: jedna duga reč (seme) + dopuna iz „vreće“. `without`: slovo koga nema.
// `len`: tačna dužina semena (da u „svako svoja slova“ svi imaju jednako dugu skrivenu reč).
function makeLetters(d, n, without = null, len = 0) {
  const ok = (w) => (len ? w.length === len : w.length <= n - 2) && (!without || !w.includes(without));
  const seeds = d.seeds.filter(ok);
  const seed = pick(seeds.length ? seeds : d.seeds);
  const letters = [...seed];
  const bag = [...(BAGS[d.lang] ?? BAGS.sr)].filter((l) => l !== without);
  while (letters.length < n) letters.push(pick(bag));
  return { seed, letters: shuffle(letters) };
}

// Pravilo runde: da li reč (koja se već uklapa u slova) važi.
function minLen(rule) {
  if (rule?.twist === 'short') return SHORT_MIN;
  if (rule?.twist === 'min') return rule.min;
  return 2;
}
function ruleOk(rule, word) {
  if (rule?.twist === 'gold') return word.includes(rule.gold);
  if (rule?.twist === 'start') return word.startsWith(rule.start);
  return true;
}

// Najduže reči koje mogu da se slože od ovih slova (za otkrivanje na kraju runde), i koliko ih ukupno ima.
function longestPossible(d, letters, rule) {
  const counts = countLetters(letters);
  const min = minLen(rule);
  let best = [];
  let total = 0;
  for (const w of d.list) {
    if (w.length < min || w.length > letters.length) continue;
    if (!fits(w, counts) || !ruleOk(rule, w)) continue;
    total += 1;
    if (w.length > (best[0]?.length ?? 0)) best = [w];
    else if (w.length === best[0].length && best.length < 3) best.push(w);
  }
  return { best, total };
}

// ---------------------------------------------------------------------------
// Glavni ekran
// ---------------------------------------------------------------------------

let roundStartedAt = 0;

export function start(ctx) {
  gameLang = BAGS[getLang()] ? getLang() : 'sr';
  loadDict().catch(() => {}); // greška se hvata kad runda krene (getDict)
  const rounds = randPick([2, 3, 3]);
  ctx.state.game = {
    id: 'words',
    nonce: Math.random().toString(36).slice(2, 7),
    round: 0,
    rounds,
    step: 'intro',
    letters: [],
    own: null, // „svako svoja slova“: { id: [slova] }
    rule: null, // pravilo runde: { twist, gold, start, without, min }
    ms: 0, // trajanje runde (bez ubrzanja)
    lens: {}, // javno: samo dužina najduže reči (ili broj reči) svakog igrača
    alert: null,
    result: null,
    hurry: false,
    // Tajne (samo glavni ekran): prave reči do otkrivanja, sva slova (kapaljka), preokreti.
    _twists: pickTwists('words', TWISTS, rounds).map((t) => t.id),
    _best: {},
    _words: {},
    _tries: {},
    _all: [],
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

// Rečnik, uz jedan ponovni pokušaj ako učitavanje ne uspe (npr. pukla veza).
async function getDict() {
  try {
    return await loadDict();
  } catch (err) {
    console.warn('Rečnik: drugi pokušaj', err);
    delete dicts[gameLang];
    delete dicts.sr;
    return loadDict();
  }
}

async function nextRound(ctx) {
  const g = ctx.state.game;
  let d;
  try {
    // Ukupno najviše 15 s čekanja (rezervni jezik + ponovni pokušaj), pa poruka i dalje.
    d = await Promise.race([getDict(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000))]);
  } catch {
    // Bez rečnika nema igre: poruka na ekranu, pa sledeća igra (bez bodova).
    if (ctx.state.game !== g || ctx.state.phase !== 'game') return;
    g.step = 'error';
    ctx.broadcast();
    ctx.after(5000, () => { if (ctx.state.game === g) ctx.finish(); });
    return;
  }
  if (ctx.state.game !== g || ctx.state.phase !== 'game') return;
  g.round += 1;
  const twist = g._twists[g.round - 1] ?? 'classic';
  // Sve nasumično: broj slova, vreme; preokret dodaje pravilo.
  const n = randStep(11, MAX_LETTERS, 1);
  let ms = randStep(40, 60, 5) * 1000;
  const rule = { twist };
  if (twist === 'without') rule.without = pick(VOWELS[d.lang] ?? VOWELS.sr);
  const { seed, letters } = makeLetters(d, n, rule.without);
  g.own = null;
  if (twist === 'gold') rule.gold = pick([...new Set(seed)]);
  if (twist === 'start') rule.start = seed[0];
  if (twist === 'min') rule.min = randStep(5, Math.min(7, seed.length - 1), 1);
  if (twist === 'short') ms = randStep(40, 50, 5) * 1000;
  if (twist === 'drip') ms = randStep(55, 65, 5) * 1000;
  if (twist === 'own') {
    // Svako svoja slova: isti broj slova, svako svoje seme iste dužine.
    const len = randStep(8, Math.min(11, n - 2), 1);
    g.own = Object.fromEntries(ctx.activePlayers().map((p) => [p.id, makeLetters(d, n, null, len).letters]));
  }
  g._all = letters;
  g.n = n; // javno: koliko će slova biti (kapaljka: neka još nisu stigla)
  // Kapaljka: prvo 6–8 slova, pa jedno po jedno do ~60% vremena.
  const first = twist === 'drip' ? randStep(6, 8, 1) : n;
  g.letters = letters.slice(0, first);
  g.rule = rule;
  g.ms = ms;
  g._best = {};
  g._words = {};
  g._tries = {};
  g.lens = {};
  g.alert = null;
  g.result = null;
  g.hurry = false;
  g.step = 'play';
  g.total = ms * ctx.speed;
  roundStartedAt = performance.now();
  sync(ctx);
  ctx.sound('go');
  const round = g.round;
  if (first < n) {
    const every = (ms * 0.6) / (n - first);
    for (let k = first + 1; k <= n; k++) {
      ctx.after(every * (k - first), () => {
        if (g.round !== round || g.step !== 'play') return;
        g.letters = g._all.slice(0, k);
        ctx.sound('pass');
        sync(ctx);
      });
    }
  }
  // Poslednjih 10 sekundi: tajmer pocrveni i kuca sat.
  ctx.after(ms - HURRY_MS, () => {
    if (g.round !== round || g.step !== 'play') return;
    g.hurry = true;
    sync(ctx);
  });
  for (let s = 0; s < HURRY_MS / 1000; s++) {
    ctx.after(ms - HURRY_MS + s * 1000, () => { if (g.round === round && g.step === 'play') ctx.sound(s >= 7 ? 'blip' : 'tick', s >= 7 ? { freq: 700 + s * 80 } : {}); });
  }
  ctx.after(ms, () => finishRound(ctx, round));
}

const lettersOf = (g, id) => (g.own ? g.own[id] ?? [] : g.letters);

// Svako slanje nosi koliko je vremena ostalo, da tajmer na telefonima ide tačno.
function sync(ctx) {
  const g = ctx.state.game;
  if (g.step === 'play') g.left = Math.max(0, g.total - (performance.now() - roundStartedAt));
  ctx.broadcast();
}

// Telefonu (samo njemu) ide šta je poslao i koja mu je najduža reč.
function tellPlayer(ctx, id, last = null) {
  const g = ctx.state.game;
  ctx.sendTo(id, 'word-res', { nonce: g.nonce, round: g.round, last, best: g._best[id] ?? null, n: g._tries[id] ?? 0, count: g._words[id]?.length ?? 0 });
}

export async function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || g.step !== 'play' || payload?.nonce !== g.nonce || payload.round !== g.round) return;
  // Telefon posle osvežavanja pita za svoju najdužu reč.
  if (type === 'word-hello') return tellPlayer(ctx, from);
  if (type !== 'word') return;
  const word = String(payload.word ?? '').toLowerCase().slice(0, MAX_LETTERS);
  if (word.length < 2) return;
  let d;
  try { d = await getDict(); } catch { return; }
  if (g.step !== 'play' || payload.round !== g.round) return;

  const rule = g.rule;
  const hasLetters = fits(word, countLetters(lettersOf(g, from)));
  const longEnough = word.length >= minLen(rule);
  const follows = ruleOk(rule, word);
  const ok = hasLetters && longEnough && follows && d.set.has(word);
  const reason = ok ? null : !hasLetters ? 'slova' : !longEnough ? 'kratka' : !follows ? 'pravilo' : 'rečnik';
  g._tries[from] = (g._tries[from] ?? 0) + 1;
  const p = ctx.player(from);
  if (ok && rule?.twist === 'short') {
    // Kratke reči: broji se koliko RAZLIČITIH reči je ko našao.
    const mine = (g._words[from] ??= []);
    if (!mine.includes(word)) {
      mine.push(word);
      if (word.length > (g._best[from]?.length ?? 0)) g._best[from] = word;
      g.lens[from] = mine.length;
      g.alert = { text: L(`${p?.avatar ?? ''} ${p?.name ?? '?'}: već ${mine.length}!`, `${p?.avatar ?? ''} ${p?.name ?? '?'}: ${mine.length} so far!`), seq: (g.alert?.seq ?? 0) + 1 };
      ctx.sound('cash');
      sync(ctx);
    }
  } else if (ok && word.length > (g._best[from]?.length ?? 0)) {
    g._best[from] = word;
    g.lens[from] = word.length;
    g.alert = { text: L(`${p?.avatar ?? ''} ${p?.name ?? '?'}: reč od ${word.length} slova!`, `${p?.avatar ?? ''} ${p?.name ?? '?'}: a ${word.length}-letter word!`), seq: (g.alert?.seq ?? 0) + 1 };
    ctx.sound('cash');
    sync(ctx);
  }
  // Pogrešna reč se ne oglašava na TV-u — samo telefon onoga ko ju je poslao.
  tellPlayer(ctx, from, { word, ok, reason });
}

async function finishRound(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'play') return;
  ctx.clearTimers();
  g.step = 'result';
  g.hurry = false;
  g.letters = g._all; // kapaljka: na kraju se vide sva slova
  let longest = [];
  let possible = 0;
  try {
    const d = await getDict();
    if (!g.own) ({ best: longest, total: possible } = longestPossible(d, g.letters, g.rule));
  } catch { /* bez predloga */ }
  const best = g._best;
  const short = g.rule?.twist === 'short';
  // Mera: dužina najduže reči (ili broj različitih reči u „kratkim rečima“).
  const score = (id) => (short ? g._words[id]?.length ?? 0 : best[id]?.length ?? 0);
  // Ko je bio kratko odsutan, ne gubi reč ni poene: i oni sa rečju ulaze u rezultat.
  const ids = [...new Set([...ctx.activePlayers().map((p) => p.id), ...Object.keys(best), ...Object.keys(g._words)])].filter((id) => ctx.player(id));
  const top = Math.max(0, ...ids.map(score));
  // Poeni u odnosu na ostale: najbolji 3, drugi 2, svaki drugi sa ispravnom reči 1.
  const levels = [...new Set(ids.map(score).filter(Boolean))].sort((a, b) => b - a);
  const rows = ids.map((id) => {
    const word = best[id] ?? null;
    const val = score(id);
    const pts = val ? [LONGEST_BONUS, 2][levels.indexOf(val)] ?? 1 : 0;
    return { id, word, val, count: g._words[id]?.length ?? 0, pts, top: !!val && val === top, letters: g.own?.[id] ?? null };
  }).sort((a, b) => b.pts - a.pts || b.val - a.val);
  for (const r of rows) {
    const p = ctx.player(r.id);
    if (p) p.score += r.pts;
  }
  g.result = { rows, longest, possible, short };
  revealSound(ctx, rows.length);
  ctx.broadcast();
  ctx.after(8000 + rows.length * 300, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// Pločice na TV-u: svaka ima ključ (slovo koje tek stigne „na kapaljku“ je nov element, pa upadne samo ono)
// i svoj redni broj --n (dele se jedna po jedna). `drip`: slova stižu usput — nova upadaju odmah.
function tiles(letters, cls = '', rule = null, hidden = 0, drip = false) {
  return `<div class="letter-row ${cls} ${letters.length + hidden > 12 ? 'many' : ''}">${letters.map((l, i) => `<span class="tile ${rule?.gold === l ? 'gold' : ''}" data-key="l${i}" style="--n:${drip && i >= 6 ? 0 : i}; --tilt:${((i * 7) % 5) - 2}deg">${esc(l.toUpperCase())}${rule?.gold === l ? glint() : ''}</span>`).join('')}${Array.from({ length: hidden }, (_, k) => `<span class="tile ghost" data-key="g${letters.length + k}">?</span>`).join('')}</div>`;
}

// Reč koja se otkriva slovo po slovo (posle reda u listi rezultata).
function spelled(word, rowDelay) {
  return [...word.toUpperCase()].map((ch, k) => `<i style="--d:${rowDelay + 200 + k * LETTER_MS}ms">${esc(ch)}</i>`).join('');
}

function ruleLine(g) {
  const r = g.rule;
  if (!r || r.twist === 'classic') return '';
  return twistBadge(badgeFor(r));
}

function timer(total, left) {
  return `<div class="word-timer"><div style="animation-duration:${total}ms; animation-delay:${-(total - left)}ms"></div></div>`;
}

// Sitni tekstovi rezultata: red na TV-u i opis u spisku „posle runde“ na telefonu.
const noWord = () => L('bez reči', 'no word');
const wordsCount = (n) => `${n} ${L('reči', 'words')}`;
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
export function roundNote(g, p) {
  const r = g.result?.rows?.find((x) => x.id === p.id);
  if (!r) return '';
  if (!r.word) return noWord();
  // Reč je iz rečnika i nikad duža od MAX_LETTERS slova, pa nema šta da se skraćuje.
  const w = String(r.word).slice(0, MAX_LETTERS);
  const word = L(`„${up(w)}“`, `“${up(w)}”`);
  const cup = r.top ? '🏆 ' : '';
  // „Kratke reči“: broji se koliko reči je ko našao; uz to ide najduža.
  return g.result.short ? `${cup}${wordsCount(r.count ?? 0)} · ${word}` : `${cup}${word} (${w.length})`;
}

export function renderHost(ctx) {
  const g = ctx.state.game;

  if (g.step === 'intro') {
    return `
      <section class="game-intro">
        <div class="huge"><span class="intro-art ia-words"><i>A</i><i>B</i><i>C</i></span></div>
        <h1>${meta.name}</h1>
        <p class="rules">${meta.rules}</p>
        <p class="muted">${L(`${g.rounds} runde · 11–15 slova · 40–60 s · reč možeš da pošalješ više puta — računa se najduža · pazi na preokrete! 🌀`, `${g.rounds} rounds · 11–15 letters · 40–60 s · send as many words as you like — your longest counts · watch for twists! 🌀`)}</p>
      </section>`;
  }

  if (g.step === 'error') {
    return `
      <section class="game-intro">
        <div class="huge">📕💥</div>
        <h1>${L('Rečnik nije stigao', 'The dictionary didn\'t load')}</h1>
        <p class="rules">${L('Proveri internet — preskačemo ovu igru (bez bodova).', 'Check the internet — skipping this game (no points).')}</p>
      </section>`;
  }

  const label = `<div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>`;

  if (g.step === 'result') {
    const { rows, longest, possible, short } = g.result;
    const n = rows.length;
    return `
      <section class="game-result words-result">
        ${label}
        ${ruleLine(g)}
        ${g.own ? '' : tiles(g.letters, 'small', g.rule)}
        <ol ${resultsAttrs(n)}>
          ${rows.map((r, i) => {
            const p = ctx.player(r.id);
            const rowDelay = 250 + (Math.min(n, 10) - i - 1) * 380;
            return `
              <li class="result-row ${r.word ? '' : 'is-out'} ${r.top ? 'is-top' : ''}" style="--i:${i}; --word-ms:${rowDelay + 200 + (r.word?.length ?? 0) * LETTER_MS}ms">
                <span class="place">${r.val || '–'}</span>
                <span class="avatar">${p?.avatar ?? '❔'}</span>
                <span class="name">${esc(p?.name ?? '?')} ${r.top ? `<span class="tag-pill lion">🏆 +${LONGEST_BONUS}</span>` : ''}${r.letters ? `<small class="own-letters">${up(r.letters.join(''))}</small>` : ''}${short && r.count ? `<small class="own-letters">${wordsCount(r.count)}</small>` : ''}</span>
                <span class="${r.word ? 'ms word-found spell' : 'bad'}">${r.word ? spelled(r.word, rowDelay) : noWord()}</span>
                <span class="pts ${r.pts ? 'plus' : ''}">+${r.pts}</span>
              </li>`;
          }).join('')}
        </ol>
        ${longest.length ? `<p class="muted longest" style="--d:${250 + n * 380 + 400}ms">${short ? `${L('Moglo je', 'Possible')}: <b>${possible}</b> ${L('reči', 'words')} · ` : ''}${L('Najduže moguće', 'Longest possible')}: <b>${longest.map((w) => esc(w.toUpperCase())).join(', ')}</b> (${longest[0].length} ${L('slova', 'letters')})</p>` : ''}
      </section>`;
  }

  // Tajmer: nov element svake runde, stalan stil (promena animation-delay pri osvežavanju bi ga ubrzala).
  const chips = ctx.activePlayers().map((p) => {
    const n = g.lens?.[p.id];
    return `<li class="player-chip ${n ? 'cashed' : ''}"><span class="avatar">${p.avatar}</span><span class="name">${esc(p.name)}</span><b>${n ? `${n}${g.rule?.twist === 'short' ? ' 📝' : ' ✅'}` : '…'}</b></li>`;
  }).join('');
  const drip = g.rule?.twist === 'drip' ? Math.max(0, (g.n ?? 0) - g.letters.length) : 0;
  return `
    <section class="words-live ${g.hurry ? 'hurry' : ''}">
      ${label}
      ${ruleLine(g)}
      <div class="words-slot">${g.own ? `<div class="own-note">🎁 ${L('Pogledaj svoja slova na telefonu!', 'Check your own letters on your phone!')}</div>` : `<div class="tile-wave ${g.alert ? 'wave' : 'deal'}" data-key="w${g.round}:${g.alert?.seq ?? 0}">${tiles(g.letters, '', g.rule, drip, g.rule?.twist === 'drip')}</div>`}</div>
      <div class="word-timer" data-key="wt-${g.round}"><div style="animation-duration:${Math.round(g.total)}ms"></div></div>
      <div class="words-slot"><div class="sab-alert words-alert ${g.alert ? '' : 'empty'}" data-seq="${g.alert?.seq ?? 0}">${g.alert ? `${sparks(12)}${esc(g.alert.text)}` : ''}</div></div>
      <ul class="player-row">${chips}</ul>
    </section>`;
}

// ---------------------------------------------------------------------------
// Telefon
// ---------------------------------------------------------------------------

export function onPrivate(pc, type, payload) {
  if (type !== 'word-res') return;
  const { local } = pc;
  const key = `${payload.nonce}:${payload.round}`;
  local.mine = { key, best: payload.best, count: payload.count ?? 0, last: payload.last ? { ...payload.last, n: payload.n } : local.mine?.key === key ? local.mine.last : null };
  // Pogrešna reč: zvuk i drhtaj samo na tom telefonu.
  if (payload.last && !payload.last.ok) { play('out'); navigator.vibrate?.([40, 30, 40]); }
  if (pc.state?.game?.id === 'words') pc.render();
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;

  if (g.step === 'intro') {
    return `
      <section class="tap-zone intro">
        <div class="huge"><span class="intro-art ia-words"><i>A</i><i>B</i><i>C</i></span></div>
        <h2>${meta.name}</h2>
        <p>${meta.rules}</p>
        <p class="muted">${L('Tapkaj slova redom, pa „Pošalji“. Probaj više puta!', 'Tap the letters in order, then “Send”. Try as often as you like!')}</p>
      </section>`;
  }

  if (g.step === 'error') {
    return `<section class="tap-zone intro"><div class="huge">📕💥</div><h2>${L('Rečnik nije stigao — preskačemo igru', 'The dictionary didn\'t load — skipping the game')}</h2></section>`;
  }

  if (g.step === 'result') {
    const rows = g.result.rows;
    const i = rows.findIndex((x) => x.id === id);
    const r = rows[i];
    // Telefon otkriva tvoj rezultat kad i TV dođe do tvog reda.
    const at = pc.state.online ? 0 : 250 + (Math.min(rows.length, 10) - Math.max(0, i) - 1) * 380;
    return `
      <section class="tap-zone result words-phone-result" style="--late:${at}ms">
        <div class="huge ${r?.top ? 'words-cup' : ''}">${r?.top ? `${sparks(12)}${cupArt()}` : r?.word ? '📖' : '🤐'}</div>
        <h2 class="${r?.word ? 'word-tiles' : ''}">${r?.word ? [...r.word.toUpperCase()].map((ch, k) => `<i style="--k:${k}">${esc(ch)}</i>`).join('') : L('Bez reči', 'No word')}</h2>
        ${g.result.short && r?.count ? `<p class="muted">${L('Različitih reči', 'Different words')}: <b>${r.count}</b></p>` : ''}
        <p class="pts-big">+${r?.pts ?? 0}</p>
        ${g.result.longest.length ? `<p class="muted">${L('Najduže moguće', 'Longest possible')}: <b>${esc(g.result.longest[0].toUpperCase())}</b></p>` : ''}
        ${reactBar(L('Navijaj:', 'Cheer:'))}
      </section>`;
  }

  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) { local.key = key; local.pick = []; }
  const letters = g.own ? g.own[id] ?? [] : g.letters;
  const rule = g.rule ?? {};
  const short = rule.twist === 'short';
  const mine = local.mine?.key === key ? local.mine : null;
  // Osvežen telefon ne zna svoju najdužu reč — pita (najviše jednom u 3 s).
  if (!mine && g.lens?.[id] && performance.now() - (local.helloAt ?? -1e9) > 3000) {
    local.helloAt = performance.now();
    pc.send('word-hello', { nonce: g.nonce, round: g.round });
  }
  if (local.leftKey !== `${key}:${g.left}`) { local.leftKey = `${key}:${g.left}`; local.leftAt = performance.now(); }
  const left = Math.max(0, g.left - (performance.now() - local.leftAt));
  // Crven tajmer i na telefonu kad ostane 10 s (bez čekanja na novo stanje).
  const hurryAt = HURRY_MS * (g.total / (g.ms || g.total));
  const hurry = g.hurry || left < hurryAt;
  if (!hurry && left > 0 && local.hurryKey !== key) {
    local.hurryKey = key;
    setTimeout(() => { if (pc.state.game?.step === 'play') pc.render(); }, left - hurryAt + 20);
  }
  const word = local.pick.map((i) => letters[i]).join('');
  const best = mine?.best;
  const last = mine?.last;
  const why = {
    slova: L('nema tih slova', 'letters not there'),
    kratka: L(`prekratka (bar ${minLen(rule)} slova)`, `too short (${minLen(rule)}+ letters)`),
    pravilo: rule.twist === 'gold' ? L(`nema ★${up(rule.gold)}`, `no ★${up(rule.gold)}`) : L(`ne počinje na ${up(rule.start)}`, `doesn't start with ${up(rule.start)}`),
    rečnik: L('nije u rečniku', 'not in the dictionary'),
  };
  const feedback = last
    ? last.ok
      ? `✅ ${esc(last.word.toUpperCase())} — ${last.word.length} ${L('slova', 'letters')}`
      : `❌ ${esc(last.word.toUpperCase())} — ${why[last.reason] ?? why.rečnik}`
    : L('Složi reč i pošalji', 'Make a word and send it');
  const hidden = rule.twist === 'drip' ? Math.max(0, (g.n ?? 0) - letters.length) : 0;
  // Satovi za animacije (ekran se stalno crta iznova): poslednje tapnuto slovo i odgovor na poslatu reč.
  const grew = local.pick.length > (local.pickWas ?? 0);
  const pickClock = since(local, 'word-pick', `${key}:${local.pick.join()}`);
  const fbClock = since(local, 'word-feedback', `${key}:${last ? `${last.word}:${last.ok}:${last.n ?? ''}` : ''}`);
  return `
    <section class="tap-zone words-phone ${hurry ? 'hurry' : ''}" data-twist="${esc(rule.twist ?? 'classic')}" data-gold="${esc(rule.gold ?? '')}" data-start="${esc(rule.start ?? '')}" data-min="${minLen(rule)}">
      <div class="round-label">${L(`Runda ${g.round}/${g.rounds}`, `Round ${g.round}/${g.rounds}`)}</div>
      ${ruleLine(g)}
      ${timer(g.total, left)}
      <div class="word-now" style="--since:${pickClock}">${word ? [...word.toUpperCase()].map((ch, k) => `<i class="${k === word.length - 1 && grew ? 'new' : ''}">${esc(ch)}</i>`).join('') : '<span class="muted">…</span>'}</div>
      <div class="phone-tiles ${last ? (last.ok ? 'wave' : 'nope') : ''}" style="--since:${fbClock}; --pick:${pickClock}">
        ${letters.map((l, i) => `<button class="tile ${local.pick.includes(i) ? 'used' : ''} ${grew && local.pick[local.pick.length - 1] === i ? 'just' : ''} ${rule.gold === l ? 'gold' : ''}" data-w="tile" data-v="${i}" style="--i:${i}">${esc(l.toUpperCase())}</button>`).join('')}${'<span class="tile ghost">?</span>'.repeat(hidden)}
      </div>
      <div class="word-actions">
        <button class="btn" data-w="back">⌫</button>
        <button class="btn" data-w="clear">✖</button>
        <button class="btn primary" data-w="send" ${word.length < 2 ? 'disabled' : ''}>${L('Pošalji', 'Send')}</button>
      </div>
      <p class="word-feedback ${last ? (last.ok ? 'ok' : 'bad') : ''}" style="--since:${fbClock}">${last?.ok ? sparks(10) : ''}${feedback}</p>
      <p class="muted">${short ? `${L('Tvojih reči', 'Your words')}: <b>${mine?.count ?? 0}</b>` : `${L('Tvoja najduža', 'Your longest')}: <b>${best ? `${esc(best.toUpperCase())} (${best.length})` : '—'}</b>`}</p>
    </section>`;
}

export function playerTap(pc, event) {
  const btn = event?.target?.closest?.('[data-w]');
  const g = pc.state.game;
  if (!btn || !g || g.step !== 'play') return;
  const { local } = pc;
  const what = btn.dataset.w;
  local.pickWas = local.pick.length; // da se zna da li je slovo upravo dodato (animacija „uskoči“)
  if (what === 'tile') {
    const i = Number(btn.dataset.v);
    if (!local.pick.includes(i)) local.pick.push(i);
  } else if (what === 'back') {
    local.pick.pop();
  } else if (what === 'clear') {
    local.pick = [];
  } else if (what === 'send') {
    const letters = g.own ? g.own[pc.id] ?? [] : g.letters;
    const word = local.pick.map((i) => letters[i]).join('');
    if (word.length < 2) return;
    pc.send('word', { nonce: g.nonce, round: g.round, word });
    local.pick = [];
    navigator.vibrate?.(20);
  }
  pc.render();
}
