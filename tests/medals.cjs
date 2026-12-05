// Proba: 🏅 medalje i lični rekordi — Refleks do kraja, pa Kamen-papir-makaze (odigra se sama) i kraj žurke.
//   node tests/medals.cjs [http://localhost:4180] [folder-za-slike] [0|1|2 = čiji telefon upisuje]
const { chromium } = require('playwright');
const B = process.argv[2] || 'http://localhost:4180'; const out = process.argv[3]; const W = Number(process.argv[4] || 0); // čiji telefon upisuje medalje
const mute = (page) => page.addInitScript(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k !== 'ludnica:stats') set.call(this, k, v); }; });
(async () => {
  const b = await chromium.launch(); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const c = await ctx.newPage(); c.on('pageerror', (e) => errors.push(e.message)); if (W !== 0) await mute(c);
  await c.goto(`${B}/?online&local&twist=off&speed=0.3&order=reflex,rps`);
  await c.fill('input[name=name]', 'Đorđe'); await c.click('button[type=submit]'); await c.waitForSelector('.invite-code');
  const code = (await c.locator('.invite-code').innerText()).trim();
  const ps = [c];
  for (const [k, nm] of [[1, 'Mika'], [2, 'Žika']]) { const p = await ctx.newPage(); if (W !== k) await mute(p); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${B}/?room=${code}&local`); await p.fill('input[name=name]', nm); await p.click('button[type=submit]'); await p.waitForSelector('.center-card'); ps.push(p); }
  await c.click('[data-action=start]');
  for (const p of ps) await p.click('[data-action=ready]');
  let toast = false;
  const play = async (page, i) => {
    for (let round = 1; round <= 5; round++) {
      await page.waitForSelector(`.tap-zone .round-label:text-matches("Runda ${round}/5", "i")`, { timeout: 30000 });
      await page.waitForSelector('.tap-zone.signal-go', { timeout: 30000 });
      await page.waitForTimeout(i * 120);
      await page.click('.tap-zone');
      await page.waitForSelector('.tap-zone.result', { timeout: 30000 });
      if (i === W && round === 1) { await page.waitForTimeout(700); toast = (await page.locator('.record-toast').count()) > 0; if (out) await page.screenshot({ path: `${out}/1-rekord.png` }); }
    }
  };
  await Promise.all(ps.map(play));
  if (!toast) errors.push('nema trake „Novi lični rekord“');
  // Posle prve igre: medalja i rekord jesu upisani, žurka još nije.
  await c.waitForSelector('[data-action=next]', { timeout: 30000 }); await c.waitForTimeout(600);
  const s1 = JSON.parse(await c.evaluate(() => localStorage.getItem('ludnica:stats')));
  console.log('posle 1 igre:', JSON.stringify({ games: s1.games, parties: s1.parties, medals: s1.medals, rec: s1.records.reflex?.v }));
  if (s1.games !== 1) errors.push('očekivan 1 zapis igre, ima ' + s1.games);
  const m = s1.medals.reflex ?? [0, 0, 0]; const want = [[1, 0, 0], [0, 1, 0], [0, 0, 0]][W];
  if (JSON.stringify(m) !== JSON.stringify(want)) errors.push('medalje za Refleks: ' + JSON.stringify(m) + ', očekivano ' + JSON.stringify(want));
  if (!(s1.records.reflex?.v > 0)) errors.push('nema rekorda za Refleks');
  if (s1.parties !== 0) errors.push('žurka se broji tek na kraju');
  // Druga igra (Kamen-papir-makaze) se odigra sama — posle nje je kraj žurke.
  await c.click('[data-action=next]');
  for (const p of ps) await p.click('[data-action=ready]');
  await c.waitForSelector('.party-end', { timeout: 90000 }); await c.waitForTimeout(1500);
  if (out) await c.screenshot({ path: `${out}/2-kraj.png` });
  const s2 = JSON.parse(await c.evaluate(() => localStorage.getItem('ludnica:stats')));
  // Pobeda = niko iznad tebe, a neko ispod (čita se sa postolja na telefonu).
  const spots = await c.locator('.party-end .podium-spot').evaluateAll((els) => els.map((e) => [e.querySelector('.name').textContent.trim(), Number(/place-(\d)/.exec(e.className)[1])]));
  const me = ['Đorđe', 'Mika', 'Žika'][W];
  const won = spots.some(([n, pl]) => n === me && pl === 1) && spots.some(([, pl]) => pl > 1) ? 1 : 0;
  console.log('posle 2 igre:', JSON.stringify({ games: s2.games, parties: s2.parties, wins: s2.wins }), 'postolje:', JSON.stringify(spots));
  if (s2.games !== 2 || s2.parties !== 1 || s2.wins !== won) errors.push(`očekivano 2 igre, 1 žurka i ${won} pobeda, ima ${s2.games}/${s2.parties}/${s2.wins}`);
  // osvežavanje ne broji dvaput
  await c.reload(); await c.waitForSelector('.party-end', { timeout: 20000 }); await c.waitForTimeout(600);
  const s3 = JSON.parse(await c.evaluate(() => localStorage.getItem('ludnica:stats')));
  if (s3.games !== s2.games || s3.parties !== s2.parties) errors.push('osvežavanje je brojalo dvaput');
  const h = await ctx.newPage(); await mute(h); await h.goto(`${B}/?local`); await h.click('[data-home=medals]'); await h.waitForSelector('.stat-tiles');
  if (out) await h.screenshot({ path: `${out}/3-medalje.png`, fullPage: true });
  const txt = await h.locator('.medals-view').innerText();
  if (!/refleks/i.test(txt) || !/ms/.test(txt)) errors.push('ekran medalja ne pokazuje Refleks / rekord');
  console.log(errors.length ? 'GREŠKE ❌ ' + errors.join(' | ') : 'OK ✅');
  await b.close(); process.exit(errors.length ? 1 : 0);
})();
