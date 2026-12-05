// Proba: neko otvori link ONLINE sobe dok žurka već traje.
// Tabla igre ne sme da prekrije polje za ime; novi igrač dobija poruku da je žurka krenula i ne ulazi,
// a ko je već u igri može da se vrati posle osvežavanja stranice.
// Najvažnije preko Firebase-a (LUDNICA_NET=emu), jer tad novi telefon odmah dobija stanje sobe.
//   node tests/late-join.cjs [http://localhost:4180] [folder-za-slike]
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:4180';
const SHOTS = process.argv[3] || null;
const FLAG = `&${process.env.LUDNICA_NET || 'local'}`;

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const watch = (page, label) => page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));

  const creator = await context.newPage();
  watch(creator, 'Đorđe');
  await creator.goto(`${BASE}/?online${FLAG}&order=reflex`);
  await creator.fill('input[name=name]', 'Đorđe');
  await creator.click('button[type=submit]');
  await creator.waitForSelector('.invite-code');
  const code = (await creator.locator('.invite-code').innerText()).trim();

  const mika = await context.newPage();
  watch(mika, 'Mika');
  await mika.goto(`${BASE}/?room=${code}${FLAG}`);
  await mika.fill('input[name=name]', 'Mika');
  await mika.click('button[type=submit]');
  await mika.waitForSelector('.center-card');

  // Žurka kreće (Refleks, čeka se „Spreman“), pa tek onda brat otvara link.
  await creator.click('[data-action=start]');
  await creator.waitForSelector('[data-action=ready]');
  await creator.waitForTimeout(800);

  const brat = await context.newPage();
  watch(brat, 'Brat');
  await brat.goto(`${BASE}/?room=${code}${FLAG}`);
  await brat.waitForSelector('input[name=name]');
  await brat.waitForTimeout(1500);
  if (await brat.locator('.tap-zone, .round-table, iframe.board').count()) errors.push('igra je vidljiva pre ulaska u sobu');
  try {
    await brat.click('input[name=name]', { timeout: 3000 });
    await brat.keyboard.type('Brat');
    await brat.locator('.avatar-pick').nth(5).click({ timeout: 3000 });
  } catch (e) {
    errors.push(`ne može da se upiše ime / izabere lik: ${e.message.split('\n')[0]}`);
  }
  await brat.click('button[type=submit]');
  // Žurka je krenula → novi igrač ne može da uđe; dobija jasnu poruku, a igra ide dalje bez njega.
  await brat.waitForSelector('.error', { timeout: 15000 });
  const msg = await brat.locator('.error').innerText();
  console.log('brat (usred žurke):', msg);
  if (!/već krenula/.test(msg)) errors.push(`pogrešna poruka: ${msg}`);
  if (await brat.locator('[data-action=ready]').count()) errors.push('brat je ipak ušao u igru');
  if (SHOTS) await brat.screenshot({ path: `${SHOTS}/late-join.png` });
  for (const p of [creator, mika]) await p.click('[data-action=ready]');
  await creator.waitForSelector('.tap-zone .round-label', { timeout: 20000 });
  const chips = (await creator.evaluate(() => window.__ludnicaView?.()))?.players;
  console.log('igra krenula bez njega, igrača u igri:', chips);
  if (chips !== 2) errors.push(`u igri je ${chips} igrača, a treba 2`);

  // Ko je već u igri može da se vrati (osvežena stranica).
  await mika.reload();
  await mika.waitForSelector('.tap-zone', { timeout: 15000 });
  console.log('Mika se vratio posle osvežavanja ✅');

  await browser.close();
  if (errors.length) { console.error('GREŠKE:', errors); process.exit(1); }
  console.log('OK ✅');
})().catch((e) => { console.error(e); process.exit(1); });
