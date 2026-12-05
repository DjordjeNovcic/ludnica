// Proba: tabla na telefonu u online sobi (bez TV-a) — „Najbliži“ pa „Bomba“, dva igrača.
//   • dugmad 📺 i ⏭ ne stoje preko teksta igre (traka za dugmad);
//   • tabla zauzima samo onoliko mesta koliko ima sadržaja i ništa od sadržaja nije odsečeno;
//   • na tabli nema trake „Kreće!“ ni duple „Sledeća igra“;
//   • dugme 📺 otvara tablu samo za tu igru — sledeća igra opet kreće bez table;
//   • između igara medalja ne zalazi pod tablu.
//   node tests/board-fit.cjs [http://localhost:4180] [folder-za-slike] [širina×visina]
const { chromium } = require('playwright');
const B = process.argv[2] || 'http://localhost:4180'; const out = process.argv[3]; const [W, H] = (process.argv[4] || '390x844').split('x').map(Number);
(async () => {
  const b = await chromium.launch(); const errors = [];
  const ctx = await b.newContext({ viewport: { width: W, height: H }, hasTouch: true });
  const c = await ctx.newPage(); c.on('pageerror', (e) => errors.push(e.message));
  await c.goto(`${B}/?online&local&twist=off&speed=0.4&order=closest,bomb`);
  await c.fill('input[name=name]', 'Đorđe'); await c.click('button[type=submit]'); await c.waitForSelector('.invite-code');
  const code = (await c.locator('.invite-code').innerText()).trim();
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${B}/?room=${code}&local`); await p.fill('input[name=name]', 'Lile'); await p.click('button[type=submit]'); await p.waitForSelector('.center-card');
  await c.click('[data-action=start]');
  for (const page of [c, p]) await page.click('[data-action=ready]');
  const shot = async (name) => { if (out) await c.screenshot({ path: `${out}/${name}.png` }); };

  // Da li se dugmad u traci preklapaju sa tekstom ili poljima igre?
  const overlaps = () => c.evaluate(() => {
    const hit = (a, r) => a.left < r.right - 1 && a.right > r.left + 1 && a.top < r.bottom - 1 && a.bottom > r.top + 1;
    const bars = [...document.querySelectorAll('.board-toggle, .skip-btn')].map((el) => el.getBoundingClientRect());
    const bad = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim() || n.parentElement.closest('.board-toggle, .skip-btn, [aria-hidden="true"]')) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width && r.height && bars.some((a) => hit(a, r))) bad.push(n.nodeValue.trim().slice(0, 30));
    }
    for (const el of document.querySelectorAll('#app input, #app button:not(.board-toggle):not(.skip-btn)')) { const r = el.getBoundingClientRect(); if (r.width && bars.some((a) => hit(a, r))) bad.push(`<${el.tagName.toLowerCase()}>`); }
    return bad;
  });
  // Isečak table: koliko je visok, gde je sadržaj i da li je nešto od teksta van vidljivog dela.
  const board = () => c.evaluate(() => {
    const frame = document.querySelector('iframe.board'); const wrap = document.querySelector('.board-wrap');
    const doc = frame.contentDocument; const root = doc.getElementById('app');
    const fr = frame.getBoundingClientRect(); const wr = wrap.getBoundingClientRect(); const scale = fr.width / frame.offsetWidth;
    const view = doc.defaultView; const range = doc.createRange();
    let top = Infinity; let bottom = -Infinity; const cut = [];
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!n.nodeValue.trim() || el.closest('[aria-hidden="true"]')) continue;
      let seen = true;
      for (let e = el; e && e !== root; e = e.parentElement) { const cs = view.getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0' || cs.position === 'fixed') { seen = false; break; } }
      if (!seen) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (!r.width || !r.height) continue;
        const y0 = fr.top + r.top * scale; const y1 = fr.top + r.bottom * scale; const x0 = fr.left + r.left * scale; const x1 = fr.left + r.right * scale;
        top = Math.min(top, y0); bottom = Math.max(bottom, y1);
        if (y0 < wr.top - 1 || y1 > wr.bottom + 1 || x0 < wr.left - 1 || x1 > wr.right + 1) cut.push(n.nodeValue.trim().slice(0, 30));
      }
    }
    const shown = (sel) => [...root.querySelectorAll(sel)].some((el) => el.getBoundingClientRect().height > 0);
    return { hidden: document.body.classList.contains('board-hidden'), wrapH: Math.round(wr.height), contentH: Math.round(bottom - top), cut, scale: +scale.toFixed(3), strip: shown('.ready-strip'), nextUp: shown('.next-up'), bottom: Math.round(wr.bottom) };
  });
  const checkBoard = (what, i) => {
    console.log(`${what}: tabla ${i.wrapH}px (${Math.round(100 * i.wrapH / H)} % ekrana), sadržaj ${i.contentH}px, uvećanje ${i.scale}`);
    if (i.hidden) errors.push(`${what}: tabla nije vidljiva`);
    if (i.cut.length) errors.push(`${what}: odsečen tekst na tabli: ${[...new Set(i.cut)].join(' | ')}`);
    if (i.wrapH > H * 0.45 + 8) errors.push(`${what}: tabla zauzima više od 45 % ekrana (${i.wrapH}px)`);
    if (i.wrapH - i.contentH > 110) errors.push(`${what}: na tabli je ${i.wrapH - i.contentH}px praznog prostora`);
    if (i.strip) errors.push(`${what}: na tabli je traka „Kreće!“`);
  };

  // 1) Pitanje: tabla je sakrivena, dugmad su u svojoj traci i ne stoje preko pitanja.
  await c.waitForSelector('input[name=guess], .closest-phone input, #app input', { timeout: 30000 });
  await c.waitForTimeout(500);
  if (!(await c.evaluate(() => document.body.classList.contains('board-hidden')))) errors.push('tabla je otvorena dok se odgovara (treba da je sakrivena)');
  if (!(await c.evaluate(() => document.body.classList.contains('has-bar')))) errors.push('nema trake za dugmad (has-bar)');
  let bad = await overlaps(); if (bad.length) errors.push('dugmad stoje preko: ' + bad.join(' | '));
  await shot('1-pitanje');

  // 2) 📺 Tabla: otvara se, dugme i dalje ne stoji ni preko čega, ništa nije odsečeno.
  await c.click('.board-toggle'); await c.waitForTimeout(500);
  checkBoard('otvorena tabla', await board());
  bad = await overlaps(); if (bad.length) errors.push('sa otvorenom tablom dugmad stoje preko: ' + bad.join(' | '));
  if (!/Sakrij|Hide/.test(await c.locator('.board-toggle').innerText())) errors.push('dugme ne nudi „Sakrij tablu“');
  await shot('2-tabla-otvorena');
  await c.click('.board-toggle'); await c.waitForTimeout(200);
  if (!(await c.evaluate(() => document.body.classList.contains('board-hidden')))) errors.push('„Sakrij tablu“ nije sakrilo tablu');
  await c.click('.board-toggle'); // ostaje otvorena do kraja ove igre

  // 3) Tačan odgovor (tabla se pokazuje sama): visina po sadržaju.
  await c.waitForFunction(() => /:reveal$/.test(document.querySelector('iframe.board')?.contentDocument?.querySelector('.stage')?.dataset.key ?? ''), null, { timeout: 60000 });
  await c.waitForTimeout(900);
  checkBoard('tačan odgovor', await board());
  await shot('3-odgovor');

  // 4) Između igara: bez duple „Sledeća“, medalja je ispod table.
  await c.waitForSelector('.final-phone [data-action=next]', { timeout: 240000 }); await c.waitForTimeout(1200);
  const fin = await board(); checkBoard('između igara', fin);
  if (fin.nextUp) errors.push('između igara: „Sledeća igra“ je i na tabli i na telefonu');
  const medalTop = await c.evaluate(() => Math.round(document.querySelector('.final-phone > .huge').getBoundingClientRect().top));
  if (medalTop < fin.bottom) errors.push(`medalja zalazi pod tablu (${medalTop} < ${fin.bottom})`);
  await shot('4-izmedju-igara');

  // 5) Sledeća igra: tabla je opet sakrivena dok se igra (dugme 📺 važi samo za jednu igru).
  await c.click('[data-action=next]');
  for (const page of [c, p]) await page.click('[data-action=ready]', { timeout: 30000 });
  await c.waitForFunction(() => document.body.classList.contains('has-bar'), null, { timeout: 30000 }); await c.waitForTimeout(400);
  if (!(await c.evaluate(() => document.body.classList.contains('board-hidden')))) errors.push('tabla je ostala otvorena i u sledećoj igri');
  bad = await overlaps(); if (bad.length) errors.push('Bomba: dugmad stoje preko: ' + bad.join(' | '));
  await shot('5-sledeca-igra');
  // …a kad bomba pukne, tabla se pokaže sama.
  await c.waitForFunction(() => /:boom$/.test(document.querySelector('iframe.board')?.contentDocument?.querySelector('.stage')?.dataset.key ?? '') && !document.body.classList.contains('board-hidden'), null, { timeout: 120000 });
  await c.waitForTimeout(900);
  checkBoard('bomba je pukla', await board());
  await shot('6-bum');

  console.log(errors.length ? 'GREŠKE:\n- ' + errors.join('\n- ') : '✅ tabla na telefonu: sve u redu');
  await b.close(); process.exit(errors.length ? 1 : 0);
})();
