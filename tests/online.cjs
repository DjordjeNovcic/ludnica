// Automatska proba ONLINE sobe (bez TV-a): Đorđe pravi sobu sa telefona (njegov telefon vodi igru),
// Mika i Žika ulaze šifrom. Igraju Refleks, pa Bombu, i proveravamo tablu na vrhu telefona.
//   python3 -m http.server 4180 &
//   node tests/online.cjs [http://localhost:4180] [folder-za-slike]
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:4180';
const SHOTS = process.argv[3] || null;
// Podrazumevano lokalno; LUDNICA_NET=emu → preko Firebase emulatora
const FLAG = `&${process.env.LUDNICA_NET || 'local'}`;

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const watch = (page, label) => page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));

  // Đorđe pravi online sobu.
  const creator = await context.newPage();
  watch(creator, 'Đorđe');
  await creator.goto(`${BASE}/?online${FLAG}&only&twist=off&speed=0.5`);
  await creator.fill('input[name=name]', 'Đorđe');
  await creator.click('button[type=submit]');
  await creator.waitForSelector('.invite-code');
  const code = (await creator.locator('.invite-code').innerText()).trim();
  console.log('online soba', code);

  const players = [{ name: 'Đorđe', page: creator }];
  for (const name of ['Mika', 'Žika']) {
    const page = await context.newPage();
    watch(page, name);
    await page.goto(`${BASE}/?room=${code}${FLAG}`);
    await page.fill('input[name=name]', name);
    await page.click('button[type=submit]');
    await page.waitForSelector('.center-card');
    players.push({ name, page });
  }

  // Bez TV-a telefon sve crta sam (nema „table“): spisak igrača je na samom telefonu.
  await players[2].page.waitForFunction(() => document.querySelectorAll('.who-row .who-chip').length === 3);
  if (SHOTS) for (const p of players) await p.page.screenshot({ path: `${SHOTS}/o1-${p.name}.png` });

  // --- Refleks (kreator pokreće) ---
  // Prva igra: Refleks (ostale idu nasumično posle nje).
  await creator.click('[data-action=games]');
  await creator.click('.game-chip[data-game=reflex]');
  await creator.waitForSelector('.game-chip.on[data-game=reflex]');
  await creator.click('[data-action=start]');
  for (const p of players) await p.page.click('[data-action=ready]');
  const reflex = async ({ page }, i) => {
    for (let round = 1; round <= 5; round++) {
      await page.waitForSelector(`.tap-zone .round-label:text-matches("Runda ${round}/5", "i")`, { timeout: 30000 });
      await page.waitForSelector('.tap-zone.signal-go', { timeout: 30000 });
      await page.waitForTimeout(i * 100);
      await page.click('.tap-zone');
      if (SHOTS && round === 2 && i === 1) await page.screenshot({ path: `${SHOTS}/o2-refleks.png` });
      await page.waitForSelector('.tap-zone.result', { timeout: 30000 });
      if (round === 2 && i === 0) {
        // Posle runde svako na svom telefonu vidi ko je šta uradio i koliko ko ima.
        const rows = await page.locator('.round-table .score-list li').count();
        if (rows !== 3) errors.push(`spisak posle runde ima ${rows} reda, a treba 3`);
        if (!/ms|prerano|tap|pao/i.test(await page.locator('.round-table').innerText().catch(() => ''))) errors.push('spisak posle runde ne kaže ko je šta uradio');
        if (SHOTS) { await page.waitForTimeout(1100); await page.screenshot({ path: `${SHOTS}/o3-rezultat-runde.png` }); }
      }
    }
  };
  await Promise.all(players.map(reflex));
  await creator.waitForSelector('.center-card [data-action=lobby]', { timeout: 30000 });
  await players[1].page.waitForSelector('.party-end .podium-spot', { timeout: 15000 }).catch(() => errors.push('telefon ne pokazuje postolje na kraju igre'));
  for (const p of players) if (await p.page.locator('iframe.board, .board-toggle').count()) errors.push(`${p.name}: na telefonu je i dalje tabla`);
  if (SHOTS) { await players[1].page.waitForTimeout(3500); await players[1].page.screenshot({ path: `${SHOTS}/o4-kraj.png` }); }

  // --- Nazad u sobu, pa Bomba izabrana sa kreatorovog telefona ---
  await creator.click('[data-action=lobby]');
  await creator.click('.game-chip[data-game=bomb]');
  await creator.waitForSelector('.game-chip.on[data-game=bomb]');
  await creator.click('[data-action=start]');
  // Ovaj put kreator ne čeka ostale: „Kreni bez čekanja“.
  await creator.click('[data-action=ready]');
  await creator.click('[data-action=go]');
  let done = false;
  const bomb = async ({ page }) => {
    while (!done) {
      try {
        if (await page.locator('.bomb-holder-phone').count()) {
          if (await page.locator('.wire').count()) {
            const word = (await page.locator('.ink').innerText()).trim();
            const color = { CRVENU: 'red', PLAVU: 'blue', ZELENU: 'green', 'ŽUTU': 'yellow' }[word];
            await page.click(`.wire-${color}`);
          } else if (await page.locator('.option').count()) {
            const text = (await page.locator('.math').innerText()).replace('= ?', '').replace('−', '-');
            await page.click(`.option:text-is("${Function(`return (${text})`)()}")`);
          } else if (await page.locator('.tap-bomb').count()) {
            const need = Number((await page.locator('.tap-bomb span').innerText()).split('/')[1]);
            for (let k = 0; k < need; k++) await page.click('.tap-bomb');
          } else if (await page.locator('.throw-target').count()) {
            await page.locator('.throw-target').first().click();
          }
        }
      } catch { /* */ }
      await page.waitForTimeout(120);
    }
  };
  const bombing = players.map(bomb);
  await players[2].page.waitForSelector('.bomb-holder-phone, .bomb-watch', { timeout: 30000 });
  if (SHOTS) {
    await players[2].page.waitForTimeout(500);
    await players[2].page.screenshot({ path: `${SHOTS}/o5-bomba.png` });
  }
  await creator.waitForSelector('.party-end', { timeout: 120000 });
  done = true;
  await Promise.all(bombing);

  await players[1].page.waitForSelector('.party-end .podium-spot', { timeout: 15000 }).catch(() => {});
  const podium = await players[1].page.locator('.party-end .podium-spot').allInnerTexts();
  console.log('postolje (na Mikinom telefonu):', podium.map((t) => t.replace(/\s+/g, ' ')).join(' | '));
  if (podium.length !== 3) errors.push('telefon na kraju ne pokazuje postolje');

  await browser.close();
  if (errors.length) { console.error('GREŠKE:', errors); process.exit(1); }
  console.log('OK ✅');
})().catch((e) => { console.error(e); process.exit(1); });
