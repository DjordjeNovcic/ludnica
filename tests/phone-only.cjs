// Proba: online soba bez TV-a — telefon je jedini ekran (nema „table“). „Najbliži“ pa „Bomba“, tri igrača.
//   • na telefonu nema table ni dugmeta 📺; dugme ⏭ ne stoji preko teksta ni polja igre;
//   • posle runde svako vidi spisak: ko je šta uradio, koliko je dobio i koliko ima — a spisak ne prekriva igru;
//   • navijanje (emoji) proleti preko ekrana ostalih;
//   • između igara: postolje igre i poredak žurke; na kraju: postolje i točak kazne koji se stvarno vrti;
//   • „tabla“ se šalje samo dok je u sobi telefon sa starijom verzijom igre (druga, kratka soba).
//   node tests/phone-only.cjs [http://localhost:4180] [folder-za-slike] [širina×visina]
const { chromium } = require('playwright');
const B = process.argv[2] || 'http://localhost:4180'; const out = process.argv[3]; const [W, H] = (process.argv[4] || '390x844').split('x').map(Number);
const NAMES = ['Đorđe', 'Lile', 'Maksimilijan'];

(async () => {
  const b = await chromium.launch(); const errors = [];
  // Svaka soba je svoj „browser“ (kontekst): telefon koji vodi sobu pamti je, pa bi druga soba u istom nastavila prvu.
  const room = async (order, names) => {
    const ctx = await b.newContext({ viewport: { width: W, height: H }, hasTouch: true });
    const open = async (url, name) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`)); await p.goto(url); return p; };
    const c = await open(`${B}/?online&local&twist=off&speed=0.4&order=${order}`, names[0]);
    await c.fill('input[name=name]', names[0]); await c.click('button[type=submit]'); await c.waitForSelector('.invite-code');
    const code = (await c.locator('.invite-code').innerText()).trim(); const ps = [c];
    for (const name of names.slice(1)) { const p = await open(`${B}/?room=${code}&local`, name); await p.fill('input[name=name]', name); await p.click('button[type=submit]'); await p.waitForSelector('.center-card'); ps.push(p); }
    // „Uhoda“: sluša isti kanal kao telefoni i broji koliko je puta poslata „tabla“.
    const spy = await ctx.newPage(); await spy.goto(`${B}/manifest.json`).catch(() => {});
    await spy.evaluate((code) => { window.__boards = 0; window.__ch = new BroadcastChannel(`ludnica:${code}`); window.__ch.addEventListener('message', (e) => { if (e.data?.type === 'board') { window.__boards += 1; window.__lastBoard = e.data.payload?.html ?? ''; } if (e.data?.type === 'version') window.__v = e.data.payload?.v; }); }, code);
    return { c, ps, spy, code };
  };
  const shot = async (page, name) => { if (out) await page.screenshot({ path: `${out}/${name}.png` }); };
  const noBoard = async (ps, when) => { for (const [i, p] of ps.entries()) if (await p.evaluate(() => !!document.querySelector('iframe.board, .board-wrap, .board-toggle') || /board-hidden|has-bar/.test(document.body.className))) errors.push(`${when}: na telefonu (${NAMES[i]}) je i dalje tabla`); };

  // Šta stoji preko čega: dugme ⏭ preko teksta/polja igre, tekst igre ispod spiska, nešto van ekrana.
  const layout = (page) => page.evaluate(() => {
    const hit = (a, r) => a.left < r.right - 1 && a.right > r.left + 1 && a.top < r.bottom - 1 && a.bottom > r.top + 1;
    const app = document.getElementById('app'); const bad = [];
    const skips = [...document.querySelectorAll('.skip-btn')].map((el) => el.getBoundingClientRect());
    const table = document.querySelector('.round-table')?.getBoundingClientRect();
    const range = document.createRange(); const walker = document.createTreeWalker(app, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!n.nodeValue.trim() || el.closest('.skip-btn, [aria-hidden="true"], .reacts, .confetti')) continue;
      let seen = true; for (let e = el; e && e !== app; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') { seen = false; break; } }
      if (!seen) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (!r.width || !r.height) continue;
        const t = n.nodeValue.trim().slice(0, 28);
        if (skips.some((a) => hit(a, r))) bad.push(`⏭ stoji preko „${t}“`);
        if (table && !el.closest('.round-table') && hit(table, r)) bad.push(`„${t}“ je ispod spiska`);
        if (r.left < -2 || r.right > innerWidth + 2) bad.push(`„${t}“ viri van ekrana`);
      }
    }
    for (const el of app.querySelectorAll('input, button:not(.skip-btn)')) { const r = el.getBoundingClientRect(); if (r.width && skips.some((a) => hit(a, r))) bad.push(`⏭ stoji preko <${el.tagName.toLowerCase()}>`); }
    if (document.documentElement.scrollWidth > innerWidth + 2) bad.push('strana klizi u stranu');
    return [...new Set(bad)];
  });
  // Spisak „posle runde“ na jednom telefonu.
  const table = (page) => page.evaluate(() => {
    const t = document.querySelector('.round-table'); if (!t) return null; const r = t.getBoundingClientRect();
    return { rows: [...t.querySelectorAll('.score-list li')].map((li) => ({ me: li.classList.contains('me'), name: li.querySelector('.name')?.textContent.trim(), note: li.querySelector('small')?.textContent.trim() ?? '', delta: li.querySelector('.rt-delta')?.textContent.trim() ?? '', score: li.querySelector('.rt-score')?.textContent.trim() })),
      title: t.querySelector('.rt-title')?.textContent.trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height) };
  });
  const checkTable = (what, who, t) => {
    if (!t) return errors.push(`${what}: ${who} ne vidi spisak posle runde`);
    if (t.rows.length !== 3) errors.push(`${what}: spisak (${who}) ima ${t.rows.length} reda, a treba 3`);
    if (t.rows.some((r) => !r.note)) errors.push(`${what}: spisak (${who}) ne kaže šta je ko uradio: ${JSON.stringify(t.rows.map((r) => r.note))}`);
    if (t.rows.filter((r) => r.me).map((r) => r.name).join() !== who) errors.push(`${what}: na telefonu (${who}) nije označen njegov red`);
    if (t.bottom > H + 1 || t.left < 0 || t.right > W) errors.push(`${what}: spisak (${who}) viri van ekrana`);
    if (t.h > H * 0.46 + 8) errors.push(`${what}: spisak (${who}) zauzima više od 46 % ekrana (${t.h}px)`); // (do 50 % tek sa 7+ igrača na niskom telefonu)
  };

  // ---------------------------------------------------------------- soba 1: svi imaju novu verziju
  const { c, ps, spy } = await room('closest,bomb', NAMES);
  await c.click('[data-action=start]');
  for (const p of ps) await p.click('[data-action=ready]');

  // 1) Pitanje: nema table, ⏭ ne stoji ni preko čega.
  await c.waitForSelector('.tap-zone input', { timeout: 30000 }); await c.waitForTimeout(500);
  await noBoard(ps, 'pitanje');
  let bad = await layout(c); if (bad.length) errors.push('pitanje: ' + bad.join(' | '));
  await shot(c, '1-pitanje');

  // 2) Svi odgovore → spisak posle runde na svakom telefonu.
  const answer = async () => { for (const [i, p] of ps.entries()) { const inp = p.locator('.tap-zone input').first(); if (await inp.count() && !(await inp.inputValue().catch(() => 'x'))) { await inp.fill(String([10, 50, 90][i])).catch(() => {}); await inp.press('Enter').catch(() => {}); } } };
  await answer();
  await c.waitForSelector('.round-table', { timeout: 60000 }); await c.waitForTimeout(1500);
  for (const [i, p] of ps.entries()) {
    checkTable('Najbliži', NAMES[i], await table(p));
    bad = await layout(p); if (bad.length) errors.push(`Najbliži, rezultat (${NAMES[i]}): ` + bad.join(' | '));
  }
  const t1 = await table(c);
  if (t1 && !t1.rows.some((r) => /^\+\d/.test(r.delta))) errors.push('Najbliži: niko nema „+N“ u spisku');
  if (t1 && !/1\/\d/.test(t1.title ?? '')) errors.push(`Najbliži: naslov spiska ne kaže rundu: „${t1.title}“`);
  console.log('spisak posle runde:', t1?.title, '·', (t1?.rows ?? []).map((r) => `${r.name} [${r.note}] ${r.delta} = ${r.score}`).join(' · '));
  await shot(c, '2-posle-runde');

  // 3) Između igara: postolje igre + poredak žurke, bez klizanja u stranu.
  for (let k = 0; k < 400 && !(await c.locator('.final-phone [data-action=next]').count()); k++) { await answer(); await c.waitForTimeout(300); }
  await c.waitForSelector('.final-phone [data-action=next]', { timeout: 5000 }); await c.waitForTimeout(1500);
  for (const [i, p] of ps.entries()) {
    const f = await p.evaluate(() => ({ podium: document.querySelectorAll('.game-podium .podium-spot').length, list: document.querySelectorAll('.standings .score-list li').length, next: document.querySelector('.next-phone')?.textContent ?? '', wide: document.documentElement.scrollWidth - innerWidth }));
    if (f.podium !== 3) errors.push(`između igara (${NAMES[i]}): postolje igre ima ${f.podium} mesta`);
    if (f.list !== 3) errors.push(`između igara (${NAMES[i]}): poredak žurke ima ${f.list} reda`);
    if (!/Bomba/.test(f.next)) errors.push(`između igara (${NAMES[i]}): ne piše koja je sledeća igra`);
    if (f.wide > 2) errors.push(`između igara (${NAMES[i]}): strana klizi u stranu`);
  }
  await noBoard(ps, 'između igara');
  await shot(c, '3-izmedju-igara');

  // 4) Bomba: ko gleda može da navija — emoji proleti preko ekrana ostalih.
  await c.click('[data-action=next]');
  for (const p of ps) await p.click('[data-action=ready]', { timeout: 30000 });
  await c.waitForSelector('.bomb-holder-phone, .bomb-watch', { timeout: 30000 }); await c.waitForTimeout(400);
  bad = await layout(c); if (bad.length) errors.push('Bomba: ' + bad.join(' | '));
  let fan = -1; for (const [i, p] of ps.entries()) if (await p.locator('.bomb-watch .react-btn').count()) { fan = i; break; }
  if (fan < 0) errors.push('Bomba: niko nema dugmad za navijanje');
  else {
    await ps[fan].locator('.bomb-watch .react-btn').first().click();
    const other = ps[(fan + 1) % ps.length];
    await other.waitForSelector('.reacts .react', { timeout: 4000 }).catch(() => errors.push('navijanje: emoji se ne vidi na telefonu drugog igrača'));
    await shot(other, '4-navijanje');
  }
  await c.waitForSelector('.round-table', { timeout: 120000 }); await c.waitForTimeout(1200);
  checkTable('Bomba', NAMES[0], await table(c));
  await shot(c, '5-bum');

  // 5) Kraj žurke: postolje na svakom telefonu, pa točak koji se stvarno vrti.
  await c.waitForSelector('.party-end', { timeout: 150000 }); await c.waitForTimeout(1800);
  for (const [i, p] of ps.entries()) if ((await p.locator('.party-end .podium-spot').count()) !== 3) errors.push(`kraj (${NAMES[i]}): nema postolja`);
  bad = await layout(c); if (bad.length) errors.push('kraj žurke: ' + bad.join(' | '));
  await shot(c, '6-kraj');
  await c.click('[data-action=spin]');
  for (const [i, p] of ps.entries()) {
    await p.waitForSelector('.wheel-online .wheel-wrap.spinning .wheel', { timeout: 8000 }).catch(() => errors.push(`točak (${NAMES[i]}): ne vidi se na telefonu`));
    const turn = () => p.evaluate(() => getComputedStyle(document.querySelector('.wheel-online .wheel')).transform);
    const a = await turn().catch(() => ''); await p.waitForTimeout(350); const z = await turn().catch(() => '');
    if (a === z) errors.push(`točak (${NAMES[i]}): ne vrti se`);
  }
  await shot(ps[1], '7-tocak');
  for (const [i, p] of ps.entries()) await p.waitForSelector('.wheel-online .wheel-wrap.done ~ .penalty-text', { timeout: 20000 }).catch(() => errors.push(`točak (${NAMES[i]}): nema kazne na kraju`));
  await shot(ps[1], '8-kazna');
  const boards = await spy.evaluate(() => window.__boards);
  console.log('„tabla“ poslata (svi imaju novu verziju):', boards, 'puta');
  if (boards) errors.push(`„tabla“ je slata ${boards}× iako je niko ne prikazuje`);

  // ---------------------------------------------------------------- soba 2: jedan telefon sa starijom verzijom
  // Stari telefon glumi „uhoda“: uđe porukom bez oznake „nb“ i javlja se kao pravi telefon.
  const r2 = await room('reflex', NAMES.slice(0, 2));
  const join = (v) => r2.spy.evaluate((v) => window.__ch.postMessage({ type: 'join', payload: { name: 'Stari', avatar: '🐢', v, tok: 'staritelefon1234' }, from: 'oldphone01' }), v);
  await join(0); // pogrešna verzija → domaćin javi svoju
  await r2.spy.waitForFunction(() => window.__v != null, null, { timeout: 5000 }).catch(() => errors.push('domaćin nije javio verziju starom telefonu'));
  await join(await r2.spy.evaluate(() => window.__v));
  await r2.spy.evaluate(() => { window.__ping = setInterval(() => window.__ch.postMessage({ type: 'ping', payload: {}, from: 'oldphone01' }), 1500); });
  await r2.c.waitForFunction(() => document.querySelectorAll('.who-row .who-chip').length === 3, null, { timeout: 8000 }).catch(() => errors.push('stari telefon nije ušao u sobu'));
  await r2.c.click('[data-action=start]');
  for (const p of r2.ps) await p.click('[data-action=ready]');
  await r2.c.click('[data-action=go]', { timeout: 5000 }).catch(() => {}); // „Kreni bez čekanja“ (stari se ne javlja da je spreman)
  await r2.spy.waitForFunction(() => window.__boards > 0, null, { timeout: 30000 }).catch(() => errors.push('starom telefonu ne stiže „tabla“'));
  const html = await r2.spy.evaluate(() => window.__lastBoard ?? '');
  console.log('„tabla“ za stari telefon:', await r2.spy.evaluate(() => window.__boards), 'puta, dužina', html.length);
  if (html.length < 80) errors.push('„tabla“ za stari telefon je prazna');
  await noBoard(r2.ps, 'soba sa starim telefonom');
  // Stari telefon ode (više se ne javlja) → „tabla“ prestaje da se šalje.
  await r2.spy.evaluate(() => clearInterval(window.__ping));
  await r2.c.waitForTimeout(9500);
  const before = await r2.spy.evaluate(() => window.__boards);
  await r2.c.waitForTimeout(6000);
  const after = await r2.spy.evaluate(() => window.__boards);
  if (after !== before) errors.push(`„tabla“ se šalje i kad starog telefona više nema (${before} → ${after})`);

  console.log(errors.length ? 'GREŠKE:\n- ' + errors.join('\n- ') : '✅ telefon bez table: sve u redu');
  await b.close(); process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
