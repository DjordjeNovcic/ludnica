// 🐑 Crna ovca
// Pitanje na koje većina ljudi kaže isto („Najčešće ime za kravu?“). Svi tajno upišu odgovor,
// a cilj je da misliš KAO VEĆINA. Najpopularniji odgovor +3, ostali koji se poklope sa
// nekim +1. Ako je samo jedan igrač ostao sam sa svojim odgovorom — on je crna ovca (−1).
// Odgovori se porede „skoro isto“ (pljeskavica = pljeskavicu = пљескавица, jedna greška u kucanju).
// Odgovori su tajni (`_answers`) dok se ne otkriju.
import { esc } from '../ui.js';
import { L, byLang, getLang } from '../i18n.js';
import { P, intro, introPhone, normalize, pickFresh, pickTwists, randPick, randStep, reactBar, REVEAL_STEP, revealSound, sameAnswer, since, startTimer, stopTimer, takeDraft, textForm, timerHost, timerPhone, twistBadge } from './common.js';
import { burstWord, sparks, spot } from '../art/bfx.js';
import { sheepArt } from '../art/sheep.js';

export const meta = {
  id: 'sheep',
  get name() { return L('Crna ovca', 'Black Sheep'); },
  emoji: '🐑',
  min: 3,
  get rules() { return L('Odgovori <b>isto kao većina</b>. Najpopularniji odgovor <b>+3</b>, ostali poklopljeni <b>+1</b>. Ko jedini ostane sam sa svojim odgovorom — <b>crna ovca</b> 🐑 (−1).', 'Answer <b>the same as the majority</b>. The most popular answer scores <b>+3</b>, other matches <b>+1</b>. Whoever is the only one left alone with their answer is the <b>black sheep</b> 🐑 (−1).'); },
};

// Crtež umesto emotikona na uvodnom ekranu (TV i telefon).
const hero = () => ({ ...meta, emoji: `<span class="intro-art ia-sheep">${sheepArt({ mood: 'happy' })}${sheepArt({ black: true, mood: 'sad', cls: 'second' })}</span>` });

// Na engleskom se skida početni član (a / an / the), da „a dog“ i „dog“ budu isti odgovor.
const bare = (text) => {
  const n = normalize(text);
  return getLang() === 'en' ? n.replace(/^(the|an|a) (?=\S)/, '') : n;
};

// Pitanja na koja se odgovori skupljaju oko 2–3 ista (inače niko ne pogodi većinu).
const PROMPTS = () => byLang({ sr: [
  'Najčešće ime za psa?',
  'Najčešće ime za mačku?',
  'Ime za kravu?',
  'Ime za zlatnu ribicu?',
  'Ime za papagaja?',
  'Šta baka uvek kaže kad dođeš?',
  'Šta mama viče kad izlaziš iz kuće?',
  'Prva reč koju beba kaže?',
  'Šta se pije uz burek?',
  'Burek sa…?',
  'Šta ide na hleb sa mašću?',
  'Najbolji preliv za palačinke?',
  'Najbolja pica?',
  'Najbolja grickalica?',
  'Šta se jede u bioskopu?',
  'Šta se jede kad si bolestan?',
  'Šta se pije kad si bolestan?',
  'Najbolja stvar sa roštilja?',
  'Šta ide uz ćevape?',
  'Najbolja salata uz roštilj?',
  'Najbolji ukus sladoleda?',
  'Najbolja voćka leti?',
  'Žuto voće?',
  'Šta Srbin pije ujutru?',
  'Šta svako ima u frižideru?',
  'Šta je u kutiji od keksa kod bake?',
  'Gde Srbi idu na more?',
  'Najgori dan u nedelji?',
  'Najbolji dan u nedelji?',
  'Najdosadniji kućni posao?',
  'Šta uvek gubiš?',
  'Šta uvek zaboraviš kad ideš na put?',
  'Prva stvar koju pogledaš ujutru?',
  'Najčešći izgovor za kašnjenje?',
  'Najčešća lozinka?',
  'Najbolji poklon za rođendan?',
  'Najbolji film za Novu godinu?',
  'Najbolji praznik?',
  'Najstrašnija životinja?',
  'Najbrža životinja?',
  'Najveća životinja?',
  'Najbolji kućni ljubimac?',
  'Najpoznatiji srpski sportista?',
  'Najpoznatiji naučnik?',
  'Najpoznatiji čarobnjak?',
  'Najpoznatiji detektiv?',
  'Najpoznatiji gusar?',
  'Najpoznatiji pas iz crtaća ili filma?',
  'Najpoznatija mačka iz crtaća?',
  'Najpoznatiji superheroj?',
  'Najpoznatija bajka?',
  'Najpoznatiji vampir?',
  'Planeta koju bi posetio/la?',
  'Boja koja ide uz sve?',
  'Šta deda gleda na TV-u?',
  'Šta se ponese na plažu?',
  'Šta se nosi kad pada kiša?',
  'Šta radiš kad nestane struje?',
  'Najbolji sport za gledanje?',
  'Šta stavljaš u kafu?',
  'Najbolja stvar u Mekdonaldsu?',
  'Šta je obavezno na svadbi?',
], en: [
  'Most common name for a dog?',
  'Most common name for a cat?',
  'A name for a cow?',
  'A name for a goldfish?',
  'A name for a parrot?',
  'Something Grandma always says?',
  'What Mum shouts when you leave the house?',
  'A baby’s first word?',
  'Best pizza topping?',
  'Best pancake topping?',
  'Best crisp (chip) flavour?',
  'What do you eat at the cinema?',
  'What do you eat when you’re ill?',
  'What do you drink when you’re ill?',
  'Best ice cream flavour?',
  'Best fruit in summer?',
  'A yellow fruit?',
  'A red fruit?',
  'What goes with fish?',
  'What do you put in tea?',
  'What do you put on chips?',
  'Something everyone has in the fridge?',
  'Something you take on a picnic?',
  'What do you eat on Christmas Day?',
  'Best thing at McDonald’s?',
  'Worst day of the week?',
  'Best day of the week?',
  'Most annoying household chore?',
  'Something you always lose?',
  'Something you always forget to pack?',
  'First thing you check in the morning?',
  'Most common excuse for being late?',
  'Most common password?',
  'Best birthday present?',
  'Best Christmas film?',
  'Best holiday of the year?',
  'Scariest animal?',
  'Fastest animal?',
  'Biggest animal?',
  'Best pet?',
  'Most famous scientist?',
  'Most famous wizard?',
  'Most famous detective?',
  'Most famous pirate?',
  'Most famous cartoon dog?',
  'Most famous cartoon cat?',
  'Most famous superhero?',
  'Most famous fairy tale?',
  'Most famous vampire?',
  'A planet you would visit?',
  'A colour that goes with everything?',
  'Something you take to the beach?',
  'What do you need when it rains?',
  'What do you do when the power goes out?',
  'Best sport to watch?',
  'Best season of the year?',
  'Something you do on a lazy Sunday?',
  'Most famous footballer ever?',
  'A sound that drives you mad?',
  'Something you find at the bottom of your bag?',
] });

// 🌀 Preokreti (vidi pickTwists u common.js). Prvi je „klasika“.
const TWISTS = [
  { id: 'classic', weight: 2, emoji: '🐑', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'reverse', emoji: '🖤', get name() { return L('Crna ovca pobeđuje', 'The black sheep wins'); }, get hint() { return L('Budi JEDINI sa svojim odgovorom: +2 · najveće stado −1', 'Be the ONLY one with your answer: +2 · biggest flock −1'); } },
  { id: 'letter', emoji: '🔤', get name() { return L('Na slovo', 'Starts with…'); }, get hint() { return L('Odgovor mora da počne zadatim slovom (kvačice se ne računaju)', 'Your answer must start with the given letter'); } },
  { id: 'numbers', emoji: '🔢', get name() { return L('Brojevi', 'Numbers'); }, get hint() { return L('Odgovor je broj — misli kao većina!', 'The answer is a number — think like the majority!'); } },
  { id: 'double', emoji: '✌️', get name() { return L('Dva odgovora', 'Two answers'); }, get hint() { return L('Pošalji 2 različita odgovora — boduje se svaki', 'Send 2 different answers — each one scores'); } },
  { id: 'fast', emoji: '⚡', get name() { return L('Brzo!', 'Quick!'); }, get hint() { return L('Samo 12 sekundi — prvo što ti padne na pamet', 'Only 12 seconds — first thing that comes to mind'); } },
  { id: 'oneword', emoji: '☝️', get name() { return L('Jedna reč', 'One word'); }, get hint() { return L('Odgovor od samo jedne reči', 'One-word answers only'); } },
  { id: 'herd', emoji: '🐏', get name() { return L('Veliko stado', 'Big flock'); }, get hint() { return L('Najveća grupa: +1 za svakog člana (do +5)', 'Biggest group: +1 per member (up to +5)'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g?.tw) ?? TWISTS[0];
const writeMs = (tw) => (tw === 'fast' ? 12 : tw === 'double' ? randStep(40, 50, 5) : randStep(25, 40, 5)) * 1000;

// 🔤 „Na slovo“: kategorija + slovo za koje većina ima isti, očigledan odgovor.
const LETTERS = () => byLang({ sr: [
  ['Životinja', 'KMZSLPJO'], ['Voće', 'JKBMTG'], ['Povrće', 'KPLB'], ['Grad u Srbiji', 'NKSBZP'], ['Država', 'FINAKSG'],
  ['Žensko ime', 'MAJS'], ['Muško ime', 'MNSD'], ['Jelo', 'PSGB'], ['Stvar u kuhinji', 'KTV'], ['Sport', 'FTKORP'],
  ['Zanimanje', 'LPKVU'], ['Boja', 'ZPCBLR'], ['Reka', 'DSM'], ['Piće', 'KPSV'], ['Deo tela', 'NRGO'], ['Stvar u školi', 'SKTO'],
], en: [
  ['An animal', 'CDEHLMPSTZG'], ['A fruit', 'BPAMSG'], ['A vegetable', 'CPBOL'], ['A country', 'FISCGNA'], ['A city', 'LPBMR'],
  ['A girl’s name', 'SEJA'], ['A boy’s name', 'JMTD'], ['A food', 'PCBS'], ['A sport', 'FTBGRS'], ['A job', 'DTPFC'],
  ['A colour', 'BPGROY'], ['Something in the kitchen', 'FKSP'], ['A drink', 'CTWJ'], ['A body part', 'HNEF'], ['Something at school', 'BPDT'],
] }).flatMap(([cat, letters]) => [...letters].map((ch) => ({ prompt: L(`${cat} na slovo ${ch}?`, `${cat} beginning with ${ch}?`), letter: ch })));

// 🔢 „Brojevi“: odgovor je broj, poredi se samo broj („tri“ = „3“ = „3 sata“).
const NUMBERS = () => byLang({ sr: [
  'Broj od 1 do 10?', 'Srećan broj?', 'Koliko sati sna je dovoljno?', 'Idealan broj dece?', 'Koliko kašičica šećera u kafu?',
  'U koliko sati se ruča?', 'Koliko jaja ide u omlet?', 'Koliko dana traje savršen odmor?', 'Do koliko godina je čovek mlad?',
  'Koliko ćevapa ide u jednu porciju?', 'Koliko kafa dnevno je normalno?', 'U koliko sati se ide na spavanje?', 'Najlepši mesec u godini (broj od 1 do 12)?',
  'Koliko ljudi treba za dobru žurku?', 'Ocena za ponedeljak, od 1 do 5?', 'Broj od 1 do 100?', 'Koliko minuta kašnjenja je u redu?',
  'Koliko ti je godina u duši?', 'Koliko parčadi pice pojedeš kad si baš gladan/na?', 'Koliko kućnih ljubimaca je previše?',
  'U koliko sati počinje pravi izlazak?', 'Koliko puta nedeljno ideš u prodavnicu?', 'Koliko dugo (u minutima) traje savršeno tuširanje?',
  'Koliko godina je idealno za venčanje?', 'Koliko dana bez telefona bi izdržao/la?',
], en: [
  'A number from 1 to 10?', 'A lucky number?', 'How many hours of sleep is enough?', 'Ideal number of children?', 'How many sugars in your tea?',
  'What time is lunch?', 'How many eggs in an omelette?', 'How many days is the perfect holiday?', 'Up to what age are you still young?',
  'How many cups of coffee a day is normal?', 'What time do you go to bed?', 'Best month of the year (a number from 1 to 12)?',
  'How many people make a good party?', 'Rate Mondays from 1 to 5?', 'A number from 1 to 100?', 'How many minutes late is OK?',
  'How old are you at heart?', 'How many slices of pizza when you’re really hungry?', 'How many pets is too many?',
  'What time does a proper night out start?', 'How many times a week do you go to the shops?', 'How long (in minutes) is the perfect shower?',
  'What is the ideal age to get married?', 'How many days could you last without your phone?', 'How many hours of TV a day is too much?',
] });
const NUM = {
  sr: { nula: 0, jedan: 1, jedna: 1, jedno: 1, dva: 2, dve: 2, tri: 3, cetiri: 4, pet: 5, sest: 6, sedam: 7, osam: 8, devet: 9, deset: 10, jedanaest: 11, dvanaest: 12, petnaest: 15, dvadeset: 20, trideset: 30, cetrdeset: 40, pedeset: 50, sto: 100 },
  en: { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100 },
};
// Prvi broj u odgovoru (cifre ili reč), npr. „oko 7h“ → 7, „tri“ → 3, „7,5“ → 7.5.
export function numOf(text) {
  const map = NUM[getLang()] ?? NUM.sr;
  const t = normalize(String(text).replace(/(\d)[,.](\d)/g, '$1p$2')).replace(/\b[a-z]+\b/g, (w) => (w in map ? ` ${map[w]} ` : w));
  const m = t.match(/\d+(?:p\d+)?/);
  return m ? Number(m[0].replace('p', '.')) : null;
}

// Da li odgovor poštuje pravilo runde.
function ruleError(g, text) {
  if (!bare(text)) return 'empty';
  if (g.tw === 'letter' && bare(text)[0] !== g.letter?.toLowerCase()) return 'letter';
  if (g.tw === 'numbers' && numOf(text) == null) return 'number';
  if (g.tw === 'oneword' && bare(text).includes(' ')) return 'oneword';
  return null;
}

export function start(ctx) {
  const rounds = randPick([4, 4, 5, 5, 6]);
  const twists = pickTwists('sheep', TWISTS, rounds);
  const lang = getLang();
  const main = pickFresh(`sheep:${lang}`, PROMPTS(), rounds);
  const letters = pickFresh(`sheep-letter:${lang}`, LETTERS(), rounds, (x) => x.prompt);
  const numbers = pickFresh(`sheep-num:${lang}`, NUMBERS(), rounds);
  ctx.state.game = {
    id: 'sheep', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds, step: 'intro',
    // Za svaku rundu: preokret + pitanje iz odgovarajućeg bazena.
    _plan: twists.map((t, i) => ({
      tw: t.id,
      ...(t.id === 'letter' ? letters[i] : { prompt: t.id === 'numbers' ? numbers[i] : main[i] }),
    })),
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  const plan = g._plan[(g.round - 1) % g._plan.length];
  Object.assign(g, { prompt: plan.prompt, tw: plan.tw, letter: plan.letter ?? null, answered: [], half: [], _answers: {}, result: null, step: 'write' });
  g.ids = ctx.activePlayers().map((p) => p.id);
  const ms = writeMs(g.tw);
  startTimer(ctx, g, ms);
  ctx.sound('go');
  ctx.broadcast();
  ctx.after(ms, () => reveal(ctx, g.round));
}

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (type !== 'answer' || g.step !== 'write' || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids.includes(from)) return;
  if (g.answered.includes(from)) return;
  const text = String(payload.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  // Emoji, samo znakovi ili pogrešno slovo: telefon dobija poruku (a ne lažno „poslato“).
  const why = ruleError(g, text);
  const mine = g._answers[from] ?? [];
  const dup = g.tw === 'double' && mine.length && sameKey(g, mine[0], text);
  if (why || dup) { ctx.sendTo(from, 'sheep-bad', { nonce: g.nonce, round: g.round, why: why ?? 'same', n: mine.length }); return; }
  g._answers[from] = [...mine, text];
  const need = g.tw === 'double' ? 2 : 1;
  if (g._answers[from].length >= need) g.answered.push(from);
  else g.half.push(from);
  ctx.sound('pass');
  if (g.ids.every((id) => g.answered.includes(id) || !ctx.player(id)?.connected)) reveal(ctx, g.round);
  else ctx.broadcast();
}

const cap = (t) => t.charAt(0).toLocaleUpperCase() + t.slice(1);
// Ključ za poređenje: u rundi „Brojevi“ samo broj, inače tekst bez člana.
const keyIn = (g, text) => (g.tw === 'numbers' ? String(numOf(text) ?? bare(text)) : bare(text));
const sameKey = (g, a, b) => (g.tw === 'numbers' ? keyIn(g, a) === keyIn(g, b) : sameAnswer(bare(a), bare(b)) || bare(a) === bare(b));

// Grupe „skoro istih“ odgovora. Tekst grupe je oblik koji je najviše njih napisalo.
// entries: [[igrač, tekst], …] — u rundi „Dva odgovora“ isti igrač ima dva unosa (u različitim grupama).
function groupAnswers(g, entries) {
  const groups = [];
  for (const [id, text] of entries) {
    const k = keyIn(g, text);
    const grp = groups.find((x) => x.keys.some((y) => y === k || (g.tw !== 'numbers' && sameAnswer(y, k))));
    if (grp) { if (!grp.ids.includes(id)) grp.ids.push(id); grp.keys.push(k); grp.texts.push(text); } else groups.push({ ids: [id], keys: [k], texts: [text] });
  }
  return groups.map((x) => {
    if (g.tw === 'numbers') return { text: x.keys[0], ids: x.ids };
    const count = (t) => x.texts.filter((y) => bare(y) === bare(t)).length;
    const best = [...x.texts].sort((a, b) => count(b) - count(a))[0];
    return { text: cap(best.replace(/[.!?]+$/, '')), ids: x.ids };
  });
}

// Bodovanje runde (po preokretu). Vraća { gained, sheep }.
export function score(tw, list) {
  const top = list[0]?.ids.length ?? 0;
  const gained = {};
  const add = (id, n) => { gained[id] = (gained[id] ?? 0) + n; };
  if (tw === 'reverse') {
    // Obrnuto: sam sa odgovorom +2, najveće stado (2+) −1, ostali 0.
    for (const grp of list) for (const id of grp.ids) add(id, grp.ids.length === 1 ? 2 : grp.ids.length === top ? -1 : 0);
    return { gained, sheep: null };
  }
  const topPts = tw === 'herd' ? Math.min(5, top) : tw === 'double' ? 2 : 3;
  for (const grp of list) {
    const pts = grp.ids.length === top && top > 1 ? topPts : grp.ids.length > 1 ? 1 : 0;
    for (const id of grp.ids) add(id, pts);
  }
  // Crna ovca: jedini igrač koji se ni sa kim nije poklopio (dok se ostali jesu).
  const all = [...new Set(list.flatMap((x) => x.ids))];
  const loners = all.filter((id) => !list.some((x) => x.ids.length > 1 && x.ids.includes(id)));
  const sheep = loners.length === 1 && top > 1 ? loners[0] : null;
  if (sheep) gained[sheep] = -1;
  return { gained, sheep };
}

// Koliko traje otkrivanje grupa (pa crna ovca) — da i telefoni pokažu rezultat tek tada.
const revealMs = (n) => 250 + n * REVEAL_STEP + 300;

function reveal(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'write') return;
  ctx.clearTimers();
  stopTimer(g);
  const entries = Object.entries(g._answers).flatMap(([id, list]) => list.map((text) => [id, text]));
  const list = groupAnswers(g, entries).sort((a, b) => b.ids.length - a.ids.length);
  const { gained, sheep } = score(g.tw, list);
  for (const [id, pts] of Object.entries(gained)) {
    const p = ctx.player(id);
    if (p) p.score += pts;
  }
  g.result = { groups: list, sheep, gained, ms: revealMs(list.length) };
  g.step = 'reveal';
  ctx.broadcast();
  // Grupe se otkrivaju od najmanje ka najvećoj (tik po grupi), pa — BEEE — crna ovca.
  revealSound(ctx, list.length);
  if (sheep) ctx.after(revealMs(list.length) - 100, () => baa(ctx));
  ctx.after(7000 + list.length * REVEAL_STEP, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

// „Beeee“: kratki tonovi koji drhte gore-dole (online: zvuk ide preko stanja, pa jedan zvuk).
function baa(ctx) {
  if (ctx.online) { ctx.sound('out'); return; }
  for (let i = 0; i < 9; i++) ctx.after(i * 50, () => ctx.sound('blip', { freq: (i % 2 ? 410 : 470) - i * 8 }));
}

// Tekst koji je upisao igrač, skraćen za spisak „posle runde“.
const cut = (text, n = 40) => { const ch = [...String(text ?? '')]; return ch.length > n ? `${ch.slice(0, n - 1).join('').trimEnd()}…` : ch.join(''); };

// Spisak „posle runde“ na telefonu čeka da prođe otkrivanje na ekranu (isto kašnjenje kao blok rezultata).
export const roundDelay = (g) => g.result?.ms ?? 0;
// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'write' ? g.ids.filter((id) => !g.answered.includes(id)) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Isto što TV pokazuje po grupama: odgovor i koliko ih je tako odgovorilo („3×“); crna ovca dobija 🐑.
export function roundNote(g, p) {
  const r = g.result;
  if (!r || !g.ids?.includes(p.id)) return '';
  const mine = (r.groups ?? []).filter((grp) => grp.ids?.includes(p.id));
  if (!mine.length) return `💤 ${L('bez odgovora', 'no answer')}`;
  // „Dva odgovora“: oba staju u isti opis, pa su kraći.
  const text = (grp) => esc(cut(grp.text, mine.length > 1 ? 18 : 40));
  const sheep = r.sheep === p.id;
  const list = mine.map((grp) => `${L(`„${text(grp)}“`, `“${text(grp)}”`)}${sheep ? '' : ` ${grp.ids.length}×`}`).join(' · ');
  return sheep ? `🐑 ${L('crna ovca', 'black sheep')}: ${list}` : list;
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return intro(hero(), L(`${g.rounds} pitanja · nema tačnog odgovora, samo — šta misli većina? · pazi na preokrete 🌀`, `${g.rounds} questions · there is no right answer, only — what does the majority think? · watch out for twists 🌀`));
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>${twistBadge(twistOf(g), g.step === 'write')}`;
  const q = `<h1 class="big-question">${esc(g.prompt)}</h1>`;
  if (g.step === 'write') {
    const ask = g.tw === 'reverse' ? L('Upiši odgovor koji <b>niko drugi</b> neće dati', 'Write an answer <b>nobody else</b> will give')
      : g.tw === 'double' ? L('Upiši <b>dva</b> odgovora koja će dati <b>većina</b>', 'Write <b>two</b> answers <b>most people</b> will give')
        : L('Upiši odgovor koji će dati <b>većina</b>', 'Write the answer <b>most people</b> will give');
    const mark = (id) => (g.answered.includes(id) ? '✅' : g.half?.includes(id) ? '☝️' : '🤔');
    return `
      <section data-twist="${g.tw ?? 'classic'}" class="talk-live">${label}${q}
        <p class="rules">${ask} · ${g.answered.length}/${g.ids.length}</p>
        ${timerHost(g)}
        <div class="flock ${g.ids.length > 6 ? 'many' : ''}">${g.ids.map((id, i) => {
          // Svaki igrač je ovca: ko odgovori — ovca poskoči i nasmeje se (nov element = skok samo za nju).
          const st = g.answered.includes(id) ? 'in' : g.half?.includes(id) ? 'half' : 'wait';
          return `<span class="flock-slot" style="--i:${i}"><span class="flock-sheep ${st}" data-key="${st}">${sheepArt({ mood: st === 'in' ? 'happy' : '' })}<b class="flock-tag">${P(players, id)?.avatar ?? ''}</b><i class="flock-mark">${mark(id)}</i></span><small>${esc(P(players, id)?.name ?? '')}</small></span>`;
        }).join('')}</div>
      </section>`;
  }
  const r = g.result;
  const n = r.groups.length;
  const top = r.groups[0]?.ids.length ?? 0;
  const rev = g.tw === 'reverse';
  const cls = (grp) => (rev
    ? (grp.ids.length === 1 ? 'top' : grp.ids.length === top ? 'flock' : '')
    : `${grp.ids.length === top && top > 1 ? 'top' : ''} ${grp.ids.includes(r.sheep) && grp.ids.length === 1 ? 'sheep' : ''}`);
  return `
    <section data-twist="${g.tw ?? 'classic'}" class="talk-live sheep-reveal ${n > 5 ? 'tight' : n <= 3 ? 'roomy' : ''}" style="--late:${r.ms}ms">${label}${q}
      ${n ? '' : `<p class="rules">${L('Niko nije odgovorio 🦗', 'Nobody answered 🦗')}</p>`}
      <div class="groups" style="--n:${n}">${r.groups.map((grp, i) => `
        <div class="group ${cls(grp)}" style="--i:${i}">
          <span class="group-text">${esc(grp.text)}</span>
          <span class="group-who herd">${grp.ids.map((id, j) => {
            // Stado: po jedna ovca za svakog igrača u grupi (dotrče jedna za drugom); crna ovca je crna, pod reflektorom.
            const lone = !rev && id === r.sheep && grp.ids.length === 1;
            const win = rev ? grp.ids.length === 1 : grp.ids.length === top && top > 1;
            return `<span class="herd-sheep ${lone ? 'lone' : ''} ${win ? 'win' : ''}" style="--j:${j}">${lone ? spot() : ''}${sheepArt({ black: lone, mood: lone ? 'sad' : win ? 'happy' : '' })}<b>${P(players, id)?.avatar ?? ''}</b>${lone ? burstWord(L('BEEE!', 'BAAA!'), 'white') : ''}</span>`;
          }).join('')}</span>
          <b>${grp.ids.length}×</b>
        </div>`).join('')}</div>
      ${r.sheep ? `<h2 class="sheep-title" style="--late:${r.ms}ms"><span class="baa">${L('BEEE!', 'BAAA!')}</span> <span class="sheep-ico">${sheepArt({ black: true, mood: 'sad' })}</span> ${L('Crna ovca', 'Black sheep')}: ${P(players, r.sheep)?.avatar ?? ''} ${esc(P(players, r.sheep)?.name ?? '')} (−1)</h2>` : ''}
    </section>`;
}

export function onPrivate(pc, type, payload) {
  const g = pc.state.game;
  if (type !== 'sheep-bad' || !g || payload.nonce !== g.nonce || payload.round !== g.round) return;
  pc.local.bad = { key: `${payload.nonce}:${payload.round}`, why: payload.why };
  // Odbijeno — vrati polje (u rundi „Dva odgovora“ ostaje prvi odgovor koji je prošao).
  pc.local.sent = (pc.local.sent ?? []).slice(0, payload.n ?? 0);
  pc.render();
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  if (g.step === 'intro') return introPhone(hero(), L('Ne razmišljaj šta TI misliš — nego šta misle SVI 😉', 'Don’t think what YOU think — think what EVERYONE thinks 😉'));
  const key = `${g.nonce}:${g.round}`;
  if (local.key !== key) { local.key = key; local.draft = {}; local.sent = []; }
  const cheer = reactBar(L('Navijaj:', 'Cheer:'));
  const badge = twistBadge(twistOf(g));
  if (!g.ids?.includes(id)) return `<section class="tap-zone intro"><div class="huge">👀</div><h2>${L('Gledaš ovu rundu', 'You’re watching this round')}</h2><p class="muted">${esc(g.prompt ?? '')}</p>${cheer}</section>`;
  if (g.step === 'write') {
    const need = g.tw === 'double' ? 2 : 1;
    const sent = local.sent ?? [];
    // Posle osvežavanja telefon ne zna svoj prvi odgovor, ali domaćin javlja da je stigao (g.half).
    const count = Math.max(sent.length, g.half?.includes(id) ? 1 : 0);
    if (g.answered?.includes(id) || count >= need) {
      return `<section class="tap-zone intro"><div class="huge sheep-big hop">${sheepArt({ mood: 'happy' })}</div><h2>${sent.length ? sent.map(esc).join(' · ') : '✅'}</h2><p class="muted">${g.tw === 'reverse' ? L('Nadaš se da niko nije isto mislio…', 'Hoping nobody thought the same…') : L('Nadaš se da ste isto mislili…', 'Hoping you all thought the same…')}</p>${timerPhone(g, local)}${cheer}</section>`;
    }
    const bad = local.bad?.key === key ? local.bad.why : null;
    const why = {
      empty: L('Napiši odgovor rečima (emoji i znakovi ne mogu da se uporede) 🙂', 'Write your answer in words (emoji and symbols can’t be compared) 🙂'),
      letter: L(`Odgovor mora da počne slovom ${g.letter} 🔤`, `Your answer must start with ${g.letter} 🔤`),
      number: L('Upiši broj 🔢', 'Type a number 🔢'),
      oneword: L('Samo jedna reč! ☝️', 'Just one word! ☝️'),
      same: L('Drugi odgovor mora da bude drugačiji ✌️', 'Your second answer must be different ✌️'),
    };
    const second = g.tw === 'double' && count === 1;
    return `
      <section class="tap-zone talk-phone">
        ${badge}
        <h2>${esc(g.prompt)}</h2>
        ${timerPhone(g, local)}
        ${second ? `<p class="muted">${sent[0] ? `1. ${esc(sent[0])} · ` : ''}${L('sad drugi odgovor:', 'now your second answer:')}</p>` : ''}
        ${bad && why[bad] ? `<p class="error">${why[bad]}</p>` : ''}
        ${textForm(local, { name: 'g-answer', placeholder: g.tw === 'reverse' ? L('Nešto što niko drugi neće reći', 'Something nobody else will say') : L('Šta će reći većina?', 'What will most people say?'), button: L('Pošalji', 'Send'), max: 40, mode: g.tw === 'numbers' ? 'decimal' : 'text' })}
      </section>`;
  }
  const r = g.result;
  const pts = r?.gained?.[id] ?? 0;
  const sheep = r?.sheep === id;
  const title = sheep ? L('Ti si crna ovca!', 'You’re the black sheep!')
    : g.tw === 'reverse' ? (pts > 0 ? L('Jedini/a si — bravo!', 'Only you — well done!') : pts < 0 ? L('Upao/la si u stado!', 'Stuck in the flock!') : L('Niste baš originalni', 'Not very original'))
      : pts >= 3 ? L('Misliš kao većina!', 'You think like the majority!') : pts ? L('Niste sami', 'You’re not alone') : L('Sam/a sa svojim odgovorom', 'Alone with your answer');
  // Rezultat na telefonu stiže tek kad ga TV otkrije.
  return `
    <section class="tap-zone result">
${pc.state.online ? `<div class="b2-wait" aria-hidden="true" style="--late:${r?.ms ?? 0}ms; --since:${since(local, 'sheep-res', key)}"><i>🥁</i><span>${L('Brojimo odgovore…', 'Counting the answers…')}</span></div>` : ''}
      <div class="b2-late" style="--late:${r?.ms ?? 0}ms; --since:${since(local, 'sheep-res', key)}">
        <div class="huge ${sheep || pts >= 3 ? 'sheep-big' : ''}">${sheep ? `${sheepArt({ black: true, mood: 'sad' })}${burstWord(L('BEEE!', 'BAAA!'), 'white')}` : pts >= 3 ? `${sparks(12)}${sheepArt({ mood: 'happy' })}` : pts > 0 ? '👍' : pts < 0 ? '🙈' : '🤷'}</div>
        <h2>${title}</h2>
        <p class="pts-big">${pts > 0 ? '+' : ''}${pts}</p>
      </div>
    </section>`;
}

export function playerSubmit(pc, form) {
  const g = pc.state.game;
  if (form.dataset.form !== 'g-answer' || g.step !== 'write') return;
  const text = takeDraft(pc.local, 'g-answer').trim();
  if (!text) return;
  const key = `${g.nonce}:${g.round}`;
  const sent = pc.local.sent ?? [];
  const why = ruleError(g, text) ?? (sent.length && sameKey(g, sent[0], text) ? 'same' : null);
  if (why) { pc.local.bad = { key, why }; pc.render(); return; }
  pc.local.bad = null;
  pc.local.sent = [...sent, text];
  pc.send('answer', { nonce: g.nonce, round: g.round, text });
  pc.render();
}
