// Proba: 📊 anonimni brojač igranja (js/usage.js). Sa ?usagelog ništa ne ide na server — zbirovi se upisuju u window.__ludnicaUsage.
//   Žurka sa 3 igrača: Refleks se preskoči, Kamen-papir-makaze se odigra sama → kraj žurke.
//   Bez ?usagelog (localhost) brojač ne sme ništa da pošalje.
//   node tests/usage.cjs [http://localhost:4180]
const { chromium } = require('playwright');
const B = process.argv[2] || 'http://localhost:4180';
(async () => {
  const b = await chromium.launch(); const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const sent = [];
  await ctx.route(/firebasedatabase\.app\/usage/, (r) => { sent.push(r.request().url()); r.abort(); });
  const c = await ctx.newPage(); c.on('pageerror', (e) => errors.push(e.message));
  await c.goto(`${B}/?online&local&twist=off&speed=0.3&order=reflex,rps&usagelog&lang=sr`);
  await c.fill('input[name=name]', 'Đorđe'); await c.click('button[type=submit]'); await c.waitForSelector('.invite-code');
  const code = (await c.locator('.invite-code').innerText()).trim();
  const ps = [c];
  for (const nm of ['Mika', 'Žika']) { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${B}/?room=${code}&local`); await p.fill('input[name=name]', nm); await p.click('button[type=submit]'); await p.waitForSelector('.center-card'); ps.push(p); }
  await c.click('[data-action=start]');
  for (const p of ps) await p.click('[data-action=ready]');
  // Preskoči Refleks
  await c.click('[data-action=skip-ask]'); await c.click('[data-action=skip]');
  await c.waitForSelector('[data-action=next]', { timeout: 30000 }); await c.click('[data-action=next]');
  for (const p of ps) await p.click('[data-action=ready]');
  await c.waitForSelector('.party-end', { timeout: 90000 }); await c.waitForTimeout(800);
  const log = await c.evaluate(() => window.__ludnicaUsage);
  console.log('brojač:', JSON.stringify(log));
  const want = { visits: 1, parties: 1, players: 3, 'size/p3': 1, 'mode/phones': 1, 'lang/sr': 1, 'games/reflex/skipped': 1, 'games/rps/played': 1, done: 1 };
  for (const [k, v] of Object.entries(want)) if (log?.[k] !== v) errors.push(`${k}: ${log?.[k]}, očekivano ${v}`);
  for (const k of Object.keys(log ?? {})) if (!(k in want)) errors.push(`neočekivano: ${k}`);
  // Osvežavanje posle kraja ne broji žurku ponovo.
  await c.reload(); await c.waitForSelector('.party-end', { timeout: 20000 }); await c.waitForTimeout(800);
  const again = await c.evaluate(() => window.__ludnicaUsage ?? {});
  if (again.done || again.parties) errors.push('osvežavanje je brojalo ponovo: ' + JSON.stringify(again));
  // Igrači su otvorili link bez ?usagelog na localhost-u: ništa ne sme da ode na server.
  if (sent.length) errors.push('poslato sa localhost-a: ' + sent.join(', '));
  console.log(errors.length ? 'GREŠKE ❌ ' + errors.join(' | ') : 'OK ✅');
  await b.close(); process.exit(errors.length ? 1 : 0);
})();
