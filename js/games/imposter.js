// 🕵️ Uljez
// Svi dobiju istu tajnu reč (npr. „More“), osim jednog — uljez dobije sličnu („Bazen“) i NE ZNA
// da je uljez. Redom svako naglas kaže jednu asocijaciju (u online sobi glas ostaje uključen),
// pa svi glasaju ko je uljez. Ako ga uhvate, uljez ima poslednju šansu da pogodi reč ostalih.
// Poeni po rundi: glasao/la za uljeza +2 · uljez +1 za svaki glas koji je otišao na nekog drugog (do +3),
// +2 ako se izvuče, a uhvaćen uljez koji pogodi reč +2.
// Raznolikost: broj rundi (3–4), vreme za reč, redosled, i „preokreti“ — nema uljeza (otkrije se tek
// na kraju; glas „Nema uljeza“ +2), dva uljeza, uljez zna, dva kruga, tri reči, pantomima, brzo, na slovo.
import { esc, shuffle } from '../ui.js';
import { P, intro, introPhone, normalize, pickFresh, pickTwists, randPick, randStep, reactBar, resultsAttrs, revealSound, sameAnswer, startTimer, stopTimer, takeDraft, textForm, timerPhone, twistBadge } from './common.js';
import { ballotBox, burstBack, sparks, spot, spyArt, stamp } from '../art/bfx.js';
import { bubble, magnifierArt, micArt } from '../art/imposter.js';
import { L, byLang, getLang } from '../i18n.js';

export const meta = {
  id: 'imposter',
  get name() { return L('Uljez', 'Imposter'); },
  emoji: '🕵️‍♂️',
  min: 3,
  voice: true, // igra se pričanjem: u online sobi glas ostaje uključen
  get rules() { return L('Svi imaju istu tajnu reč — osim <b>uljeza</b>, koji ima sličnu (i ne zna to!). Redom recite <b>naglas po jednu asocijaciju</b>, pa glasajte ko je uljez (ili „🤷 Nema uljeza“ — ponekad ga stvarno nema!).', 'Everyone has the same secret word — except the <b>imposter</b>, who has a similar one (and doesn\'t know it!). Take turns saying <b>one association out loud</b>, then vote for the imposter (or “🤷 No imposter” — sometimes there really isn\'t one!).'); },
};

// Crtež umesto emotikona na uvodnom ekranu (TV i telefon).
const hero = () => ({ ...meta, emoji: `<span class="intro-art ia-imp">${spyArt()}${magnifierArt()}</span>` });

const VOTE_MS = 25000;
const GUESS_MS = 25000;
const CATCH = 2; // glas za uljeza
const ESCAPE = 2; // uljez se izvukao
const GUESSED = 2; // uhvaćen, ali pogodio reč
const DODGE_CAP = 3; // najviše poena za izbegnute glasove
const NOBODY = 2; // runda bez uljeza: glas „Nema uljeza“
const LETTERS = { sr: 'PSKMBDTRGLNV', en: 'SCPBMTDFRLHW' };

// --- 🌀 Preokreti runde ------------------------------------------------------
const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🕵️', get name() { return L('Klasika', 'Classic'); }, hint: '' },
  // Skriven preokret: tokom runde izgleda kao klasika, otkriva se tek na kraju.
  { id: 'none', emoji: '🤷', hidden: true, get name() { return L('Nije bilo uljeza!', 'There was no imposter!'); }, get hint() { return L(`Svi su imali istu reč. Glas „Nema uljeza“ +${NOBODY}`, `Everyone had the same word. Voting “No imposter” +${NOBODY}`); } },
  { id: 'two', emoji: '👯', min: 6, get name() { return L('Dva uljeza!', 'Two imposters!'); }, get hint() { return L(`Dvoje imaju drugu reč (i ne znaju to). Pogodiš bilo kog: +${CATCH}`, `Two players have another word (and don't know it). Catch either: +${CATCH}`); } },
  { id: 'knows', emoji: '😈', get name() { return L('Uljez zna', 'The imposter knows'); }, get hint() { return L('Uljez zna da je uljez — ali umesto reči ima samo trag. Blefira!', 'The imposter knows — but only has a clue instead of the word. Bluffing time!'); } },
  { id: 'laps', emoji: '🔁', get name() { return L('Dva kruga', 'Two laps'); }, get hint() { return L('Svako govori DVAPUT — druga asocijacija mora biti nova', 'Everyone speaks TWICE — no repeating yourself'); } },
  { id: 'three', emoji: '3️⃣', get name() { return L('Tri reči', 'Three words'); }, get hint() { return L('Kad si na redu, reci TRI asocijacije', 'On your turn, say THREE associations'); } },
  { id: 'mime', emoji: '🤐', get name() { return L('Pantomima', 'Mime'); }, get hint() { return L('Bez reči! Asocijaciju pokaži pokretom', 'No talking! Act out your association'); } },
  { id: 'fast', emoji: '⚡', get name() { return L('Brzopotezno', 'Lightning round'); }, get hint() { return L('Par sekundi po igraču — prvo što ti padne na pamet!', 'A few seconds each — say the first thing that comes to mind!'); } },
  { id: 'letter', emoji: '🔠' }, // tekst zavisi od slova (badgeFor)
];
function badgeFor(g) {
  const id = g?.twist;
  if (!id || id === 'classic') return null;
  const t = TWISTS.find((x) => x.id === id) ?? TWISTS[0];
  if (id === 'letter') return { id, emoji: t.emoji, name: L(`Na slovo ${g.letter}`, `Starts with ${g.letter}`), hint: L(`Asocijacija mora da počne slovom ${g.letter}`, `Your association must start with ${g.letter}`) };
  return t;
}
const PAIRS_SR = [
  ['Mleko', 'Jogurt'], ['Sir', 'Kajmak'], ['Mačka', 'Lav'], ['Krava', 'Konj'], ['Ovca', 'Koza'], ['Kokoška', 'Patka'],
  ['Miš', 'Hrčak'], ['Leptir', 'Bubamara'], ['Zmija', 'Gušter'], ['Žaba', 'Kornjača'], ['Sova', 'Orao'], ['Golub', 'Vrabac'],
  ['Kamion', 'Traktor'], ['Tramvaj', 'Trolejbus'], ['Metro', 'Voz'], ['Lift', 'Stepenice'], ['Prozor', 'Vrata'], ['Stolica', 'Fotelja'],
  ['Ormar', 'Fioka'], ['Tepih', 'Zavesa'], ['Jastuk', 'Ćebe'], ['Četkica za zube', 'Češalj'], ['Sapun', 'Šampon'], ['Peškir', 'Bade-mantil'],
  ['Kišobran', 'Kabanica'], ['Šal', 'Kapa'], ['Patike', 'Čizme'], ['Naočare', 'Sočiva'], ['Prsten', 'Ogrlica'], ['Narukvica', 'Ručni sat'],
  ['Novčanik', 'Torba'], ['Ključ', 'Katanac'], ['Laptop', 'Računar'], ['Radio', 'Televizor'], ['Fotoaparat', 'Dvogled'], ['Slušalice', 'Zvučnik'],
  ['Rukomet', 'Odbojka'], ['Tenis', 'Stoni tenis'], ['Plivanje', 'Ronjenje'], ['Skijanje', 'Sankanje'], ['Šah', 'Karte'], ['Kocke', 'Slagalica'],
  ['Bajka', 'Basna'], ['Roman', 'Strip'], ['Film', 'Serija'], ['Crtani film', 'Video igra'], ['Cirkus', 'Zabavni park'], ['Muzej', 'Galerija'],
  ['Biblioteka', 'Knjižara'], ['Pekara', 'Poslastičarnica'], ['Restoran', 'Kafić'], ['Prodavnica', 'Pijaca'], ['Pošta', 'Banka'], ['Aerodrom', 'Železnička stanica'],
  ['Selo', 'Grad'], ['Šuma', 'Park'], ['Pećina', 'Tunel'], ['Vodopad', 'Fontana'], ['Leto', 'Proleće'], ['Ponoć', 'Podne'],
  ['Božić', 'Nova godina'], ['Uskrs', 'Slava'], ['Kuvar', 'Konobar'], ['Pilot', 'Stjuardesa'], ['Učiteljica', 'Profesor'], ['Vatrogasac', 'Spasilac'],
  ['Kralj', 'Predsednik'], ['Princeza', 'Kraljica'], ['Gusar', 'Vitez'], ['Veštica', 'Vila'], ['Robot', 'Vanzemaljac'], ['Supa', 'Čorba'],
  ['Sarma', 'Punjene paprike'], ['Gibanica', 'Pita'], ['Kobasica', 'Viršla'], ['Pomfrit', 'Pire'], ['Čokolada', 'Bombona'], ['Sok', 'Limunada'],
  ['Rakija', 'Viski'], ['Krompir', 'Šargarepa'], ['Paradajz', 'Paprika'], ['Jagoda', 'Malina'], ['Trešnja', 'Višnja'], ['Orah', 'Lešnik'],
  ['Šećer', 'So'], ['Biber', 'Cimet'],
  ['More', 'Bazen'], ['Pica', 'Burek'], ['Kafa', 'Čaj'], ['Fudbal', 'Košarka'], ['Zima', 'Jesen'],
  ['Avion', 'Helikopter'], ['Gitara', 'Violina'], ['Bioskop', 'Pozorište'], ['Planina', 'Brdo'], ['Škola', 'Fakultet'],
  ['Svadba', 'Rođendan'], ['Doktor', 'Zubar'], ['Sneg', 'Led'], ['Hleb', 'Kifla'], ['Reka', 'Jezero'],
  ['Policajac', 'Vojnik'], ['Torta', 'Palačinke'], ['Bicikl', 'Motor'], ['Kiša', 'Oluja'], ['Jabuka', 'Kruška'],
  ['Plaža', 'Pustinja'], ['Voz', 'Autobus'], ['Lav', 'Tigar'], ['Pas', 'Vuk'], ['Telefon', 'Tablet'],
  ['Tuš', 'Kada'], ['Olovka', 'Hemijska'], ['Vino', 'Pivo'], ['Doručak', 'Večera'], ['Čarape', 'Rukavice'],
  ['Kečap', 'Majonez'], ['Med', 'Džem'], ['Krevet', 'Kauč'], ['Viljuška', 'Kašika'], ['Vampir', 'Zombi'],
  ['Pčela', 'Osa'], ['Ajkula', 'Delfin'], ['Sunce', 'Mesec'], ['Sat', 'Budilnik'], ['Limun', 'Pomorandža'],
  ['Lubenica', 'Dinja'], ['Kokice', 'Čips'], ['Pljeskavica', 'Ćevapi'], ['Bolnica', 'Apoteka'], ['Hotel', 'Kamp'],
  ['Frizer', 'Berber'], ['Brod', 'Podmornica'], ['Koncert', 'Žurka'],
];
const PAIRS_EN = [
  ['Milk', 'Yoghurt'], ['Cheese', 'Butter'], ['Cat', 'Lion'], ['Cow', 'Horse'], ['Sheep', 'Goat'], ['Chicken', 'Duck'],
  ['Mouse', 'Hamster'], ['Butterfly', 'Ladybird'], ['Snake', 'Lizard'], ['Frog', 'Turtle'], ['Owl', 'Eagle'], ['Pigeon', 'Sparrow'],
  ['Lorry', 'Tractor'], ['Tram', 'Trolleybus'], ['Underground', 'Train'], ['Lift', 'Stairs'], ['Window', 'Door'], ['Chair', 'Armchair'],
  ['Wardrobe', 'Drawer'], ['Carpet', 'Curtain'], ['Pillow', 'Blanket'], ['Toothbrush', 'Comb'], ['Soap', 'Shampoo'], ['Towel', 'Bathrobe'],
  ['Umbrella', 'Raincoat'], ['Scarf', 'Hat'], ['Trainers', 'Boots'], ['Glasses', 'Contact lenses'], ['Ring', 'Necklace'], ['Bracelet', 'Wristwatch'],
  ['Wallet', 'Handbag'], ['Key', 'Padlock'], ['Laptop', 'Computer'], ['Radio', 'Television'], ['Camera', 'Binoculars'], ['Headphones', 'Speaker'],
  ['Handball', 'Volleyball'], ['Tennis', 'Table tennis'], ['Swimming', 'Diving'], ['Skiing', 'Sledging'], ['Chess', 'Cards'], ['Lego', 'Jigsaw'],
  ['Fairy tale', 'Fable'], ['Novel', 'Comic'], ['Film', 'TV series'], ['Cartoon', 'Video game'], ['Circus', 'Theme park'], ['Museum', 'Gallery'],
  ['Library', 'Bookshop'], ['Bakery', 'Cake shop'], ['Restaurant', 'Café'], ['Shop', 'Market'], ['Post office', 'Bank'], ['Airport', 'Train station'],
  ['Village', 'City'], ['Forest', 'Park'], ['Cave', 'Tunnel'], ['Waterfall', 'Fountain'], ['Summer', 'Spring'], ['Midnight', 'Noon'],
  ['Christmas', 'New Year'], ['Easter', 'Halloween'], ['Chef', 'Waiter'], ['Pilot', 'Flight attendant'], ['Teacher', 'Professor'], ['Firefighter', 'Lifeguard'],
  ['King', 'President'], ['Princess', 'Queen'], ['Pirate', 'Knight'], ['Witch', 'Fairy'], ['Robot', 'Alien'], ['Soup', 'Stew'],
  ['Sausage', 'Hot dog'], ['Chips', 'Mashed potato'], ['Chocolate', 'Sweets'], ['Juice', 'Lemonade'], ['Whisky', 'Vodka'], ['Potato', 'Carrot'],
  ['Tomato', 'Pepper'], ['Strawberry', 'Raspberry'], ['Cherry', 'Grape'], ['Walnut', 'Hazelnut'], ['Sugar', 'Salt'], ['Vinegar', 'Oil'],
  ['Sea', 'Pool'], ['Pizza', 'Burger'], ['Coffee', 'Tea'], ['Football', 'Basketball'], ['Winter', 'Autumn'],
  ['Plane', 'Helicopter'], ['Guitar', 'Violin'], ['Cinema', 'Theatre'], ['Mountain', 'Hill'], ['School', 'University'],
  ['Wedding', 'Birthday'], ['Doctor', 'Dentist'], ['Snow', 'Ice'], ['Bread', 'Croissant'], ['River', 'Lake'],
  ['Police officer', 'Soldier'], ['Cake', 'Pancakes'], ['Bicycle', 'Motorbike'], ['Rain', 'Storm'], ['Apple', 'Pear'],
  ['Beach', 'Desert'], ['Train', 'Bus'], ['Lion', 'Tiger'], ['Dog', 'Wolf'], ['Phone', 'Tablet'],
  ['Shower', 'Bath'], ['Pen', 'Pencil'], ['Wine', 'Beer'], ['Breakfast', 'Dinner'], ['Socks', 'Gloves'],
  ['Ketchup', 'Mayonnaise'], ['Honey', 'Jam'], ['Bed', 'Sofa'], ['Fork', 'Spoon'], ['Vampire', 'Zombie'],
  ['Bee', 'Wasp'], ['Shark', 'Dolphin'], ['Sun', 'Moon'], ['Watch', 'Alarm clock'], ['Lemon', 'Orange'],
  ['Watermelon', 'Melon'], ['Popcorn', 'Crisps'], ['Hospital', 'Pharmacy'], ['Hotel', 'Campsite'], ['Ship', 'Submarine'],
  ['Concert', 'Party'],
];
// Pogodak: ista reč bez kvačica/velikih slova (ćirilica = latinica), ili jedna greška u kucanju.
const sameWord = (a, b) => normalize(a) === normalize(b) || sameAnswer(a, b);

export function start(ctx) {
  const lang = getLang() === 'en' ? 'en' : 'sr';
  const rounds = randPick([3, 3, 4]);
  const n = ctx.activePlayers().length;
  const pool = TWISTS.filter((t) => !t.min || n >= t.min);
  ctx.state.game = {
    id: 'imposter', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds, step: 'intro',
    twist: 'classic', letter: null,
    // Tajne (samo glavni ekran): parovi reči, preokreti, ko je uljez (0, 1 ili 2 igrača).
    _pairs: pickFresh(`imposter-${lang}`, byLang({ sr: PAIRS_SR, en: PAIRS_EN }), rounds, (p) => p.join('/')),
    _twists: pickTwists('imposter', pool, rounds).map((t) => t.id),
    _twist: 'classic', _imps: [], _word: '', _fake: '',
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

// Šta ko dobija: reč, tuđu reč (uljez), ili samo trag („uljez zna“).
function wordFor(g, id) {
  const imp = g._imps.includes(id);
  if (imp && g._twist === 'knows') return { word: null, knows: true, clue: g._fake };
  return { word: imp ? g._fake : g._word };
}

function sendWords(ctx) {
  const g = ctx.state.game;
  for (const id of g.ids) ctx.sendTo(id, 'word', { nonce: g.nonce, round: g.round, ...wordFor(g, id) });
}

const here = (ctx, id) => !!ctx.player(id)?.connected;

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  // Redosled govora: nasumičan svake runde (ko počinje i u kom smeru).
  g.ids = shuffle(ctx.activePlayers().map((p) => p.id));
  let twist = g._twists[g.round - 1] ?? 'classic';
  if (twist === 'two' && g.ids.length < 6) twist = 'classic';
  const pair = g._pairs[(g.round - 1) % g._pairs.length];
  const [word, fake] = Math.random() < 0.5 ? pair : [...pair].reverse();
  const first = randPick(g.ids);
  const imps = twist === 'none' ? [] : twist === 'two' ? [first, randPick(g.ids.filter((id) => id !== first))] : [first];
  Object.assign(g, { _imps: imps, _word: word, _fake: fake, _twist: twist });
  Object.assign(g, { step: 'talk', turn: 0, votes: {}, voted: {}, _votes: {}, result: null, guess: null, imposter: null, counts: {} });
  // Javni preokret (skriveni „nema uljeza“ izgleda kao klasika) i podešavanja runde.
  g.twist = twist === 'none' ? 'classic' : twist;
  g.letter = twist === 'letter' ? randPick([...byLang(LETTERS)]) : null;
  g.laps = twist === 'laps' ? 2 : 1;
  g.turnMs = (twist === 'fast' ? randStep(5, 7, 1) : twist === 'three' ? randStep(18, 24, 1) : twist === 'letter' ? randStep(14, 20, 1) : randStep(10, 18, 1)) * 1000;
  g.turns = g.ids.length * g.laps;
  stopTimer(g);
  startTurn(ctx);
}

const speakerOf = (g) => g.ids[g.turn % g.ids.length];

function startTurn(ctx) {
  const g = ctx.state.game;
  // Ko je izašao, preskače se (bez 15 s tišine).
  while (g.turn < g.turns && !here(ctx, speakerOf(g))) g.turn += 1;
  if (g.turn >= g.turns) return startVote(ctx);
  startTimer(ctx, g, g.turnMs);
  ctx.sound('pass');
  ctx.broadcast();
  if (g.turn === 0) sendWords(ctx);
  const { turn, round } = g;
  ctx.after(g.turnMs, () => nextTurn(ctx, round, turn));
  const watch = () => {
    if (g.round !== round || g.step !== 'talk' || g.turn !== turn) return;
    if (!here(ctx, speakerOf(g))) return nextTurn(ctx, round, turn);
    ctx.after(1000, watch);
  };
  ctx.after(1000, watch);
}

function nextTurn(ctx, round, turn) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'talk' || g.turn !== turn) return;
  ctx.clearTimers();
  g.turn += 1;
  return startTurn(ctx);
}

const allVoted = (ctx) => {
  const g = ctx.state.game;
  return g.ids.every((id) => Object.hasOwn(g._votes, id) || !here(ctx, id));
};

function startVote(ctx) {
  const g = ctx.state.game;
  g.step = 'vote';
  startTimer(ctx, g, VOTE_MS);
  ctx.sound('fake');
  ctx.broadcast();
  const round = g.round;
  ctx.after(VOTE_MS, () => tally(ctx, round));
  // Neko izašao usred glasanja — ne čekamo njegov glas do kraja tajmera.
  const check = () => {
    if (g.round !== round || g.step !== 'vote') return;
    if (allVoted(ctx)) return tally(ctx, round);
    ctx.after(1000, check);
  };
  ctx.after(1000, check);
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids?.includes(from)) return;
  if (type === 'need-word' && g.step !== 'intro') return ctx.sendTo(from, 'word', { nonce: g.nonce, round: g.round, ...wordFor(g, from) });
  if (type === 'said' && g.step === 'talk' && speakerOf(g) === from) nextTurn(ctx, g.round, g.turn);
  const validVote = payload.on === 'none' || (g.ids.includes(payload.on) && payload.on !== from);
  if (type === 'vote' && g.step === 'vote' && !Object.hasOwn(g._votes, from) && validVote) {
    // Za koga je ko glasao — tajna do otkrivanja (javno je samo da je glasao).
    g._votes[from] = payload.on;
    g.voted[from] = true;
    if (allVoted(ctx)) tally(ctx, g.round);
    else ctx.broadcast();
  }
  if (type === 'guess' && g.step === 'guess' && from === g.imposter) {
    g.guess = String(payload.text ?? '').trim().slice(0, 30);
    finish(ctx, g.round, sameWord(g.guess, g._word));
  }
}

function tally(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'vote') return;
  ctx.clearTimers();
  const counts = {};
  g.votes = { ...g._votes };
  for (const on of Object.values(g.votes)) counts[on] = (counts[on] ?? 0) + 1;
  const top = Math.max(0, ...Object.values(counts));
  g.counts = counts;
  // Dva uljeza (ili nijedan): bez poslednje šanse, odmah otkrivanje.
  if (g._imps.length !== 1) return finish(ctx, round, false);
  const imp = g._imps[0];
  const caught = top > 0 && counts[imp] === top && Object.values(counts).filter((c) => c === top).length === 1;
  if (!caught || !here(ctx, imp)) return finish(ctx, round, false, caught);
  // Uhvaćen — poslednja šansa: pogodi reč ostalih.
  g.step = 'guess';
  g.imposter = imp;
  startTimer(ctx, g, GUESS_MS);
  ctx.sound('out');
  ctx.broadcast();
  ctx.sendTo(imp, 'caught', { nonce: g.nonce, round: g.round });
  ctx.after(GUESS_MS, () => finish(ctx, round, false));
  const watch = () => {
    if (g.round !== round || g.step !== 'guess') return;
    if (!here(ctx, imp)) return finish(ctx, round, false);
    ctx.after(1000, watch);
  };
  return ctx.after(1000, watch);
}

function finish(ctx, round, guessed, caught = true) {
  const g = ctx.state.game;
  if (g.round !== round || (g.step !== 'guess' && g.step !== 'vote')) return;
  ctx.clearTimers();
  stopTimer(g);
  const imps = g._imps;
  const counts = g.counts ?? {};
  const top = Math.max(0, ...Object.values(counts));
  const gained = {};
  const add = (id, pts) => { if (pts) gained[id] = (gained[id] ?? 0) + pts; };
  let dodged = 0;
  for (const [voter, on] of Object.entries(g.votes)) {
    if (imps.includes(voter)) continue;
    if (imps.includes(on)) add(voter, CATCH);
    else dodged += 1;
    if (!imps.length && on === 'none') add(voter, NOBODY);
  }
  // Uhvaćen: jedan uljez — jedini sa najviše glasova; dva — svaki koji ima najviše (i nerešeno).
  const caughtOf = {};
  for (const imp of imps) caughtOf[imp] = imps.length === 1 ? caught : top > 0 && counts[imp] === top;
  for (const imp of imps) add(imp, Math.min(DODGE_CAP, dodged) + (!caughtOf[imp] ? ESCAPE : guessed ? GUESSED : 0));
  for (const [id, pts] of Object.entries(gained)) {
    const p = ctx.player(id);
    if (p) p.score += pts;
  }
  const allCaught = imps.length > 0 && imps.every((i) => caughtOf[i]);
  g.result = { imps, imposter: imps[0] ?? null, word: g._word, fake: g._fake, caught: allCaught, caughtOf, guessed, gained, dodged, counts, knows: g._twist === 'knows' };
  g.twist = g._twist; // skriveni preokret („nema uljeza“) sada izlazi na videlo
  g.step = 'reveal';
  // Lupa prvo pređe preko igrača (SWEEP_MS), pa tek onda udarac — uljez je otkriven.
  ctx.after(SWEEP_MS, () => ctx.sound(!imps.length ? 'win' : allCaught && !guessed ? 'end' : 'boom'));
  revealSound(ctx, g.ids.length);
  ctx.broadcast();
  ctx.after(8000 + g.ids.length * 380, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

const SWEEP_MS = 1900; // koliko lupa „traži“ uljeza pre otkrivanja

// Za koga je igrač glasao (✅ = pogodak): red u rezultatima na TV-u i opis u spisku „posle runde“ na telefonu.
function voteText(g, id, players) {
  const on = g.votes?.[id];
  if (!on) return L('nije glasao/la', 'didn\'t vote');
  const imps = g.result?.imps ?? [];
  return `🗳️ → ${on === 'none' ? '🤷' : P(players, on)?.avatar ?? ''}${imps.includes(on) || (!imps.length && on === 'none') ? ' ✅' : ''}`;
}

// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'vote' ? g.ids.filter((id) => !g.voted?.[id]) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Uljez: da li je uhvaćen; ostali: za koga su glasali; uz to i koliko je glasova ko dobio.
export function roundNote(g, p, players) {
  const r = g.result;
  if (!r || !g.ids?.includes(p.id)) return '';
  const got = r.counts?.[p.id] ?? 0;
  const what = (r.imps ?? []).includes(p.id)
    ? `🕵️ ${L('uljez', 'imposter')} · ${!r.caughtOf?.[p.id] ? L('izvukao/la se', 'got away') : r.guessed ? L('uhvaćen/a, pogodio/la reč', 'caught, guessed the word') : L('uhvaćen/a', 'caught')}`
    : voteText(g, p.id, players ?? []);
  return `${what}${got ? ` · ${L('glasova', 'votes')}:\u00A0${got}` : ''}`;
}

// Tajmer na TV-u: nov element za svako odbrojavanje (data-key) i stalan stil. timerHost iz common.js
// pri svakom osvežavanju table menja animation-delay, a browser tada „računa dvaput“ (traka ide duplo brže).
const tvTimer = (g, key) => (g.until ? `<div class="word-timer" data-key="tt-${key}"><div style="animation-duration:${Math.round(g.total)}ms"></div></div>` : '');

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') {
    return intro(hero(), ctx.online
      ? L(`${g.rounds} runde · svako po jednu asocijaciju · glas „🤷 Nema uljeza“ +${NOBODY} kad ga stvarno nema · pazi na preokrete 🌀 · 🎙️ glas ostaje uključen tokom igre — uključi ga!`, `${g.rounds} rounds · one association each · “🤷 No imposter” +${NOBODY} when there really isn't one · watch for twists 🌀 · 🎙️ voice stays on during this game — turn it on!`)
      : L(`${g.rounds} runde · svako po jednu asocijaciju · glas „🤷 Nema uljeza“ +${NOBODY} kad ga stvarno nema · pazi na preokrete 🌀 · igra se NAGLAS 🗣️`, `${g.rounds} rounds · one association each · “🤷 No imposter” +${NOBODY} when there really isn't one · watch for twists 🌀 · played OUT LOUD 🗣️`));
  }
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>`;
  const badge = twistBadge(badgeFor(g));
  if (g.step === 'talk') {
    const speaker = speakerOf(g);
    const n = g.ids.length;
    const lap = g.laps > 1 ? ` · ${L('krug', 'lap')} ${Math.floor(g.turn / n) + 1}/${g.laps}` : '';
    return `
      <section class="talk-live" data-twist="${g.twist}">${label}
        ${badge}
        <p class="muted">${L('Pogledaj svoju reč na telefonu', 'Check your word on your phone')}${ctx.online && g.twist !== 'mime' ? ` · 🎙️ ${L('pričajte preko glasa', 'talk over voice')}` : ''}${lap}</p>
        <div class="imp-slot"><div class="imp-stage" data-key="sp${g.round}-${g.turn}">${spot()}<span class="avatar">${P(players, speaker)?.avatar ?? ''}</span>${bubble(g.twist === 'mime' ? '🤐' : undefined)}</div></div>
        <h1 class="big-question">${g.twist === 'mime' ? '🤐' : '🗣️'} ${P(players, speaker)?.avatar ?? ''} ${esc(P(players, speaker)?.name ?? '')} — ${sayWhat(g)}</h1>
        <div class="imp-slot">${tvTimer(g, `${g.round}-${g.turn}`)}</div>
        <ul class="player-row">${g.ids.map((id, i) => `<li class="player-chip ${id === speaker ? 'has-bomb' : i < g.turn % n ? 'cashed' : ''} ${P(players, id)?.connected ? '' : 'away'}"><span class="avatar">${P(players, id)?.avatar ?? ''}</span><span class="name">${esc(P(players, id)?.name ?? '')}</span></li>`).join('')}</ul>
      </section>`;
  }
  if (g.step === 'vote') {
    return `
      <section class="talk-live">${label}
        ${badge}
        <div class="vote-hero">${ballotBox(Object.keys(g.voted ?? {}).length)}</div><h1>${g.twist === 'two' ? L('Ko su uljezi?', 'Who are the imposters?') : L('Ko je uljez?', 'Who is the imposter?')}</h1>
        <p class="rules">${L('Glasajte na telefonu', 'Vote on your phone')} · ${Object.keys(g.voted ?? {}).length}/${g.ids.length}</p>
        ${tvTimer(g, `v${g.round}`)}
      </section>`;
  }
  if (g.step === 'guess') {
    const imp = P(players, g.imposter);
    return `
      <section class="talk-live">${label}
        <div class="sab-unmask imp-caught"><span class="sab-spy">${spot()}${spyArt('caught')}${sparks(12)}</span><span class="avatar">${imp?.avatar ?? ''}</span> ${esc(imp?.name ?? '')}</div>
        <h1>${L('UHVAĆEN/A! Poslednja šansa: pogodi reč ostalih…', 'CAUGHT! Last chance: guess everyone else\'s word…')}</h1>
        ${tvTimer(g, `g${g.round}`)}
      </section>`;
  }
  const r = g.result;
  const imps = r.imps ?? [];
  const many = imps.length > 1;
  let verdict;
  if (!imps.length) verdict = L(`Svi su imali istu reč! 🤷 Glas „Nema uljeza“ +${NOBODY}`, `Everyone had the same word! 🤷 “No imposter” +${NOBODY}`);
  else if (many) verdict = r.caught ? L('Oba uljeza uhvaćena! 🚨', 'Both imposters caught! 🚨') : imps.some((i) => r.caughtOf[i]) ? L(`Jedan uhvaćen, drugi se izvukao! (+${ESCAPE})`, `One caught, one got away! (+${ESCAPE})`) : L(`Oba se izvukla! 😎 (+${ESCAPE})`, `Both got away! 😎 (+${ESCAPE})`);
  else verdict = !r.caught
    ? L(`Izvukao/la se! 😎 (+${ESCAPE})`, `Got away with it! 😎 (+${ESCAPE})`)
    : r.guessed ? L(`Uhvaćen/a, ali pogodio/la reč! (+${GUESSED})`, `Caught, but guessed the word! (+${GUESSED})`) : L('Uhvaćen/a! 🚨', 'Caught! 🚨');
  const nobody = r.counts.none ?? 0;
  // Ko je za koga glasao, red po red (najviše poena poslednji).
  const rows = g.ids.map((id) => ({ id, pts: r.gained[id] ?? 0, votes: r.counts[id] ?? 0 })).sort((a, b) => b.pts - a.pts || b.votes - a.votes);
  // Lupa pređe preko svih igrača, pa stane na uljezu (ili zbunjeno na sredini — „nema uljeza“).
  const n = g.ids.length;
  const stop = imps.length ? g.ids.indexOf(imps[0]) : (n - 1) / 2;
  const sweep = Math.round(SWEEP_MS * ctx.speed);
  const lineup = `
    <div class="imp-lineup" style="--n:${n}; --to:${stop}">
      ${g.ids.map((id) => `<span class="imp-cell ${imps.includes(id) ? 'is-imp' : ''}">${imps.includes(id) ? burstBack('red') : ''}<span class="avatar">${P(players, id)?.avatar ?? ''}</span></span>`).join('')}
      <span class="imp-glass">${magnifierArt()}${imps.length ? '' : '<b>?</b>'}</span>
    </div>`;
  return `
    <section class="talk-live imp-reveal ${imps.length ? '' : 'no-imp'}" style="--sweep:${sweep}ms">${label}
      ${lineup}
      ${imps.length ? `<div class="sab-unmask">${imps.map((id) => `<span class="imp-who"><span class="avatar">${P(players, id)?.avatar ?? ''}</span> ${esc(P(players, id)?.name ?? '')}</span>`).join(' ')} <span class="sab-spy">${spyArt(r.caught && !r.guessed ? 'caught' : 'smug')}</span></div>` : `<div class="sab-unmask">${stamp(L('NEMA ULJEZA!', 'NO IMPOSTER!'), 'ink')}</div>${badge}`}
      <h2>${L('Reč', 'Word')}: <b class="accent">${esc(r.word)}</b>${imps.length ? ` · ${r.knows ? L('trag uljeza', 'the imposter\'s clue') : many ? L('uljezi su imali', 'the imposters had') : L('uljez je imao/la', 'the imposter had')}: <b class="hot">${esc(r.fake)}</b>` : ''}${g.guess ? ` · ${L('pogađao/la', 'guessed')}: „${esc(g.guess)}“` : ''}${nobody ? ` · 🤷 ${L('Nema uljeza', 'No imposter')}: ${nobody}` : ''}</h2>
      <h1 class="${!imps.length ? 'caught' : r.caught && !r.guessed ? 'caught' : 'escaped'}">${verdict}</h1>
      <ol ${resultsAttrs(rows.length)}>
        ${rows.map((row, i) => `
          <li class="result-row" style="--i:${i}">
            <span class="place">${row.votes}×</span>
            <span class="avatar">${P(players, row.id)?.avatar ?? ''}</span>
            <span class="name">${esc(P(players, row.id)?.name ?? '')} ${imps.includes(row.id) ? '<span class="imp-tag">🕵️</span>' : ''}</span>
            <span class="muted">${imps.includes(row.id) ? (r.dodged ? L(`izbegao/la ${r.dodged} glas(a)`, `dodged ${r.dodged} vote(s)`) : '') : voteText(g, row.id, players)}</span>
            <span class="pts ${row.pts ? 'plus' : ''}">+${row.pts}</span>
          </li>`).join('')}
      </ol>
    </section>`;
}

// Šta igrač na redu treba da uradi (prema preokretu).
function sayWhat(g, me = false) {
  if (g.twist === 'three') return me ? L('reci naglas TRI asocijacije!', 'say THREE associations out loud!') : L('reci TRI asocijacije!', 'say THREE associations!');
  if (g.twist === 'mime') return me ? L('pokaži asocijaciju pokretom — bez reči!', 'act out an association — no words!') : L('pokaži pokretom!', 'act it out!');
  if (g.twist === 'letter') return me ? L(`reci asocijaciju na slovo ${g.letter}!`, `say an association starting with ${g.letter}!`) : L(`asocijacija na ${g.letter}!`, `an association on ${g.letter}!`);
  if (g.twist === 'fast') return me ? L('BRZO — prvo što ti padne na pamet!', 'QUICK — first thing that comes to mind!') : L('brzo!', 'quick!');
  return me ? L('reci naglas jednu asocijaciju!', 'say one association out loud!') : L('reci jednu asocijaciju!', 'say one association!');
}

export function onPrivate(pc, type, payload) {
  if (type === 'word') pc.local.word = { key: `${payload.nonce}:${payload.round}`, word: payload.word, knows: !!payload.knows, clue: payload.clue ?? null };
  if (type === 'caught') pc.local.caught = `${payload.nonce}:${payload.round}`;
  if (pc.state?.game?.id === 'imposter') pc.render();
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const players = pc.state.players;
  if (g.step === 'intro') return introPhone(hero(), L('Ne pokazuj nikome svoju reč 🤫 Uljez ne zna da je uljez!', 'Don\'t show anyone your word 🤫 The imposter doesn\'t know they\'re the imposter!'));
  const key = `${g.nonce}:${g.round}`;
  const got = local.word?.key === key ? local.word : null;
  // „Uljez zna“: uljez umesto reči ima samo trag; telefon uljeza izgleda kao svaki drugi (krupno piše trag kao da je reč) — da se ne vidi preko ramena.
  const myWord = got ? got.word ?? (got.knows ? got.clue : null) : null;
  // Osvežen telefon nema reč — traži je (najviše jednom u 2 s).
  if (!got && g.ids?.includes(id) && g.step !== 'reveal' && mayAsk(pc, key)) pc.send('need-word', { nonce: g.nonce, round: g.round });
  const wordBox = myWord
    ? `<div class="secret-word">${esc(myWord)}</div>${got.knows ? `<p class="muted small">🤫 ${L('Ovo ti je samo trag — blefiraj', 'This is only a clue — bluff')}</p>` : ''}`
    : `<p class="muted">${L('Čekam reč…', 'Waiting for the word…')}</p>`;
  const badge = twistBadge(badgeFor(g));
  // Ušao/la usred runde (nije u redosledu): samo gleda do sledeće runde.
  if (!g.ids?.includes(id) && g.step !== 'reveal') {
    return `<section class="tap-zone intro"><div class="huge">🍿</div><h2>${L('Igraš od sledeće runde', 'You’re in from the next round')}</h2>${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  }

  if (g.step === 'talk') {
    const speaker = speakerOf(g);
    const mine = speaker === id;
    return `
      <section class="tap-zone talk-phone ${mine ? 'my-turn' : ''}">
        ${badge}
        <p class="muted">${L('Tvoja reč:', 'Your word:')}</p>
        ${wordBox}
        ${timerPhone(g, local)}
        ${mine ? `<div class="imp-mic">${micArt()}</div>` : ''}
        <h2>${mine ? `${g.twist === 'mime' ? '🤐' : '🗣️'} ${L('Ti si na redu', 'Your turn')} — ${sayWhat(g, true)}` : `${L('Na redu', 'Up now')}: ${P(players, speaker)?.avatar ?? ''} ${esc(P(players, speaker)?.name ?? '')}`}</h2>
        ${mine ? `<button class="btn primary big" data-g="said">${L('Rekao/la sam ✅', 'Said it ✅')}</button>` : ''}
      </section>`;
  }
  if (g.step === 'vote') {
    if (g.voted?.[id] || local.voted === key) return `<section class="tap-zone intro vote-sent"><div class="vote-hero phone">${ballotBox(1)}</div><h2>${L('Glasao/la si', 'You voted')}</h2>${timerPhone(g, local)}${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
    return `
      <section class="tap-zone talk-phone">
        ${badge}
        <h2>${g.twist === 'two' ? L('Glasaj za jednog uljeza', 'Vote for one imposter') : L('Ko je uljez?', 'Who is the imposter?')}</h2>
        <p class="muted">${got?.knows ? `${L('Tvoj trag', 'Your clue')}: <b>${esc(got.clue ?? '?')}</b>` : `${L('Tvoja reč:', 'Your word:')} <b>${esc(myWord ?? '?')}</b>`}</p>
        ${timerPhone(g, local)}
        <div class="throw-grid">${g.ids.filter((pid) => pid !== id).map((pid) => `<button class="throw-target" data-g="vote" data-v="${esc(pid)}"><span class="avatar">${P(players, pid)?.avatar ?? ''}</span><span class="name">${esc(P(players, pid)?.name ?? '')}</span></button>`).join('')}<button class="throw-target nobody" data-g="vote" data-v="none"><span class="avatar">🤷</span><span class="name">${L('Nema uljeza', 'No imposter')}</span></button></div>
      </section>`;
  }
  if (g.step === 'guess') {
    // Uhvaćen/a: javno g.imposter (ne samo privatna poruka — telefon se možda osvežio).
    if (local.caught === key || g.imposter === id) {
      const sent = local.sent?.key === key ? local.sent.text : null;
      return `
        <section class="tap-zone talk-phone evil">
          <div class="huge sab-role">${spyArt('caught')}</div>
          <h2>${L('Ti si bio/la uljez!', 'You were the imposter!')}</h2>
          <p>${got?.knows ? L(`Trag je bio „${esc(got.clue ?? '')}“. Pogodi reč ostalih:`, `Your clue was “${esc(got.clue ?? '')}”. Guess everyone else's word:`) : L(`Tvoja reč „${esc(myWord ?? '')}“ nije ista kao kod ostalih. Pogodi njihovu reč:`, `Your word “${esc(myWord ?? '')}” isn't the same as everyone else's. Guess their word:`)}</p>
          ${timerPhone(g, local)}
          ${sent
            ? `<p class="imp-sent">📨 ${L('Poslato', 'Sent')}: „${esc(sent)}“ — ${pc.state.online ? L('stiže rezultat…', 'results coming…') : L('gledaj tablu…', 'watch the board…')}</p>`
            : textForm(local, { name: 'g-guess', placeholder: L('Reč ostalih…', 'Their word…'), button: L('Pogađam', 'Guess'), max: 30 })}
        </section>`;
    }
    // Online soba (bez TV-a): i ko je uhvaćen (na TV-u to piše na glavnom ekranu).
    const imp = pc.state.online ? P(players, g.imposter) : null;
    return `<section class="tap-zone intro"><div class="huge">🚨</div><h2>${L('Uljez pogađa vašu reč…', 'The imposter is guessing your word…')}</h2>${imp ? `<p>${imp.avatar ?? ''} <b>${esc(imp.name ?? '')}</b> — ${L('uhvaćen/a!', 'caught!')}</p>` : ''}${timerPhone(g, local)}${reactBar(L('Navijaj:', 'Cheer:'))}</section>`;
  }
  const r = g.result;
  const pts = r.gained[id] ?? 0;
  const imps = r.imps ?? [];
  const mine = imps.includes(id);
  const title = !imps.length
    ? L('Nije bilo uljeza! 🤷', 'There was no imposter! 🤷')
    : mine ? L('Bio/la si uljez!', 'You were the imposter!') : `${imps.length > 1 ? L('Uljezi', 'Imposters') : L('Uljez', 'Imposter')}: ${imps.map((i) => esc(P(players, i)?.name ?? '')).join(' + ')}`;
  // Online soba (bez TV-a): i šta je uhvaćeni uljez pogađao (na TV-u to piše uz reč).
  const said = String(g.guess ?? '');
  const shown = esc(said.length > 40 ? `${said.slice(0, 39)}…` : said);
  const guessLine = pc.state.online && said ? `<p class="muted">${L('Uljez je pogađao/la', 'The imposter guessed')}: ${L(`„${shown}“`, `“${shown}”`)} ${r.guessed ? '✅' : '❌'}</p>` : '';
  return `
    <section class="tap-zone result">
      <div class="huge ${mine ? 'sab-role' : ''}">${mine ? spyArt(r.caughtOf?.[id] && !r.guessed ? 'caught' : 'smug') : pts ? '🎯' : '🙈'}</div>
      <h2>${title}</h2>
      <p>${L('Reč', 'Word')}: <b>${esc(r.word)}</b>${imps.length ? ` · ${L('uljez', 'imposter')}: <b>${esc(r.fake)}</b>` : ''}</p>
      ${guessLine}
      <p class="pts-big">+${pts}</p>
    </section>`;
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
  const btn = event?.target?.closest?.('[data-g]');
  const g = pc.state.game;
  if (!btn) return;
  if (btn.dataset.g === 'said' && g.step === 'talk') pc.send('said', { nonce: g.nonce, round: g.round });
  if (btn.dataset.g === 'vote' && g.step === 'vote') {
    pc.local.voted = `${g.nonce}:${g.round}`;
    pc.send('vote', { nonce: g.nonce, round: g.round, on: btn.dataset.v });
    pc.render();
  }
}

export function playerSubmit(pc, form) {
  const g = pc.state.game;
  if (form.dataset.form !== 'g-guess' || g.step !== 'guess') return;
  const text = takeDraft(pc.local, 'g-guess').trim();
  if (!text) return;
  pc.send('guess', { nonce: g.nonce, round: g.round, text });
  pc.local.sent = { key: `${g.nonce}:${g.round}`, text };
  pc.render();
}
