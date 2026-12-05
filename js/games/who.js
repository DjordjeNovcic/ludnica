// 👀 Ko bi pre?
// Pitanje o društvu („Ko bi prvi preživeo zombi apokalipsu?“). Svi anonimno glasaju za
// nekoga iz sobe (može i za sebe). Poene dobijaju oni koji su glasali kao većina (+2).
// Ko je za koga glasao ostaje tajna (`_votes`) — na otkrivanju se vidi samo koliko je ko dobio glasova.
import { esc, shuffle } from '../ui.js';
import { L, byLang, getLang } from '../i18n.js';
import { P, intro, introPhone, pickFresh, pickTwists, randPick, randStep, reactBar, REVEAL_STEP, revealSound, since, startTimer, stopTimer, timerHost, timerPhone, twistBadge } from './common.js';
import { ballotBox, sparks, spot } from '../art/bfx.js';
import { kingCrown } from '../art/who.js';

export const meta = {
  id: 'who',
  get name() { return L('Ko bi pre?', 'Most Likely To'); },
  emoji: '👀',
  min: 3,
  get rules() { return L('Pitanje o vama — svi <b>anonimno glasaju</b> za nekog iz sobe. Ko glasa <b>kao većina</b> dobija <b>+2</b>.', 'A question about you lot — everyone <b>votes anonymously</b> for someone in the room. Vote <b>with the majority</b> to get <b>+2</b>.'); },
};

// Crtež umesto emotikona na uvodnom ekranu (TV i telefon).
const hero = () => ({ ...meta, emoji: `<span class="intro-art ia-who">👀${kingCrown()}</span>` });

const MAJORITY = 2;
const PROMPTS = () => byLang({ sr: [
  'Ko bi preživeo zombi apokalipsu?',
  'Ko bi potrošio dobitak na lotu za mesec dana?',
  'Ko bi zaspao na sopstvenoj žurci?',
  'Ko bi se izgubio sa GPS-om u ruci?',
  'Ko bi postao slavan na internetu — iz pogrešnog razloga?',
  'Ko bi zaboravio sopstveni rođendan?',
  'Ko bi pojeo nešto što je palo na pod?',
  'Ko bi prvi rekao „Jesam li vam rekao?!“',
  'Ko bi otišao na more bez kupaćeg?',
  'Ko bi se rasplakao na crtanom filmu?',
  'Ko bi ostao poslednji na žurci?',
  'Ko bi se cenkao čak i u Ikei?',
  'Ko bi zakasnio na sopstveno venčanje?',
  'Ko bi vrištao zbog pauka?',
  'Ko bi greškom poslao poruku pogrešnoj osobi?',
  'Ko bi tetovirao nešto zbog opklade?',
  'Ko bi se izvukao od kazne za parking samo pričom?',
  'Ko bi odgledao celu seriju za jednu noć?',
  'Ko bi dao otkaz i otišao da putuje po svetu?',
  'Ko bi u 3 ujutru pisao bivšoj/bivšem?',
  'Ko bi bio izbačen iz muzeja?',
  'Ko bi najduže preživeo na pustom ostrvu?',
  'Ko bi pojeo poslednje parče pice bez pitanja?',
  'Ko bi izguglao simptome i zaključio da umire?',
  'Ko bi se svađao sa navigacijom u kolima?',
  'Ko bi napravio Instagram profil svom ljubimcu?',
  'Ko bi pobedio u plesnom duelu?',
  'Ko bi započeo razgovor sa strancem u liftu?',
  'Ko bi slagao da je pročitao knjigu?',
  'Ko bi otkazao dogovor pet minuta pre?',
  'Ko ima najviše nepročitanih poruka?',
  'Ko bi učestvovao u rijaliti programu?',
  'Ko bi postao milioner?',
  'Ko bi pevao karaoke a da ga niko nije pitao?',
  'Ko bi plakao na tuđoj svadbi?',
  'Ko bi u restoranu naručio najčudnije jelo?',
  'Ko šalje glasovne poruke od pet minuta?',
  'Ko bi napravio 200 selfija da dobije jedan dobar?',
  'Ko najgore čuva tajnu?',
  'Ko ima najveći nered u sobi?',
  'Ko bi doručkovao hladnu picu?',
  'Ko bi udomio deset mačaka?',
  'Ko bi prvi nastradao u horor filmu?',
  'Ko bi aktivirao požarni alarm dok kuva?',
  'Ko bi ukrao bade-mantil iz hotela?',
  'Ko bi se smejao u najozbiljnijem trenutku?',
  'Ko bi izgubio telefon dok ga drži u ruci?',
  'Ko bi radije hodao sat vremena nego pitao za put?',
  'Ko bi pokušao da pomazi medveda?',
  'Ko bi pobedio u buljenju?',
  'Ko bi zaboravio gde je parkirao?',
  'Ko bi pričao sa biljkama?',
  'Ko bi se vratio sa letovanja sa novim naglaskom?',
  'Ko bi prespavao požarni alarm?',
  'Ko bi se sprijateljio sa obezbeđenjem u klubu?',
  'Ko bi posle izlaska jeo burek u četiri ujutru?',
  'Ko bi doneo rakiju na poslovni sastanak?',
  'Ko bi zapevao sa trubačima na svadbi?',
  'Ko bi se posvađao sa taksistom?',
  'Ko bi rekao „samo još jedno piće“ i ostao do jutra?',
  'Ko bi se najduže spremao za izlazak?',
  'Ko bi prvi pobegao iz kuće strave?',
  'Ko bi pojeo nešto ljuto samo da dokaže da može?',
  'Ko bi slučajno lajkovao staru sliku dok „špijunira“ nekoga?',
  'Ko bi pozvao bivšeg/bivšu na svadbu?',
], en: [
  'Who would survive a zombie apocalypse?',
  'Who would blow a lottery win in a month?',
  'Who would fall asleep at their own party?',
  'Who would get lost even with Google Maps open?',
  'Who would go viral for all the wrong reasons?',
  'Who would forget their own birthday?',
  'Who would eat something off the floor?',
  'Who would be first to say “I told you so”?',
  'Who would go on a beach holiday and forget their swimsuit?',
  'Who would cry at a cartoon?',
  'Who would be the last one standing at a party?',
  'Who would try to haggle at IKEA?',
  'Who would be late to their own wedding?',
  'Who would run screaming from a spider?',
  'Who would reply-all to the whole company by mistake?',
  'Who would get a tattoo on a dare?',
  'Who would talk their way out of a parking ticket?',
  'Who would binge an entire series in one night?',
  'Who would quit their job to travel the world?',
  'Who would text their ex at 3 a.m.?',
  'Who would get kicked out of a museum?',
  'Who would last longest on a desert island?',
  'Who would eat the last slice of pizza without asking?',
  'Who would google their symptoms and decide they’re dying?',
  'Who would argue with the satnav?',
  'Who would make an Instagram account for their pet?',
  'Who would win a dance battle?',
  'Who would start chatting to a stranger in a lift?',
  'Who would pretend to have read the book?',
  'Who would cancel plans five minutes before?',
  'Who has the most unread messages?',
  'Who would go on a reality TV show?',
  'Who would become a millionaire?',
  'Who would grab the karaoke mic without being asked?',
  'Who would cry at someone else’s wedding?',
  'Who would order the weirdest thing on the menu?',
  'Who sends five-minute voice messages?',
  'Who would take 200 selfies to get one good one?',
  'Who is worst at keeping a secret?',
  'Who has the messiest room?',
  'Who would eat cold pizza for breakfast?',
  'Who would adopt ten cats?',
  'Who would die first in a horror film?',
  'Who would set off the smoke alarm while cooking?',
  'Who would steal the hotel bathrobe?',
  'Who would get the giggles at the worst possible moment?',
  'Who would lose their phone while holding it?',
  'Who would rather walk for an hour than ask for directions?',
  'Who would try to pet a bear?',
  'Who would win a staring contest?',
  'Who would forget where they parked?',
  'Who talks to their plants?',
  'Who would come back from holiday with a new accent?',
  'Who would sleep through a fire alarm?',
  'Who would make friends with the bouncer?',
  'Who would eat a kebab at 4 a.m. after a night out?',
  'Who would say “just one more drink” and stay until sunrise?',
  'Who takes the longest to get ready to go out?',
  'Who would be first to run out of a haunted house?',
  'Who would eat something far too spicy just to prove a point?',
  'Who would accidentally like an old photo while stalking someone?',
  'Who would invite their ex to their wedding?',
  'Who would start a conga line at a wedding?',
  'Who would get into an argument with a taxi driver?',
  'Who would fight a seagull for their chips?',
] });

// 🌀 Preokreti (vidi pickTwists u common.js). Prvi je „klasika“.
const TWISTS = [
  { id: 'classic', weight: 2, emoji: '👀', get name() { return L('Klasika', 'Classic'); }, get hint() { return ''; } },
  { id: 'least', emoji: '🔻', get name() { return L('Ko NAJMANJE?', 'Who LEAST?'); }, get hint() { return L('Obrnuto pitanje — pažljivo čitaj!', 'Reversed question — read carefully!'); } },
  { id: 'double', emoji: '✌️', get name() { return L('Dupli glas', 'Double vote'); }, get hint() { return L('Glasaš za DVOJE · +1 za svaki glas kao većina', 'Vote for TWO people · +1 for each vote with the majority'); } },
  { id: 'self', emoji: '🪞', get name() { return L('Pogodi sebe', 'Guess yourself'); }, get hint() { return L('Posle glasanja pogodi koliko ćeš TI glasova dobiti: tačno +1', 'After voting, guess how many votes YOU will get: exact +1'); } },
  { id: 'blind', emoji: '🙈', get name() { return L('Naslepo', 'Blind vote'); }, get hint() { return L('Glasaš BEZ pitanja — pitanje se vidi tek na kraju!', 'Vote WITHOUT the question — it’s revealed at the end!'); } },
  { id: 'notself', emoji: '🚫', get name() { return L('Ne za sebe', 'Not yourself'); }, get hint() { return L('Ovog puta ne možeš da glasaš za sebe', 'This time you can’t vote for yourself'); } },
  { id: 'fast', emoji: '⚡', get name() { return L('Brzo!', 'Quick!'); }, get hint() { return L('Samo 8 sekundi — ne razmišljaj!', 'Only 8 seconds — don’t think!'); } },
  { id: 'pair', emoji: '🆚', get name() { return L('Ovo dvoje', 'These two'); }, get hint() { return L('Biraš samo između dvoje igrača', 'Choose between just two players'); } },
];
const twistOf = (g) => TWISTS.find((t) => t.id === g?.tw) ?? TWISTS[0];
const voteMs = (tw) => (tw === 'fast' ? 8 : tw === 'double' || tw === 'self' ? 25 : randStep(15, 25, 5)) * 1000;

// 🔻 „Ko NAJMANJE?“ — obrnuta pitanja.
const LEAST = () => byLang({ sr: [
  'Ko bi NAJMANJE verovatno zakasnio na avion?', 'Ko bi POSLEDNJI pojeo nešto što je palo na pod?', 'Ko NAJMANJE verovatno plače na filmovima?',
  'Ko bi POSLEDNJI skočio padobranom?', 'Ko bi NAJMANJE verovatno zaboravio nečiji rođendan?', 'Ko bi POSLEDNJI uzeo mikrofon na karaokama?',
  'Ko NAJMANJE verovatno ima nered u sobi?', 'Ko bi POSLEDNJI preživeo na pustom ostrvu?', 'Ko bi NAJMANJE verovatno slagao da bi se izvukao?',
  'Ko bi POSLEDNJI izgubio živce u redu u banci?', 'Ko NAJMANJE verovatno gleda horor filmove?', 'Ko bi POSLEDNJI ustao da igra na svadbi?',
  'Ko bi NAJMANJE verovatno dao otkaz bez plana?', 'Ko bi POSLEDNJI primetio da ima nešto među zubima?', 'Ko NAJMANJE verovatno odmah odgovara na poruke?',
  'Ko bi POSLEDNJI probao pečene skakavce?', 'Ko bi NAJMANJE verovatno postao influenser?', 'Ko bi POSLEDNJI pristao na tetovažu?',
  'Ko NAJMANJE verovatno zna gde mu je punjač?', 'Ko bi NAJMANJE verovatno odao tajnu?', 'Ko bi POSLEDNJI ustao ujutru na kampovanju?',
  'Ko bi NAJMANJE verovatno sam pojeo celu picu?', 'Ko bi POSLEDNJI poverovao u duhove?', 'Ko bi NAJMANJE verovatno postao političar?',
], en: [
  'Who is LEAST likely to miss a flight?', 'Who would be the LAST to eat something off the floor?', 'Who is LEAST likely to cry at a film?',
  'Who would be the LAST to go skydiving?', 'Who is LEAST likely to forget a birthday?', 'Who would be the LAST to grab the karaoke mic?',
  'Who is LEAST likely to have a messy room?', 'Who would be the LAST to survive on a desert island?', 'Who is LEAST likely to lie their way out of trouble?',
  'Who would be the LAST to lose their temper in a queue?', 'Who is LEAST likely to watch horror films?', 'Who would be the LAST to get up and dance at a wedding?',
  'Who is LEAST likely to quit their job without a plan?', 'Who would be the LAST to notice food in their teeth?', 'Who is LEAST likely to reply to messages straight away?',
  'Who would be the LAST to try fried grasshoppers?', 'Who is LEAST likely to become an influencer?', 'Who would be the LAST to agree to a tattoo?',
  'Who is LEAST likely to know where their charger is?', 'Who is LEAST likely to spill a secret?', 'Who would be the LAST to get up on a camping trip?',
  'Who is LEAST likely to eat a whole pizza alone?', 'Who would be the LAST to believe in ghosts?', 'Who is LEAST likely to become a politician?',
] });

export function start(ctx) {
  const rounds = randPick([4, 5, 5, 6]);
  const twists = pickTwists('who', TWISTS, rounds);
  const lang = getLang();
  const main = pickFresh(`who:${lang}`, PROMPTS(), rounds);
  const least = pickFresh(`who-least:${lang}`, LEAST(), rounds);
  ctx.state.game = {
    id: 'who', nonce: Math.random().toString(36).slice(2, 7), round: 0, rounds, step: 'intro',
    _plan: twists.map((t, i) => ({ tw: t.id, prompt: t.id === 'least' ? least[i] : main[i] })),
  };
  ctx.broadcast();
  ctx.after(6000, () => nextRound(ctx));
}

function nextRound(ctx) {
  const g = ctx.state.game;
  g.round += 1;
  const plan = g._plan[(g.round - 1) % g._plan.length];
  const ids = ctx.activePlayers().map((p) => p.id);
  let tw = plan.tw;
  if ((tw === 'notself' || tw === 'double') && ids.length < 3) tw = 'classic';
  const blind = tw === 'blind';
  Object.assign(g, {
    tw, prompt: blind ? null : plan.prompt, _prompt: plan.prompt, voted: [], guessed: [], _votes: {}, _guess: {}, _gained: {}, result: null, step: 'vote', ids,
    // 🆚 dva nasumična kandidata
    cands: tw === 'pair' ? shuffle(ids).slice(0, 2) : null,
  });
  const ms = voteMs(tw);
  startTimer(ctx, g, ms);
  ctx.sound('go');
  ctx.broadcast();
  ctx.after(ms, () => reveal(ctx, g.round));
}

// Za koga sme da se glasa u ovoj rundi.
const candidatesFor = (g, voter) => (g.cands ?? g.ids).filter((id) => !(g.tw === 'notself' && id === voter));
const done = (ctx, g) => g.ids.every((id) => !ctx.player(id)?.connected || (Object.hasOwn(g._votes, id) && (g.tw !== 'self' || Object.hasOwn(g._guess, id))));

export function onMessage(ctx, from, type, payload) {
  const g = ctx.state.game;
  if (!g || payload?.nonce !== g.nonce || payload.round !== g.round || !g.ids?.includes(from)) return;
  // Telefon posle osvežavanja ne zna svoje poene — pita.
  if (type === 'pts' && g.step === 'reveal') { sendPts(ctx, g, from); return; }
  if (g.step !== 'vote') return;
  if (type === 'vote' && !(Object.hasOwn(g._votes, from))) {
    const ok = candidatesFor(g, from);
    const on = (Array.isArray(payload.on) ? payload.on : [payload.on]).map(String);
    if (on.length !== (g.tw === 'double' ? 2 : 1) || new Set(on).size !== on.length || !on.every((x) => ok.includes(x))) return;
    g._votes[from] = on;
    g.voted.push(from);
  } else if (type === 'guess' && g.tw === 'self' && (Object.hasOwn(g._votes, from)) && !(Object.hasOwn(g._guess, from))) {
    const n = Math.round(Number(payload.n));
    if (!(n >= 0 && n <= g.ids.length)) return;
    g._guess[from] = n;
    g.guessed.push(from);
  } else return;
  ctx.sound('pass');
  if (done(ctx, g)) reveal(ctx, g.round);
  else ctx.broadcast();
}

const sendPts = (ctx, g, id) => ctx.sendTo(id, 'who-pts', { nonce: g.nonce, round: g.round, pts: g._gained[id] ?? 0, voted: Object.hasOwn(g._votes, id) });

// Bodovanje (po preokretu): tally = koliko je ko dobio glasova; gained = poeni glasača.
export function score(tw, votes, guesses = {}) {
  const tally = {};
  for (const list of Object.values(votes)) for (const on of list) tally[on] = (tally[on] ?? 0) + 1;
  const top = Math.max(0, ...Object.values(tally));
  const winners = top > 0 ? Object.keys(tally).filter((id) => tally[id] === top) : [];
  const gained = {};
  const per = tw === 'double' ? 1 : MAJORITY;
  for (const [voter, list] of Object.entries(votes)) {
    const hits = top > 1 ? list.filter((on) => winners.includes(on)).length : 0;
    gained[voter] = Math.min(hits, tw === 'double' ? 2 : 1) * per;
  }
  // 🪞 tačno pogođen broj sopstvenih glasova +1
  const selfHit = Object.keys(guesses).filter((id) => guesses[id] === (tally[id] ?? 0));
  for (const id of selfHit) gained[id] = (gained[id] ?? 0) + 1;
  return { tally, top, winners, gained, selfHit };
}

// Stubići rastu jedan po jedan (od najmanjeg), pa kruna — tek tada telefoni pokažu poene.
const revealMs = (n) => 250 + n * REVEAL_STEP + 300;

function reveal(ctx, round) {
  const g = ctx.state.game;
  if (g.round !== round || g.step !== 'vote') return;
  ctx.clearTimers();
  stopTimer(g);
  const { tally, top, winners, gained, selfHit } = score(g.tw, g._votes, g.tw === 'self' ? g._guess : {});
  for (const [id, pts] of Object.entries(gained)) {
    const p = ctx.player(id);
    if (p) p.score += pts;
  }
  g._gained = gained;
  const rows = Object.keys(tally).length + (g.cands ? g.cands.filter((id) => !tally[id]).length : 0);
  // Javno je samo koliko je ko dobio glasova — ne i ko je za koga glasao (ni ko je dobio poene).
  g.result = { tally, winners, top, ms: revealMs(rows), selfHit: g.tw === 'self' ? selfHit : null };
  g.prompt = g._prompt;
  g.step = 'reveal';
  ctx.broadcast();
  for (const id of g.ids) sendPts(ctx, g, id);
  revealSound(ctx, rows);
  ctx.after(6500 + rows * REVEAL_STEP, () => (g.round < g.rounds ? nextRound(ctx) : ctx.finish()));
}

const promptOf = (g) => g.prompt ?? `🙈 ${L('Pitanje stiže posle glasanja…', 'The question comes after the vote…')}`;

// Ko se vidi na otkrivanju: svi koji su dobili glas (i oba kandidata u rundi „Ovo dvoje“).
const rowsOf = (g, r) => [...new Set([...Object.keys(r.tally ?? {}), ...(g.cands ?? [])])];
// Presuda runde (TV, i telefon u online sobi): ko je „izabran“, nerešeno, ili niko.
const verdictOf = (r, players, rows) => (r.top > 1 && r.winners.length === 1
  ? `<span class="who-crown-ico">${kingCrown()}</span> ${P(players, r.winners[0])?.avatar ?? ''} ${esc(P(players, r.winners[0])?.name ?? '')}!`
  : r.top > 1 ? `🤝 ${L('Nerešeno', 'It’s a tie')}: ${r.winners.map((id) => P(players, id)?.avatar ?? '').join(' ')}`
    : r.top === 1 && rows > 1 ? `🙃 ${L('Svako na svoju stranu — nema poena', 'Everyone voted differently — no points')}` : '');

const votesText = (n) => L(`${n} ${n % 10 === 1 && n % 100 !== 11 ? 'glas' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'glasa' : 'glasova'}`, `${n} ${n === 1 ? 'vote' : 'votes'}`);
// Spisak „posle runde“ na telefonu čeka da prođe otkrivanje na ekranu (isto kašnjenje kao blok rezultata).
export const roundDelay = (g) => g.result?.ms ?? 0;
// Glasanje je tajno: „+2“ uz ime bi odalo ko je glasao s većinom — spisak zato ne piše dobitak po igraču.
export const roundDeltas = false;
// Online soba (bez TV-a): na koga se još čeka — ko je završio vidi to pri dnu telefona (waitStrip u player.js).
export const waitingFor = (g) => (g.step === 'vote' ? g.ids.filter((id) => !g.voted.includes(id) || (g.tw === 'self' && !g.guessed?.includes(id))) : null);
// Online soba (bez TV-a): kratak opis uz svakog igrača u spisku „posle runde“ (vidi roundTable u player.js).
// Samo ono što je javno i na TV-u: koliko je ko dobio glasova (👑 najviše, 🤝 nerešeno) — ne i ko je za koga glasao.
export function roundNote(g, p) {
  const r = g.result;
  if (!r || !g.ids?.includes(p.id)) return '';
  const n = r.tally?.[p.id] ?? 0;
  const top = n > 1 && r.winners?.includes(p.id);
  const votes = n ? `${top ? (r.winners.length === 1 ? '👑 ' : '🤝 ') : ''}${votesText(n)}`
    : g.cands && !g.cands.includes(p.id) ? '' : L('bez glasova', 'no votes');
  const self = r.selfHit?.includes(p.id) ? `🪞 ${L('pogodio/la sebe', 'guessed own votes')}` : '';
  return [votes, self].filter(Boolean).join(' · ');
}

export function renderHost(ctx) {
  const g = ctx.state.game;
  const players = ctx.state.players;
  if (g.step === 'intro') return intro(hero(), L(`${g.rounds} pitanja · glasanje je tajno 🤫 · pazi na preokrete 🌀`, `${g.rounds} questions · the vote is secret 🤫 · watch out for twists 🌀`));
  const label = `<div class="round-label">${L('Runda', 'Round')} ${g.round}/${g.rounds}</div>${twistBadge(twistOf(g), g.step === 'vote')}`;
  const q = `<h1 class="big-question ${g.prompt ? '' : 'who-hidden'}">${esc(promptOf(g))}</h1>`;
  const chip = (id) => `<span class="avatar">${P(players, id)?.avatar ?? ''}</span><span class="name">${esc(P(players, id)?.name ?? '')}</span>`;
  if (g.step === 'vote') {
    const status = (id) => (g.voted.includes(id) && (g.tw !== 'self' || g.guessed.includes(id)) ? '🤫' : g.voted.includes(id) ? '🪞' : '🤔');
    return `
      <section data-twist="${g.tw ?? 'classic'}" class="talk-live">${label}${q}
        ${g.cands ? `<div class="who-vs">${chip(g.cands[0])}<b>🆚</b>${chip(g.cands[1])}</div>` : ''}
        <div class="vote-hero who-box">${ballotBox(g.voted.length)}</div>
        <p class="rules">${L('Glasajte na telefonu', 'Vote on your phones')} · ${g.voted.length}/${g.ids.length}</p>
        ${timerHost(g)}
        <ul class="player-row">${g.ids.map((id) => `<li class="player-chip ${status(id) === '🤫' ? 'cashed' : ''}">${chip(id)}<span>${status(id)}</span></li>`).join('')}</ul>
      </section>`;
  }
  const r = g.result;
  const max = Math.max(1, ...Object.values(r.tally));
  const rows = rowsOf(g, r).sort((a, b) => (r.tally[b] ?? 0) - (r.tally[a] ?? 0));
  const none = g.cands ? [] : g.ids.filter((id) => !r.tally[id]);
  const king = r.top > 1 && r.winners.length === 1 ? r.winners[0] : null;
  const verdict = verdictOf(r, players, rows.length);
  return `
    <section data-twist="${g.tw ?? 'classic'}" class="talk-live who-reveal" style="--late:${r.ms}ms">${label}${g.tw === 'blind' ? q.replace('big-question', 'big-question who-flip') : q}
      <div class="bars vbars ${rows.length > 6 ? 'many' : ''}" style="--n:${rows.length}">${rows.map((id, i) => `
        <div class="vcol ${r.top > 1 && r.winners.includes(id) ? 'win' : ''} ${id === king ? 'king' : ''}" style="--i:${i}; --h:${(((r.tally[id] ?? 0) / max) * 100).toFixed(1)}">
          ${id === king ? spot() : ''}
          <span class="vcol-top"><span class="avatar">${P(players, id)?.avatar ?? ''}</span>${id === king ? `${kingCrown()}${sparks(14)}` : ''}</span>
          <span class="vbar"><b>${r.tally[id] ?? 0}</b></span>
          <span class="name">${esc(P(players, id)?.name ?? '')}</span>
        </div>`).join('')}</div>
      ${none.length ? `<p class="muted who-none" style="--late:${r.ms - 300}ms">${L('Bez glasova', 'No votes')}: ${none.map((id) => P(players, id)?.avatar ?? '').join(' ')}</p>` : ''}
      ${r.selfHit ? `<p class="muted who-none" style="--late:${r.ms - 300}ms">🪞 ${L('Pogodili sebe (+1)', 'Guessed themselves (+1)')}: ${r.selfHit.length ? r.selfHit.map((id) => P(players, id)?.avatar ?? '').join(' ') : '—'}</p>` : ''}
      ${verdict ? `<h2 class="who-title" style="--late:${r.ms}ms">${verdict}</h2>` : ''}
    </section>`;
}

export function onPrivate(pc, type, payload) {
  const g = pc.state.game;
  if (type !== 'who-pts' || !g || payload.nonce !== g.nonce || payload.round !== g.round) return;
  pc.local.pts = { key: `${payload.nonce}:${payload.round}`, pts: payload.pts, voted: payload.voted };
  pc.render();
}

export function renderPlayer(pc) {
  const g = pc.state.game;
  const { local, id } = pc;
  const players = pc.state.players;
  if (g.step === 'intro') return introPhone(hero(), L('Niko ne vidi za koga si glasao/la 😇', 'Nobody can see who you voted for 😇'));
  const key = `${g.nonce}:${g.round}`;
  const cheer = reactBar(L('Navijaj:', 'Cheer:'));
  const badge = twistBadge(twistOf(g));
  if (!g.ids?.includes(id)) return `<section class="tap-zone intro"><div class="huge">👀</div><h2>${L('Gledaš ovu rundu', 'You’re watching this round')}</h2><p class="muted">${esc(promptOf(g))}</p>${cheer}</section>`;
  if (g.step === 'vote') {
    const voted = g.voted?.includes(id) || local.vote?.key === key;
    // 🪞 Drugi korak: koliko glasova misliš da ćeš dobiti?
    if (voted && g.tw === 'self' && !g.guessed?.includes(id) && local.guess !== key) {
      const most = g.ids.length;
      return `
      <section class="tap-zone talk-phone">
        ${badge}
        <h2>${L('Koliko glasova ćeš TI dobiti?', 'How many votes will YOU get?')} 🪞</h2>
        ${timerPhone(g, local)}
        <div class="who-nums">${Array.from({ length: most + 1 }, (_, n) => `<button class="choice" data-g="guess" data-v="${n}">${n}</button>`).join('')}</div>
      </section>`;
    }
    if (voted) {
      return `<section class="tap-zone intro"><div class="huge">🤫</div><h2>${L('Glasao/la si', 'You voted')}</h2><p class="muted">${L('Čekamo ostale…', 'Waiting for the others…')}</p>${timerPhone(g, local)}${cheer}</section>`;
    }
    const picked = local.pick?.key === key ? local.pick.on : null;
    return `
      <section class="tap-zone talk-phone">
        ${badge}
        <h2 class="${g.prompt ? '' : 'who-hidden'}">${esc(promptOf(g))}</h2>
        ${g.tw === 'double' ? `<p class="muted">${picked ? L('Izaberi još jednog', 'Pick one more') : L('Izaberi dvoje', 'Pick two people')}</p>` : ''}
        ${timerPhone(g, local)}
        <div class="throw-grid">${candidatesFor(g, id).map((pid) => `
          <button class="throw-target ${picked === pid ? 'picked' : ''}" data-g="vote" data-v="${esc(pid)}"><span class="avatar">${P(players, pid)?.avatar ?? ''}</span><span class="name">${esc(P(players, pid)?.name ?? '')}${pid === id ? L(' (ja)', ' (me)') : ''}</span></button>`).join('')}</div>
      </section>`;
  }
  const r = g.result;
  // Svoje poene telefon dobija tajno od domaćina (niko drugi ne sazna ko je glasao kao većina).
  const mine = local.pts?.key === key ? local.pts : null;
  if (!mine && local.askedPts !== key) { local.askedPts = key; pc.send('pts', { nonce: g.nonce, round: g.round }); }
  const pts = mine?.pts ?? 0;
  const me = r.top > 1 && r.winners.includes(id);
  // Online soba (bez TV-a): pitanje (u rundi „Naslepo“ se tek sad otkriva) i koga je većina izabrala.
  const verdict = pc.state.online && r.winners ? verdictOf(r, players, rowsOf(g, r).length) : '';
  return `
    <section class="tap-zone result">
      ${pc.state.online && g.prompt ? `<p class="muted">${esc(g.prompt)}</p>` : ''}
${pc.state.online ? `<div class="b2-wait" aria-hidden="true" style="--late:${r.ms}ms; --since:${since(local, 'who-res', key)}"><i>🥁</i><span>${L('Brojimo glasove…', 'Counting the votes…')}</span></div>` : ''}
      <div class="b2-late" style="--late:${r.ms}ms; --since:${since(local, 'who-res', key)}">
        <div class="huge ${me ? 'who-me' : ''}">${me ? `<span class="avatar">${P(players, id)?.avatar ?? '😳'}</span>${kingCrown()}${sparks(12)}` : pts ? '🎯' : '🤷'}</div>
        <h2>${me ? L('To si TI, po mišljenju većine!', 'It’s YOU, says the majority!') : pts ? L('Glasao/la si kao većina', 'You voted with the majority') : r.top > 1 ? L('Drugačije si mislio/la', 'You thought differently') : L('Nije bilo većine', 'There was no majority')}</h2>
        ${verdict && (!me || r.winners.length > 1) ? `<p class="muted">${verdict}</p>` : ''}
        ${mine?.voted ? `<p class="pts-big">+${pts}</p>` : ''}
      </div>
    </section>`;
}

export function playerTap(pc, event) {
  const g = pc.state.game;
  if (g.step !== 'vote') return;
  const key = `${g.nonce}:${g.round}`;
  const guess = event?.target?.closest?.('[data-g="guess"]');
  if (guess) {
    pc.local.guess = key;
    pc.send('guess', { nonce: g.nonce, round: g.round, n: Number(guess.dataset.v) });
    pc.render();
    return;
  }
  const btn = event?.target?.closest?.('[data-g="vote"]');
  if (!btn) return;
  const on = btn.dataset.v;
  if (g.tw === 'double') {
    const first = pc.local.pick?.key === key ? pc.local.pick.on : null;
    if (!first || first === on) { pc.local.pick = first === on ? null : { key, on }; pc.render(); return; }
    pc.local.vote = { key, on: [first, on] };
    pc.send('vote', { nonce: g.nonce, round: g.round, on: [first, on] });
    pc.render();
    return;
  }
  pc.local.vote = { key, on };
  pc.send('vote', { nonce: g.nonce, round: g.round, on });
  pc.render();
}
