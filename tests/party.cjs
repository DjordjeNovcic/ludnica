// Proba žurke: podrazumevano ~20 min igara, „Igra n/N“, 🏁 završi ranije, ▶ još jedna runda, ⭐ pitanje za ocenu.
//   node tests/party.cjs [http://localhost:4180] [folder-za-slike]
const { chromium } = require('playwright');
const B = process.argv[2] || 'http://localhost:4180'; const out = process.argv[3] || null;

async function room(browser, query, errors) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const c = await ctx.newPage(); c.on('pageerror', (e) => errors.push(e.message));
  await c.goto(`${B}/?online&local&${query}`);
  await c.fill('input[name=name]', 'Đorđe'); await c.click('button[type=submit]'); await c.waitForSelector('.invite-code');
  const code = (await c.locator('.invite-code').innerText()).trim();
  const ps = [c];
  for (const nm of ['Mika', 'Žika']) { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${B}/?room=${code}&local${/(^|&)review(&|$)/.test(query) ? '&review' : ''}`); await p.fill('input[name=name]', nm); await p.click('button[type=submit]'); await p.waitForSelector('.center-card'); ps.push(p); }
  await c.waitForSelector('[data-action=start]');
  return { ctx, c, ps };
}
const text = async (page, sel) => (await page.locator(sel).innerText()).replace(/\s+/g, ' ').trim();

(async () => {
  const b = await chromium.launch(); const errors = [];

  // --- 1) Nova soba: podrazumevano oko 20 minuta; ništa odigrano + „završi“ = nazad u sobu ---
  {
    const { ctx, c } = await room(b, 'twist=off&speed=0.3', errors);
    const start = await text(c, '[data-action=start]'); console.log('start:', start);
    const m = /(\d+) ig\S+ · ~(\d+) min/.exec(start); if (!m || +m[2] < 14 || +m[2] > 21) errors.push('podrazumevana žurka nije ~20 min: ' + start);
    await c.click('[data-action=games]'); if (out) await c.screenshot({ path: `${out}/1-soba.png`, fullPage: true });
    await c.click('[data-game=min10]'); await c.waitForTimeout(300);
    const ten = await text(c, '[data-action=start]'); console.log('10 min:', ten);
    if (!/~(8|9|10) min/.test(ten)) errors.push('„10 min“ ne daje oko 10 minuta: ' + ten);
    await c.click('[data-game=min40]'); await c.waitForTimeout(300);
    if (!/~(3[4-9]|40) min/.test(await text(c, '[data-action=start]'))) errors.push('„40 min“ ne daje oko 40 minuta');
    await c.click('[data-game=min20]'); await c.waitForTimeout(300);
    const n = Number(/(\d+) ig/.exec(await text(c, '[data-action=start]'))[1]);
    await c.click('[data-action=start]');
    await c.waitForSelector('.party-pos-top'); const pos = await text(c, '.party-pos-top'); console.log('pravila:', pos);
    if (pos !== `Igra 1/${n}`) errors.push(`očekivano „Igra 1/${n}“, piše „${pos}“`);
    if (out) await c.screenshot({ path: `${out}/2-pravila.png` });
    await c.click('[data-action=skip-ask]'); await c.waitForSelector('.skip-confirm'); if (out) await c.screenshot({ path: `${out}/3-preskoci.png` });
    await c.click('[data-action=skip]'); await c.waitForSelector('[data-action=next]');
    console.log('između:', await text(c, '.next-phone'));
    if (!(await text(c, '.next-phone')).includes(`Igra 2/${n}`)) errors.push('između igara ne piše „Igra 2/N“');
    await c.click('[data-action=end-ask]'); await c.waitForSelector('.end-ask'); if (out) await c.screenshot({ path: `${out}/4-zavrsi.png` });
    await c.click('.end-ask [data-action=end]');
    // Nijedna igra nije odigrana do kraja (prva je preskočena) → nema postolja, nazad u sobu.
    await c.waitForSelector('[data-action=start]', { timeout: 15000 });
    await ctx.close();
  }

  // --- 2) Odigrane igre (Refleks igramo — Đorđe je najbrži, Žika najsporiji; KPM i Kukavica se odigraju i same): kraj ranije, još jedna runda, ocena ---
  {
    const { ctx, c, ps } = await room(b, 'twist=off&speed=0.3&review&order=reflex,rps,chicken,stopper,memory', errors);
    await c.click('[data-action=start]');
    for (let i = 1; i <= 3; i++) {
      await c.waitForSelector('.party-pos-top', { timeout: 60000 });
      if ((await text(c, '.party-pos-top')) !== `Igra ${i}/5`) errors.push(`očekivano „Igra ${i}/5“`);
      for (const p of ps) await p.click('[data-action=ready]');
      if (i === 1) await Promise.all(ps.map(async (page, k) => {
        for (let round = 1; round <= 5; round++) {
          await page.waitForSelector(`.tap-zone .round-label:text-matches("Runda ${round}/5", "i")`, { timeout: 30000 });
          await page.waitForSelector('.tap-zone.signal-go', { timeout: 30000 });
          await page.waitForTimeout(k * 120); await page.click('.tap-zone');
          await page.waitForSelector('.tap-zone.result', { timeout: 30000 });
        }
      }));
      await c.waitForSelector('[data-action=next]', { timeout: 90000 });
      if (i < 3) await c.click('[data-action=next]');
    }
    // 🏁 posle 3 odigrane igre
    await c.click('[data-action=end-ask]'); await c.click('.end-ask [data-action=end]');
    for (const p of ps) await p.waitForSelector('.party-end', { timeout: 15000 });
    await c.waitForTimeout(1200); if (out) await c.screenshot({ path: `${out}/5-kraj.png` });
    const endText = await c.locator('.party-end').innerText();
    if (!/Ukupno posle 3 igre/.test(endText)) errors.push('kraj žurke ne kaže „Ukupno posle 3 igre“: ' + endText.replace(/\s+/g, ' ').slice(0, 80));
    if (!(await c.locator('[data-action=more]').count())) errors.push('nema dugmeta „Još jedna runda“');
    if (await ps[1].locator('[data-action=more], [data-action=end-ask]').count()) errors.push('samo vođa sme da produži / završi žurku');
    // ⭐ ocena: posle ~7 s pita se tačno jednom (isti browser = jedan telefon), i ne poslednji na tabeli
    await c.waitForTimeout(8500);
    const asked = await Promise.all(ps.map((p) => p.evaluate(() => window.__ludnicaReview ?? 0)));
    console.log('pitanje za ocenu (po telefonu):', asked.join(' '));
    // Poredak se čita sa postolja (KPM i Kukavica bez dodira dele bodove nasumično): poslednji se ne pita.
    const spots = await c.locator('.party-end .podium-spot').evaluateAll((els) => els.map((e) => [e.querySelector('.name').textContent.trim(), Number(/place-(\d)/.exec(e.className)[1])]));
    const worst = Math.max(...spots.map(([, pl]) => pl));
    const names = ['Đorđe', 'Mika', 'Žika'];
    const lastOnes = names.map((nm) => spots.find(([n]) => n === nm)?.[1] === worst);
    console.log('postolje:', JSON.stringify(spots));
    if (asked.reduce((x, y) => x + y, 0) !== 1) errors.push('ocena treba da se pita tačno jednom, a pitana je ' + asked.join('+') + ' puta');
    if (asked.some((n, i) => n && lastOnes[i])) errors.push('poslednji na tabeli ne treba da dobije pitanje za ocenu');
    // ▶ još jedna runda: bodovi ostaju, redni broj se nastavlja
    await c.click('[data-action=more]');
    await c.waitForSelector('.party-pos-top', { timeout: 15000 }); const more = await text(c, '.party-pos-top'); console.log('još jedna runda:', more);
    if (!/^Igra 4\/\d+$/.test(more)) errors.push('još jedna runda ne nastavlja od „Igra 4/N“: ' + more);
    if (out) await c.screenshot({ path: `${out}/6-jos.png` });
    // 🏁 iz igre (preko ⏭)
    await c.click('[data-action=skip-ask]'); await c.click('.skip-confirm [data-action=end]');
    for (const p of ps) await p.waitForSelector('.party-end', { timeout: 15000 });
    await c.click('[data-action=lobby]'); await c.waitForSelector('[data-action=start]');
    console.log('nova žurka:', await text(c, '[data-action=start]'));
    await ctx.close();
  }

  console.log(errors.length ? 'GREŠKE ❌ ' + errors.join(' | ') : 'OK ✅');
  await b.close(); process.exit(errors.length ? 1 : 0);
})();
