// Proba: telefon koji vodi online sobu izgubi vezu (poziv, zaključan ekran) pa se vrati.
// Soba ne sme da propadne: ostali vide „Čekamo domaćina…“, a kad se veza vrati igra se nastavlja.
// Zatvorena stranica domaćina: soba čeka (osvežavanje je preuzima), a gost posle ~25 s može da izađe.
// Ide samo preko Firebase-a (emulator): node tests/host-away.cjs [http://localhost:4180]
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:4180';
const FLAG = `&${process.env.LUDNICA_NET || 'emu'}`;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  // Domaćin i gost su odvojeni browseri (odvojene veze ka bazi).
  const hostCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const guestCtx = await (await chromium.launch()).newContext({ viewport: { width: 390, height: 844 } });
  const creator = await hostCtx.newPage();
  creator.on('pageerror', (e) => errors.push(`Đorđe: ${e.message}`));
  await creator.goto(`${BASE}/?online${FLAG}&order=reflex,bomb`);
  await creator.fill('input[name=name]', 'Đorđe');
  await creator.click('button[type=submit]');
  await creator.waitForSelector('.invite-code');
  const code = (await creator.locator('.invite-code').innerText()).trim();
  const mika = await guestCtx.newPage();
  mika.on('pageerror', (e) => errors.push(`Mika: ${e.message}`));
  await mika.goto(`${BASE}/?room=${code}${FLAG}`);
  await mika.fill('input[name=name]', 'Mika');
  await mika.click('button[type=submit]');
  await mika.waitForSelector('.center-card');

  await creator.click('[data-action=start]');
  await mika.waitForSelector('[data-action=ready]', { timeout: 20000 });

  // Domaćin ostaje bez veze.
  await creator.evaluate(() => window.__ludnicaNet().offline());
  await mika.waitForSelector('.host-away', { timeout: 15000 }).catch(() => errors.push('gost ne vidi „Čekamo domaćina…“'));
  console.log('domaćin bez veze → gost:', (await mika.locator('h2').first().innerText()));
  if (await mika.locator('text=Soba je zatvorena').count()) errors.push('soba je propala umesto da čeka');
  await mika.waitForTimeout(3000);

  // Veza se vraća — igra se nastavlja tamo gde je stala.
  await creator.evaluate(() => window.__ludnicaNet().online());
  await mika.waitForSelector('[data-action=ready]', { timeout: 15000 }).catch(() => errors.push('igra se nije nastavila posle povratka'));
  console.log('veza se vratila → gost opet vidi igru ✅');
  for (const p of [creator, mika]) await p.click('[data-action=ready]');
  await mika.waitForSelector('.tap-zone .round-label, .tap-word', { timeout: 20000 }).catch(() => errors.push('igra nije krenula posle povratka'));
  const players = (await creator.evaluate(() => window.__ludnicaView?.()))?.players;
  console.log('igra krenula, igrača u igri:', players);
  if (players !== 2) errors.push(`u igri je ${players} igrača, a treba 2`);

  // Domaćin zatvori stranicu. Osvežavanje i zatvaranje izgledaju isto, pa soba čeka (osvežena stranica
  // je preuzima); gost vidi „Čekamo domaćina…“, a posle ~25 s i dugme za izlazak.
  // Zatvaranje stranice iz Playwright-a ne okida uvek „pagehide“ — tada sobu označi baza kad primeti
  // da je veza pukla (onDisconnect), što na emulatoru ume da potraje i 20-ak sekundi.
  await creator.close();
  await mika.waitForSelector('.host-away', { timeout: 40000 }).catch(async () => { errors.push('posle zatvaranja gost ne vidi „Čekamo domaćina…“'); await mika.screenshot({ path: '/tmp/claude-0/-home-user/6919c227-fb77-5abd-a208-39c0430c407d/scratchpad/ha-fail.png' }); console.log('mika:', (await mika.locator('#app').innerText()).slice(0, 300)); });
  console.log('domaćin zatvorio stranicu → gost:', await mika.locator('.host-away h2').first().innerText({ timeout: 2000 }).catch(() => '(nema)'));
  await mika.waitForSelector('.host-away a.btn', { timeout: 35000 }).catch(() => errors.push('posle dugog čekanja nema dugmeta za izlazak'));
  console.log('posle čekanja gost može da izađe ✅');

  await browser.close();
  await guestCtx.browser().close();
  if (errors.length) { console.error('GREŠKE:', errors); process.exit(1); }
  console.log('OK ✅');
})().catch((e) => { console.error(e); process.exit(1); });
