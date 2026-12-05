// Automatske probe za igre sa pitanjima, glasanjem i crtanjem. Tri bota sa poznatim ponašanjem,
// pa poeni moraju tačno da se slože.
//   python3 -m http.server 4180 &
//   node tests/social.cjs <igra> [http://localhost:4180] [folder-za-slike]
//   igra: liar | sheep | closest | who | imposter | memory | draw | all
//   (+ liar-tw | liar-tw2 | sheep-tw | closest-tw | who-tw: nametnuti preokreti, vidi VARIANT)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const GAME = process.argv[2] || 'all';
const BASE = process.argv[3] || 'http://localhost:4180';
const SHOTS = process.argv[4] || null;
const FLAG = `&${process.env.LUDNICA_NET || 'local'}`;
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'js', 'games', f), 'utf8');
const norm = (t) => String(t).toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Tačni odgovori iz samih fajlova igara.
const LIAR = Object.fromEntries([...src('liar.js').matchAll(/^\s*\['(.+?)', '(.+?)'(?:, '.+?')?\],?$/gm)].map((m) => [m[1], m[2]]));
const CLOSEST = Object.fromEntries([...src('closest.js').matchAll(/\['(.+?)', (\d+)\]/g)].map((m) => [m[1], Number(m[2])]));

// Varijante: [igra, dodatak adresi domaćina] (npr. nametnuti preokreti, vidi pickTwists u common.js).
const VARIANT = {
  liar: ['liar', '&twist=off'], sheep: ['sheep', '&twist=off'], who: ['who', '&twist=off'], closest: ['closest', '&twist=off'],
  'liar-tw': ['liar', '&twist=letter,funny,numbers,short,master'],
  'liar-tw2': ['liar', '&twist=master,short,fast,numbers'],
  'sheep-tw': ['sheep', '&twist=reverse,letter,double,numbers,oneword,herd'],
  'who-tw': ['who', '&twist=double,self,blind,pair,notself,least'],
  'closest-tw': ['closest', '&twist=under,range,zone,crowd,double,hint'],
  draw: ['draw', '&twist=off'], 'draw-tw': ['draw', '&twist=oneline,mono,limit'], 'draw-tw2': ['draw', '&twist=thick,nohint,blind'],
  imposter: ['imposter', '&twist=off'], 'imposter-tw': ['imposter', '&twist=none,knows,laps,three'],
};

async function setup(variant, browser) {
  const [game, extra] = VARIANT[variant] ?? [variant, ''];
  const context = await browser.newContext();
  const errors = [];
  const watch = (page, label) => page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  const host = await context.newPage();
  await host.setViewportSize({ width: 1440, height: 900 });
  watch(host, 'host');
  await host.goto(`${BASE}/?host${FLAG}&autoready&only&speed=0.3${extra}`);
  const code = (await host.locator('.room-code').innerText()).replace(/\s/g, '');
  const bots = [];
  for (const [i, name] of ['Đorđe', 'Mika', 'Žika'].entries()) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    watch(page, name);
    await page.goto(`${BASE}/?room=${code}${FLAG}`);
    await page.fill('input[name=name]', name);
    await page.locator('.avatar-pick').nth(i + 1).click();
    await page.click('button[type=submit]');
    await page.waitForSelector('.center-card');
    bots.push({ name, page });
  }
  await host.click(`[data-game=${game}]`);
  await host.click('[data-action=start]');
  return { host, bots, errors };
}

const send = async (page, form, text) => {
  await page.fill(`form[data-form=${form}] input`, String(text));
  await page.press(`form[data-form=${form}] input`, 'Enter');
};
const roundOf = async (page) => Number((await page.locator('.round-label').first().innerText().catch(() => '')).match(/(\d+)\//)?.[1] ?? 0);
const podium = async (host) => Object.fromEntries((await host.locator('.podium-spot').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' '))))
  .map((t) => [t.match(/Đorđe|Mika|Žika/)?.[0], Number(t.match(/(-?\d+) p/)?.[1])]));

// --- 🤥 🐑 🎯 👀: broj rundi je nasumičan, a preokret runde se čita sa table (data-twist) ---
const roundTotal = async (host) => Number((await host.locator('.round-label').first().innerText()).match(/\/(\d+)/)?.[1] ?? 0);
const twistOn = (host) => host.locator('.talk-live[data-twist]').first().getAttribute('data-twist');
const atRound = (host, r) => host.waitForSelector(`.talk-live .round-label:text-matches("Runda ${r}/", "i")`, { timeout: 30000 });
const expectError = (page, text, errors, what) => page.waitForSelector(`.error:has-text("${text}")`, { timeout: 5000 }).catch(() => errors.push(`${what}: nema greške „${text}“`));
const zero = () => ({ 'Đorđe': 0, Mika: 0, 'Žika': 0 });

async function liarRounds({ host, bots, errors }) {
  const exp = zero();
  const seen = [];
  const shown = (t) => bots[0].page.evaluate(async (x) => (await import('/js/games/liar.js')).shown(x), t);
  for (let r = 1, total = 1; r <= total; r++) {
    await atRound(host, r);
    total = await roundTotal(host);
    const tw = await twistOn(host);
    seen.push(tw);
    const tag = 'ABCDEFG'[r - 1];
    await bots[0].page.waitForSelector('form[data-form=g-lie]', { timeout: 30000 });
    const q = (await bots[0].page.locator('.talk-phone h2').innerText()).trim();
    if (!LIAR[q]) errors.push(`nema odgovora za: ${q}`);
    const letter = tw === 'letter' ? (await bots[0].page.locator('.liar-letter b').innerText()).trim().toLowerCase() : '';
    if (tw === 'letter' && !(await shown(LIAR[q])).startsWith(letter)) errors.push(`runda ${r}: istina ne počinje slovom ${letter}`);
    // Pravila preokreta (telefon odmah javi).
    if (tw === 'short') { await send(bots[2].page, 'g-lie', 'tri duge reči'); await expectError(bots[2].page, 'Najviše 2 reči', errors, `runda ${r}`); }
    if (tw === 'letter') { await send(bots[2].page, 'g-lie', `${letter === 'q' ? 'w' : 'q'}rong`); await expectError(bots[2].page, 'mora da počne slovom', errors, `runda ${r}`); }
    if (tw === 'numbers') { await send(bots[2].page, 'g-lie', 'bez broja'); await expectError(bots[2].page, 'mora biti broj', errors, `runda ${r}`); }
    await send(bots[2].page, 'g-lie', LIAR[q]);
    await expectError(bots[2].page, 'tačan odgovor', errors, `runda ${r}: istina nije odbijena`);
    if (/^\d+$/.test(LIAR[q])) {
      const words = ['nula', 'jedan', 'dva', 'tri', 'četiri', 'pet', 'šest', 'sedam', 'osam', 'devet', 'deset', 'jedanaest'];
      if (words[LIAR[q]]) {
        await send(bots[2].page, 'g-lie', words[LIAR[q]]);
        await bots[2].page.waitForSelector('form[data-form=g-lie]', { timeout: 3000 }).catch(() => errors.push(`runda ${r}: „${words[LIAR[q]]}“ nije odbijeno`));
      }
    }
    const base = ['Đorđeva laž', 'Mikina izmišljotina', 'Žikina bajka'];
    const lies = base.map((b, i) => (tw === 'short' ? `${['Đorđelaž', 'Mikapriča', 'Žikavic'][i]} ${tag}`
      : tw === 'numbers' ? `${b} ${1001 + i}` : tw === 'letter' ? `${letter}${b} ${tag}` : `${b} ${tag}`));
    for (const [i, lie] of lies.entries()) await send(bots[i].page, 'g-lie', lie);
    for (const [i, target] of [[0, LIAR[q]], [1, lies[0]], [2, lies[1]]]) {
      const p = bots[i].page;
      await p.waitForSelector('[data-g=vote]', { timeout: 20000 });
      await p.locator('[data-g=vote]', { hasText: await shown(target) }).first().click();
    }
    if (tw === 'funny') {
      const label = await shown(lies[2]);
      for (const i of [0, 1]) { await bots[i].page.waitForSelector('[data-g=funny]', { timeout: 5000 }); await bots[i].page.locator('[data-g=funny]', { hasText: label }).first().click(); }
      await bots[2].page.waitForSelector('[data-g=funny]', { timeout: 5000 });
      if (await bots[2].page.locator('[data-g=funny]', { hasText: label }).count()) errors.push(`runda ${r}: Žika vidi svoju laž među smešnima`);
      await bots[2].page.click('[data-g=funny][data-v=""]');
      exp['Žika'] += 1;
    }
    const fooled = tw === 'master' ? 2 : 1;
    exp['Đorđe'] += 2 + fooled;
    exp.Mika += fooled;
    if (SHOTS && r <= 2) { await host.waitForSelector('.answer-list.reveal'); await host.waitForTimeout(500); await host.screenshot({ path: `${SHOTS}/s-liar-${r}-${tw}.png` }); }
    await host.waitForSelector('.answer-list.reveal', { timeout: 20000 });
  }
  console.log(`  preokreti: ${seen.join(', ')}`);
  return exp;
}

async function sheepRounds({ host, bots, errors }) {
  const exp = zero();
  const seen = [];
  const same = [['Pljeskavica', 'пљескавицу'], ['Pica', 'pica!'], ['Ćevapi', 'cevapii'], ['Burek', 'бурек'], ['Sarma', 'sarmu'], ['Palačinke', 'palacinke']];
  const add = (d, m, z) => { exp['Đorđe'] += d; exp.Mika += m; exp['Žika'] += z; };
  for (let r = 1, total = 1; r <= total; r++) {
    await atRound(host, r);
    total = await roundTotal(host);
    const tw = await twistOn(host);
    seen.push(tw);
    const [D, M, Z] = bots.map((b) => b.page);
    await D.waitForSelector('form[data-form=g-answer]', { timeout: 30000 });
    await send(Z, 'g-answer', '🍕🍕');
    await expectError(Z, 'rečima', errors, `runda ${r}: emoji`);
    if (tw === 'letter') {
      const l = (await D.locator('.talk-phone h2').innerText()).match(/slovo (\S)\?/)?.[1] ?? '?';
      await send(Z, 'g-answer', `${l === 'X' ? 'Y' : 'X'}abc`);
      await expectError(Z, 'mora da počne slovom', errors, `runda ${r}`);
      await send(D, 'g-answer', `${l}abc`); await send(M, 'g-answer', `${l.toLowerCase()}abc!`); await send(Z, 'g-answer', `${l}zzzzzz`);
      add(3, 3, -1);
    } else if (tw === 'numbers') {
      await send(Z, 'g-answer', 'nema');
      await expectError(Z, 'Upiši broj', errors, `runda ${r}`);
      await send(D, 'g-answer', 'tri'); await send(M, 'g-answer', '3'); await send(Z, 'g-answer', '7');
      add(3, 3, -1);
    } else if (tw === 'oneword') {
      await send(Z, 'g-answer', 'dve reči');
      await expectError(Z, 'jedna reč', errors, `runda ${r}`);
      await send(D, 'g-answer', 'Pica'); await send(M, 'g-answer', 'pica'); await send(Z, 'g-answer', 'Kupus');
      add(3, 3, -1);
    } else if (tw === 'double') {
      await send(D, 'g-answer', 'Pica'); await send(D, 'g-answer', 'pica');
      await expectError(D, 'drugačiji', errors, `runda ${r}`);
      await send(D, 'g-answer', 'Burek');
      await send(M, 'g-answer', 'pica!'); await send(M, 'g-answer', 'Sarma');
      await send(Z, 'g-answer', 'Sarma'); await send(Z, 'g-answer', 'Kupus');
      add(2, 4, 2);
    } else {
      await send(D, 'g-answer', same[r - 1][0]); await send(M, 'g-answer', same[r - 1][1]); await send(Z, 'g-answer', 'Kupus');
      if (tw === 'reverse') add(-1, -1, 2);
      else if (tw === 'herd') add(2, 2, -1);
      else add(3, 3, -1);
    }
    await host.waitForSelector('.groups', { timeout: 20000 });
    if (SHOTS && r <= 2) { await host.waitForTimeout(1500); await host.screenshot({ path: `${SHOTS}/s-sheep-${r}-${tw}.png` }); }
    await host.waitForSelector(`.round-label:text-matches("Runda ${r + 1}/", "i"), .final`, { timeout: 30000 });
  }
  console.log(`  preokreti: ${seen.join(', ')}`);
  return exp;
}

// Ista pravila kao u closest.js (score), da proba zna koliko poena treba.
function closestPts(tw, a, vals) {
  const names = Object.keys(vals);
  const rows = names.map((n) => {
    const v = vals[n];
    // Opseg širi od samog odgovora ne važi (kao promašaj).
    if (tw === 'range') { const inside = v[0] <= a && a <= v[1]; const wide = inside && v[1] - v[0] > Math.max(1, Math.abs(a)); return { n, out: inside && !wide ? 0 : 1, diff: inside ? v[1] - v[0] : Math.min(Math.abs(v[0] - a), Math.abs(v[1] - a)), v: 0 }; }
    return { n, v, diff: Math.abs(v - a), out: tw === 'under' && v > a ? 1 : 0 };
  }).sort((x, y) => (x.out - y.out) || (x.diff - y.diff));
  rows.forEach((x, i) => { x.place = x.out ? null : i + 1; });
  const avg = names.reduce((t, n) => t + (tw === 'range' ? 0 : vals[n]), 0) / names.length;
  const out = {};
  for (const x of rows) {
    out[x.n] = tw === 'zone' ? (x.diff <= a * 0.1 ? 3 : x.diff <= a * 0.25 ? 1 : 0)
      : tw === 'crowd' ? (x.diff < Math.abs(avg - a) ? 2 : 0) + (x.place === 1 ? 1 : 0)
        : x.out ? 0 : ([3, 2, 1][x.place - 1] ?? 0) * (tw === 'double' ? 2 : 1);
  }
  return out;
}

async function closestRounds({ host, bots, errors }) {
  const exp = zero();
  const seen = [];
  const dots = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); // srpski zapis: tačka razdvaja hiljade
  for (let r = 1, total = 1; r <= total; r++) {
    await atRound(host, r);
    total = await roundTotal(host);
    const tw = await twistOn(host);
    seen.push(tw);
    await bots[0].page.waitForSelector('form[data-form=g-num], form[data-form=g-range]', { timeout: 30000 });
    const q = (await bots[0].page.locator('.talk-phone h2').innerText()).trim();
    const a = CLOSEST[q];
    if (a == null) errors.push(`nema odgovora za: ${q}`);
    if (tw === 'hint') {
      const d = Number((await bots[0].page.locator('.closest-hint b').innerText()).trim());
      if (d !== String(a).length) errors.push(`runda ${r}: trag ${d} cifara, a odgovor je ${a}`);
    }
    let vals;
    if (tw === 'range') {
      vals = { 'Đorđe': [Math.max(0, a - 1), a + 1], Mika: [0, a * 3 + 10], 'Žika': [a * 2 + 5, a * 3 + 5] };
      for (const b of bots) {
        await b.page.fill('form[data-form=g-range] [name=g-lo]', String(vals[b.name][0]));
        await b.page.fill('form[data-form=g-range] [name=g-hi]', String(vals[b.name][1]));
        await b.page.click('form[data-form=g-range] button');
      }
    } else {
      vals = { 'Đorđe': a, Mika: tw === 'under' ? Math.floor(a * 0.9) : Math.round(a * 1.1) + 1, 'Žika': a * 2 + 5 };
      for (const b of bots) await send(b.page, 'g-num', b.name === 'Mika' ? dots(vals.Mika) : vals[b.name]);
    }
    const pts = closestPts(tw, a, vals);
    for (const n of Object.keys(exp)) exp[n] += pts[n];
    await host.waitForSelector('.answer-big', { timeout: 20000 });
    if (SHOTS && r <= 2) { await host.waitForTimeout(1500); await host.screenshot({ path: `${SHOTS}/s-closest-${r}-${tw}.png` }); }
    await host.waitForSelector(`.round-label:text-matches("Runda ${r + 1}/", "i"), .final`, { timeout: 30000 });
  }
  console.log(`  preokreti: ${seen.join(', ')}`);
  return exp;
}

async function whoRounds({ host, bots, errors }) {
  const exp = zero();
  const seen = [];
  const vote = async (i, on) => {
    const p = bots[i].page;
    await p.waitForSelector('[data-g=vote]', { timeout: 30000 });
    await p.locator('[data-g=vote]', { hasText: on }).first().click();
  };
  const classic = async () => { for (const [i, on] of [[0, 'Mika'], [1, 'Žika'], [2, 'Mika']]) await vote(i, on); exp['Đorđe'] += 2; exp['Žika'] += 2; };
  for (let r = 1, total = 1; r <= total; r++) {
    await atRound(host, r);
    total = await roundTotal(host);
    const tw = await twistOn(host);
    seen.push(tw);
    await bots[0].page.waitForSelector('[data-g=vote]', { timeout: 30000 });
    if (tw === 'double') {
      for (const [i, a, b] of [[0, 'Mika', 'Žika'], [1, 'Žika', 'Đorđe'], [2, 'Mika', 'Žika']]) { await vote(i, a); await vote(i, b); }
      // Žika 3, Mika 2, Đorđe 1 → svako ima po jedan glas za Žiku: +1
      for (const n of Object.keys(exp)) exp[n] += 1;
    } else if (tw === 'self') {
      await classic();
      for (const [i, n] of [[0, 0], [1, 2], [2, 0]]) {
        await bots[i].page.waitForSelector('[data-g=guess]', { timeout: 5000 });
        await bots[i].page.click(`[data-g=guess][data-v="${n}"]`);
      }
      // Mika dobija 2 glasa, Žika 1, Đorđe 0 → pogodili Đorđe i Mika
      exp['Đorđe'] += 1; exp.Mika += 1;
    } else if (tw === 'pair') {
      const names = (await bots[0].page.locator('[data-g=vote]').allInnerTexts()).map((t) => t.match(/Đorđe|Mika|Žika/)?.[0]);
      if (names.length !== 2) errors.push(`runda ${r}: 🆚 ${names.length} kandidata`);
      for (const i of [0, 1, 2]) await vote(i, names[0]);
      for (const n of Object.keys(exp)) exp[n] += 2;
    } else if (tw === 'notself') {
      for (const [i, b] of bots.entries()) {
        await b.page.waitForSelector('[data-g=vote]', { timeout: 30000 });
        if ((await b.page.locator('[data-g=vote]').allInnerTexts()).some((t) => t.includes(b.name))) errors.push(`runda ${r}: ${b.name} može da glasa za sebe`);
        void i;
      }
      await classic();
    } else {
      if (tw === 'blind') {
        if (!(await host.locator('h1.who-hidden').count())) errors.push(`runda ${r}: pitanje se vidi pre glasanja`);
        if (!(await bots[0].page.locator(".talk-phone h2.who-hidden").count())) errors.push(`runda ${r}: telefon vidi pitanje`);
      }
      await classic();
    }
    await host.waitForSelector('.bars', { timeout: 20000 });
    if (tw === 'blind' && (await host.locator('h1.who-hidden').count())) errors.push(`runda ${r}: pitanje se ne vidi na kraju`);
    if (SHOTS && r <= 2) { await host.waitForTimeout(2000); await host.screenshot({ path: `${SHOTS}/s-who-${r}-${tw}.png` }); }
    await host.waitForSelector(`.round-label:text-matches("Runda ${r + 1}/", "i"), .final`, { timeout: 30000 });
  }
  console.log(`  preokreti: ${seen.join(', ')}`);
  return exp;
}

const scenarios = {
  // Đorđe glasa istinu, Mika poveruje Đorđu, Žika Miki; Žika prvo pokuša da pošalje istinu (odbija se).
  // Svi odgovori se na ekranu prikazuju isto (mala slova, bez kvačica) — tekst za klik se računa istom funkcijom.
  // Broj rundi je nasumičan (3–5); preokret runde čita sa table (data-twist).
  async liar(ctx) { return liarRounds(ctx); },
  'liar-tw': (ctx) => liarRounds(ctx),
  'liar-tw2': (ctx) => liarRounds(ctx),

  // Đorđe i Mika napišu „isto“ (različit padež, ćirilica, greška u kucanju) → grupa; Žika prvo pošalje emoji (odbija se).
  async sheep(ctx) { return sheepRounds(ctx); },
  'sheep-tw': (ctx) => sheepRounds(ctx),

  async closest(ctx) { return closestRounds(ctx); },
  'closest-tw': (ctx) => closestRounds(ctx),

  async who(ctx) { return whoRounds(ctx); },
  'who-tw': (ctx) => whoRounds(ctx),

  // Botovi uporede reči: ko ima drugačiju reč, uljez je; ostali glasaju za njega, uljez pogodi reč (3–4 runde).
  // Ako su sve tri reči iste (preokret „nema uljeza“), svi glasaju „Nema uljeza“ (+2).
  'imposter-tw': (ctx) => scenarios.imposter(ctx),
  async imposter({ host, bots, errors }) {
    const expected = { 'Đorđe': 0, Mika: 0, 'Žika': 0 };
    await host.waitForSelector('.talk-live .round-label', { timeout: 30000 });
    const rounds = Number((await host.locator('.talk-live .round-label').innerText()).match(/\/(\d+)/)[1]);
    if (rounds < 3 || rounds > 4) errors.push(`rundi: ${rounds}`);
    for (let r = 1; r <= rounds; r++) {
      await host.waitForSelector(`.talk-live .round-label:text-matches("Runda ${r}/", "i")`, { timeout: 30000 });
      const twist = await host.locator('.talk-live[data-twist]').getAttribute('data-twist').catch(() => '?');
      const words = {};
      for (const b of bots) {
        await b.page.waitForSelector('.secret-word', { timeout: 20000 });
        words[b.name] = (await b.page.locator('.secret-word').innerText()).trim();
      }
      const counts = Object.values(words).reduce((c, w) => ({ ...c, [w]: (c[w] ?? 0) + 1 }), {});
      // Asocijacije: ko je na redu, stiska „Rekao/la sam“ (broji se koliko poteza je bilo).
      let turns = 0;
      while (!(await host.locator('.talk-live h1:has-text("Ko je uljez")').count())) {
        for (const b of bots) if (await b.page.locator('[data-g=said]').count()) { await b.page.click('[data-g=said]').then(() => { turns += 1; }).catch(() => {}); }
        await host.waitForTimeout(80);
      }
      if (twist === 'laps' && turns < 5) errors.push(`runda ${r}: dva kruga, a samo ${turns} poteza`);
      if (SHOTS && r === 1) await host.screenshot({ path: `${SHOTS}/s-imposter-vote.png` });
      if (Object.keys(counts).length === 1) {
        // Svi imaju istu reč → nema uljeza: svi glasaju „Nema uljeza“, svako +2.
        for (const b of bots) {
          await b.page.waitForSelector('[data-g=vote][data-v=none]', { timeout: 10000 });
          await b.page.click('[data-g=vote][data-v=none]');
        }
        await host.waitForSelector('.imp-reveal.no-imp', { timeout: 15000 }).catch(() => errors.push(`runda ${r}: TV ne kaže da nije bilo uljeza`));
        for (const b of bots) expected[b.name] += 2;
        console.log(`  runda ${r} (${twist}): svi imaju „${Object.keys(words)[0] && words[bots[0].name]}“ → nema uljeza`);
        continue;
      }
      const word = Object.keys(counts).find((w) => counts[w] === 2);
      const imp = Object.keys(words).find((n) => words[n] !== word);
      if (!word || !imp) { errors.push(`runda ${r}: reči ${JSON.stringify(words)}`); return expected; }
      for (const b of bots) {
        await b.page.waitForSelector('[data-g=vote]', { timeout: 10000 });
        const target = b.name === imp ? bots.find((x) => x.name !== imp).name : imp;
        await b.page.locator('[data-g=vote]', { hasText: target }).first().click();
      }
      const impPage = bots.find((b) => b.name === imp).page;
      await impPage.waitForSelector('form[data-form=g-guess]', { timeout: 15000 });
      await send(impPage, 'g-guess', word.toLowerCase());
      await impPage.waitForSelector('.imp-sent, .result', { timeout: 5000 }).catch(() => errors.push(`runda ${r}: uljez ne vidi da je poslao`));
      await host.waitForSelector('.talk-live h1.escaped, .talk-live h1.caught', { timeout: 15000 });
      const text = await host.locator('.talk-live').innerText();
      if (!text.includes(imp)) errors.push(`runda ${r}: TV ne otkriva ${imp}`);
      // Glasači za uljeza +2; uljez: nijedan izbegnut glas, ali pogodio reč +2.
      for (const b of bots) expected[b.name] += 2;
      console.log(`  runda ${r} (${twist}): reč ${word}, uljez ${imp} (${words[imp]}) → uhvaćen, pogodio reč`);
    }
    return expected;
  },

  // Ceo niz se par sekundi vidi na tabli pa nestane: proba ga čita sa table dok stoji.
  // Niz raste 4, 5, 6, 7, 7; simbol se računa samo na svom mestu (ceo niz +2, bar pola +1).
  // Đorđe ponovi savršeno, Mika zameni prva dva, Žika ukuca sve isti simbol.
  async memory({ host, bots }) {
    const expected = { 'Đorđe': 0, Mika: 0, 'Žika': 0 };
    await host.evaluate(() => {
      window.__mem = {};
      // Ceo niz stoji na tabli odjednom (.mem-show) pa nestane — pamtimo ga po rundi dok se vidi.
      // MutationObserver (a ne tajmer): tabla u pozadinskoj kartici ne sme da propusti niz.
      const grab = () => {
        const r = document.querySelector('.round-label')?.textContent.match(/(\d+)\//)?.[1];
        if (!r) return;
        const row = document.querySelectorAll('.mem-show .sym');
        if (row.length) window.__mem[r] = [...row].map((x) => x.textContent.trim());
      };
      new MutationObserver(grab).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
      grab(); // ako je niz već na tabli
    });
    const lengths = [];
    for (let r = 1; r <= 5; r++) {
      await host.waitForSelector(`.talk-live .round-label:text-matches("Runda ${r}/", "i")`, { timeout: 30000 });
      if (SHOTS && r === 2) { await host.waitForSelector('.mem-show .sym'); await host.screenshot({ path: `${SHOTS}/s-memory-flash.png` }); }
      await bots[2].page.waitForSelector('.sym-btn', { timeout: 30000 });
      const shown = await host.evaluate((k) => window.__mem[k] ?? [], String(r));
      // Bez niza bi botovi kucali prazno i proba bi tek posle 30 s pala na isključenom „Pošalji“.
      if (shown.length < 3) throw new Error(`runda ${r}: niz nije pročitan sa table (${shown.length} simbola)`);
      const seq = shown;
      const mika = [seq[1], seq[0], ...seq.slice(2)];
      const pool = await bots[2].page.locator('.sym-btn').allInnerTexts();
      const zika = Array(seq.length).fill(pool.find((s) => s !== seq[0]) ?? pool[0]);
      for (const [i, s] of [[0, seq], [1, mika], [2, zika]]) {
        const p = bots[i].page;
        await p.waitForSelector('.sym-btn', { timeout: 30000 });
        for (const sym of s) await p.locator('.sym-btn', { hasText: sym }).first().click();
        await p.click('[data-g=send]');
      }
      lengths.push(seq.length);
      const hits = (s) => s.filter((x, k) => x === seq[k]).length;
      const pts = (s) => (hits(s) === seq.length ? 2 : hits(s) * 2 >= seq.length ? 1 : 0);
      expected['Đorđe'] += 2;
      expected.Mika += pts(mika);
      expected['Žika'] += pts(zika);
      await host.waitForSelector('.talk-live .results', { timeout: 20000 });
      if (SHOTS && r === 5) { await host.waitForTimeout(2500); await host.screenshot({ path: `${SHOTS}/s-memory.png` }); }
    }
    console.log(`  dužine nizova: ${lengths.join(', ')}`);
    if (lengths.join() !== '4,5,6,7,7') throw new Error(`nizovi treba da budu 4, 5, 6, 7, 7 (dobijeno ${lengths.join(', ')})`);
    return expected;
  },

  // Crtač povuče par linija; jedan pogađa pogrešno pa tačno, drugi odmah tačno.
  // Težina reči (★/★★/★★★) i preokret se čitaju sa table; ograničeni potezi moraju stvarno da važe.
  'draw-tw': (ctx) => scenarios.draw(ctx),
  'draw-tw2': (ctx) => scenarios.draw(ctx),
  async draw({ host, bots, errors }) {
    const expected = { 'Đorđe': 0, Mika: 0, 'Žika': 0 };
    for (let r = 1; r <= 3; r++) {
      await host.waitForSelector(`.draw-live .round-label:text-matches("Runda ${r}/", "i")`, { timeout: 30000 });
      let drawer = null;
      for (let k = 0; k < 50 && !drawer; k++) {
        for (const b of bots) if (await b.page.locator('#draw-canvas').count()) drawer = b;
        if (!drawer) await host.waitForTimeout(100);
      }
      await drawer.page.waitForFunction(() => !document.querySelector('.secret-word')?.textContent.includes('…'));
      const word = (await drawer.page.locator('.secret-word').innerText()).trim();
      const twist = await host.locator('.draw-live').getAttribute('data-twist');
      const tier = await host.locator('.draw-side .draw-tier').getAttribute('data-tier');
      const cap = twist === 'oneline' ? 1 : twist === 'limit' ? Number((await host.locator('.draw-cap b').innerText()).split('/')[1]) : 0;
      if (twist === 'mono' && (await drawer.page.locator('.swatch').count()) !== 2) errors.push(`runda ${r}: bez boja, a ima ${await drawer.page.locator('.swatch').count()} boja`);
      if (twist === 'blind' && !(await drawer.page.locator('.blind-note').count())) errors.push(`runda ${r}: naslepo bez natpisa`);
      const box = await drawer.page.locator('#draw-canvas').boundingBox();
      for (const [x1, y1, x2, y2] of [[0.2, 0.2, 0.8, 0.2], [0.5, 0.2, 0.5, 0.8], [0.2, 0.8, 0.8, 0.8]]) {
        await drawer.page.mouse.move(box.x + box.width * x1, box.y + box.height * y1);
        await drawer.page.mouse.down();
        await drawer.page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, { steps: 12 });
        await drawer.page.mouse.up();
      }
      const want = cap ? Math.min(cap, 3) : 3;
      await host.waitForFunction((n) => document.querySelectorAll('.drawing.tv polyline').length >= n, want, { timeout: 5000 })
        .catch(() => errors.push(`runda ${r}: crtež nije stigao na TV`));
      await host.waitForTimeout(400);
      const lines = await host.locator('.drawing.tv polyline').evaluateAll((els) => els.map((e) => [e.getAttribute('stroke'), e.getAttribute('stroke-width')]));
      if (lines.length !== want) errors.push(`runda ${r} (${twist}): na TV-u ${lines.length} poteza, očekivano ${want}`);
      if (twist === 'thick' && lines.some(([, w]) => w !== '34')) errors.push(`runda ${r}: debela olovka, a debljine ${lines.map((l) => l[1])}`);
      if (twist === 'mono' && lines.some(([c]) => c !== '#111111')) errors.push(`runda ${r}: bez boja, a boje ${lines.map((l) => l[0])}`);
      const guessers = bots.filter((b) => b !== drawer);
      // Skoro tačno (dve greške ili reč u frazi): TV ne sme da ispiše pokušaj, pogađač vidi „blizu“.
      const w = norm(word);
      const close = w.length >= 5 ? `${w[0]}${w[1] === 'q' ? 'z' : 'q'}${w[2] === 'x' ? 'z' : 'x'}${w.slice(3)}` : `veliki ${w}`;
      await send(guessers[0].page, 'g-guess', close);
      await guessers[0].page.waitForSelector('.draw-note.close', { timeout: 5000 }).catch(() => errors.push(`runda ${r}: pogađač ne vidi „blizu“ za ${close}`));
      const feed = await host.locator('.guess-feed').innerText();
      if (!/blizu/i.test(feed) || feed.toLowerCase().includes(close)) errors.push(`runda ${r}: TV ispisuje skoro tačan pokušaj: ${feed}`);
      await send(guessers[0].page, 'g-guess', 'nešto pogrešno');
      await host.waitForTimeout(200);
      if (SHOTS && r === 1) await host.screenshot({ path: `${SHOTS}/s-draw.png` });
      await send(guessers[1].page, 'g-guess', word.toLowerCase());
      await host.waitForTimeout(250);
      await send(guessers[0].page, 'g-guess', word.toLowerCase());
      // Teška reč (i „bez pomoći“): svaki pogađač +1; srednja i teška: crtač +1.
      const extra = (tier === 'hard' ? 1 : 0) + (twist === 'nohint' ? 1 : 0);
      expected[guessers[1].name] += 3 + extra;
      expected[guessers[0].name] += 2 + extra;
      expected[drawer.name] += 2 + (tier === 'easy' ? 0 : 1); // +1 po pogađaču (najviše +3)
      await host.waitForSelector('.draw-live h1.accent', { timeout: 20000 });
      console.log(`  runda ${r}: crta ${drawer.name}, reč ${word} (${tier}, ${twist})`);
    }
    return expected;
  },
};

(async () => {
  const browser = await chromium.launch();
  const games = GAME === 'all' ? Object.keys(scenarios) : [GAME];
  let failed = false;
  for (const game of games) {
    const ctx = await setup(game, browser);
    let expected = {};
    try {
      expected = await scenarios[game](ctx);
      await ctx.host.waitForSelector('.final', { timeout: 60000 });
      await ctx.host.waitForTimeout(900);
      const got = await podium(ctx.host);
      for (const [name, pts] of Object.entries(expected)) if (got[name] !== pts) ctx.errors.push(`${name}: očekivano ${pts}, dobijeno ${got[name]}`);
      console.log(`${game}: ${JSON.stringify(got)} ${ctx.errors.length ? '❌' : 'OK ✅'}`);
    } catch (e) {
      ctx.errors.push(e.message.split('\n')[0]);
    }
    if (ctx.errors.length) { failed = true; console.error(`${game} GREŠKE:`, ctx.errors); }
    await ctx.host.context().close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
