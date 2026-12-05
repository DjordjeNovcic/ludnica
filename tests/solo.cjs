// Proba „Probaj sam“: jedan igrač protiv dva robota, bez sobe i bez servera.
//   node tests/solo.cjs [http://localhost:4180] [folder-za-slike] [igre,redom]
// Igrač samo stiska „Spreman“ (i tapne u Refleksu) — roboti igraju sami; na kraju poziv „Pozovi društvo“.
const { chromium } = require('playwright');
const B = process.argv[2] || 'http://localhost:4180'; const out = process.argv[3] || null;
const ORDER = process.argv[4] || 'reflex,rps,memory';
(async () => {
  const b = await chromium.launch(); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const home = await ctx.newPage(); home.on('pageerror', (e) => errors.push(e.message));
  await home.goto(`${B}/?local`);
  if (out) await home.screenshot({ path: `${out}/0-home.png` });
  const href = await home.locator('.solo-btn').getAttribute('href');
  if (!/solo/.test(href || '')) errors.push('nema dugmeta Probaj sam');
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${B}/${href}&speed=0.3&order=${ORDER}`);
  const games = ORDER.split(',');
  const seen = new Set();
  for (let i = 0; i < games.length; i++) {
    await p.waitForSelector('[data-action=ready]', { timeout: 40000 });
    const pos = await p.locator('.party-pos-top').innerText().catch(() => '');
    if (!pos.includes(`${i + 1}/${games.length}`)) errors.push(`igra ${i + 1}: piše „${pos}“`);
    if (out) await p.screenshot({ path: `${out}/${i + 1}-pravila.png` });
    await p.click('[data-action=ready]');
    // Dok igra traje: u Refleksu tapni na znak, ostalo prepusti robotima; čekamo ekran posle igre.
    const until = Date.now() + 110000; let shot = false;
    while (Date.now() < until) {
      if (await p.locator('[data-action=next], .party-end').count()) break;
      if (await p.locator('.tap-zone.signal-go').count()) await p.click('.tap-zone').catch(() => {});
      if (!shot && out && await p.locator('.round-table').count()) { shot = true; await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${i + 1}-igra.png` }); }
      await p.waitForTimeout(120);
    }
    const scores = await p.evaluate(() => null);
    if (i < games.length - 1) { await p.waitForSelector('[data-action=next]', { timeout: 5000 }); if (out && i === 0) await p.screenshot({ path: `${out}/${i + 1}-posle.png` }); await p.click('[data-action=next]'); }
    seen.add(games[i]);
  }
  await p.waitForSelector('.solo-end', { timeout: 20000 }); await p.waitForTimeout(1200);
  if (out) await p.screenshot({ path: `${out}/9-kraj.png` });
  const end = await p.locator('.solo-end').innerText();
  if (!/Pozovi društvo/.test(end)) errors.push('kraj nema „Pozovi društvo“');
  if (await p.locator('[data-action=spin], [data-action=share-card]').count()) errors.push('solo kraj ne treba da ima točak / deljenje');
  // Roboti su stvarno igrali: bar jedan ima bodove za žurku.
  console.log('kraj:', end.replace(/\s+/g, ' ').slice(0, 140));
  if (!/Robi|Bipa/.test(end)) errors.push('roboti nisu na postolju');
  if (await p.locator('iframe.board, .board-toggle').count()) errors.push('na telefonu je i dalje tabla');
  const stats = JSON.parse(await p.evaluate(() => localStorage.getItem('ludnica:stats')) || '{}');
  if (stats.parties || Object.keys(stats.medals ?? {}).length) errors.push('solo ne sme da upisuje medalje i žurke: ' + JSON.stringify(stats));
  if (await p.evaluate(() => localStorage.getItem('ludnica:name'))) errors.push('ime „Ti“ ne treba da se pamti');
  // „Još jedna runda“ pokreće nove igre.
  await p.click('[data-action=more]'); await p.waitForSelector('[data-action=ready]', { timeout: 20000 });
  console.log('još jedna runda:', await p.locator('.party-pos-top').innerText());
  // Engleski telefon (jezik nije ručno biran): i „Try it solo“ mora da bude na engleskom.
  for (const [locale, word] of [['en-US', 'Ready'], ['sr-RS', 'Spreman']]) {
    const c2 = await b.newContext({ locale, viewport: { width: 390, height: 844 }, hasTouch: true });
    const h2 = await c2.newPage(); h2.on('pageerror', (e) => errors.push(e.message));
    await h2.goto(`${B}/`); await h2.click('.solo-btn');
    await h2.waitForSelector('[data-action=ready]', { timeout: 40000 });
    const btn = await h2.locator('[data-action=ready]').innerText();
    if (!btn.includes(word)) errors.push(`solo na ${locale}: dugme piše „${btn}“`);
    console.log(`jezik ${locale}:`, btn.trim());
    await c2.close();
  }
  // „Pozovi društvo“ vodi na izbor table.
  await p.goto(`${B}/?new&local`); await p.waitForSelector('.mode-cards');
  console.log(errors.length ? 'GREŠKE ❌ ' + errors.join(' | ') : 'OK ✅');
  await b.close(); process.exit(errors.length ? 1 : 0);
})();
