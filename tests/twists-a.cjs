// Probe „preokreta“ (grupa a): svaka igra sa nametnutim preokretima (?twist=…), botovi igraju po pravilu preokreta.
//   node tests/twists-a.cjs [http://localhost:4180] [igra|all] [folder-za-slike]
//   igre: clock reflex bomb chicken duel statue rope
// Botovi čitaju stanje igre preko BroadcastChannel-a (kao telefon), da znaju cilj/pravilo runde.
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:4180';
const ONLY = process.argv[3] || 'all';
const SHOTS = process.argv[4] || null;
const FLAG = `&${process.env.LUDNICA_NET || 'local'}`;

async function room(browser, game, { n = 3, speed = 0.5, twist, motion = false, extra = '' }) {
  const context = await browser.newContext();
  const errors = [];
  const watch = (page, label) => page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  const host = await context.newPage();
  // TV: 1280×720 (ili TV=1080 za 1920×1080)
  await host.setViewportSize(process.env.TV === '1080' ? { width: 1920, height: 1080 } : { width: 1280, height: 720 });
  watch(host, 'host');
  await host.goto(`${BASE}/?host${FLAG}&autoready&only&order=${game}&speed=${speed}&twist=${twist}${extra}`);
  const code = (await host.locator('.room-code').innerText()).replace(/\s/g, '');
  const names = ['Đorđe', 'Mika', 'Žika', 'Pera', 'Laza', 'Sima'].slice(0, n);
  const bots = [];
  for (const [i, name] of names.entries()) {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    watch(page, name);
    await page.goto(`${BASE}/?room=${code}${FLAG}`);
    await page.fill('input[name=name]', name);
    await page.locator('.avatar-pick').nth(i + 4).click();
    await page.click('button[type=submit]');
    await page.waitForSelector('.center-card');
    // Bot vidi stanje kao telefon (window.__g = poslednje stanje igre).
    await page.evaluate((r) => {
      const ch = new BroadcastChannel(`ludnica:${r}`);
      ch.onmessage = (e) => { if (e.data?.type === 'state') { window.__s = e.data.payload; window.__g = e.data.payload.game; } };
    }, code);
    if (motion) {
      await page.evaluate(() => {
        window.__beta = 0; window.__shake = false; window.__still = false;
        setInterval(() => {
          const s = window.__shake ? 6 : 0.3;
          const n = () => (Math.random() - 0.5) * s;
          const w = () => (Math.random() - 0.5) * (window.__shake ? 60 : 3);
          window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: n(), y: 9.8 + n(), z: n() }, rotationRate: { alpha: w(), beta: w(), gamma: w() }, interval: 50 }));
          window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: window.__beta, gamma: 0 }));
        }, 50);
      });
    }
    bots.push({ name, page });
  }
  await host.waitForSelector(`.player-chip:not(.ghost) >> nth=${n - 1}`);
  if (motion) await host.waitForTimeout(2500); // telefoni jave da imaju senzore
  // Poeni u igri: host stranica ih ima u stanju (čitamo preko kanala na posebnoj stranici).
  const spy = await context.newPage();
  await spy.goto(`${BASE}/?room=XXXX${FLAG}`);
  await spy.evaluate((r) => {
    window.badges = new Set();
    const ch = new BroadcastChannel(`ludnica:${r}`);
    ch.onmessage = (e) => { if (e.data?.type === 'state') { window.lastState = e.data.payload; const t = e.data.payload.game?.twist; if (t) window.badges.add(t); } };
  }, code);
  await bots[0].page.click('[data-action=start]');
  const scores = () => spy.evaluate(() => Object.fromEntries(window.lastState.players.map((p) => [p.name, p.score])));
  const twistsSeen = () => spy.evaluate(() => [...window.badges]);
  const hostBadges = new Set();
  // Natpis preokreta na TV-u (pamtimo šta se pojavilo).
  const badgeWatch = setInterval(async () => {
    try { for (const t of await host.locator('.twist-badge b').allInnerTexts()) hostBadges.add(t.trim()); } catch { /* */ }
  }, 300);
  const done = async () => { clearInterval(badgeWatch); await context.close(); };
  return { host, bots, errors, scores, twistsSeen, hostBadges, done, spy };
}

const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const fail = [];
const check = (ok, msg) => { if (!ok) fail.push(msg); console.log(`${ok ? '  ✓' : '  ✗'} ${msg}`); };

// ---------------------------------------------------------------------------
// ⏱️ Sat: pola od X, dva cilja, ritam, zapamti, unazad. Đorđe staje tačno (cilj čita iz stanja), Mika nikad.
async function clock(browser) {
  console.log('⏱️ clock: memo,down,blind,memo,down');
  const r = await room(browser, 'clock', { n: 2, speed: 0.4, twist: 'memo,down,blind,memo,down' });
  const [dj] = r.bots;
  for (let round = 1; round <= 5; round++) {
    await dj.page.waitForSelector(`.clock-phone.ready .round-label:has-text("Runda ${round}/")`, { timeout: 60000 });
    // U stranici: čim se sat iscrta (kao telefon), tapni na svaki cilj (ciljevi iz stanja).
    await dj.page.evaluate(() => new Promise((resolve) => {
      let t0 = null;
      let k = 0;
      // Ciljeve pamti kao čovek: dok se vide na „spremi se“ („Zapamti“ ih posle krije i u stanju).
      const g0 = window.__g;
      const goals = g0.goals ?? [g0.target];
      const tick = () => {
        if (t0 == null) {
          if (!document.querySelector('.clock-phone:not(.ready)')) return requestAnimationFrame(tick);
          t0 = performance.now();
        }
        if (performance.now() - t0 >= goals[k]) {
          document.querySelector('.tap-zone').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
          k += 1;
          if (k >= goals.length) return resolve();
        }
        return requestAnimationFrame(tick);
      };
      tick();
    }));
    if (round === 2) await shot(dj.page, 'tw-clock-two-phone');
    await r.host.waitForSelector('.game-result', { timeout: 30000 });
    const row = await r.spy.evaluate(() => JSON.stringify(window.lastState.game.result?.[0]));
    console.log(`  runda ${round}:`, row);
    if (round === 2) { await r.host.waitForTimeout(1800); await shot(r.host, 'tw-clock-two-result'); }
  }
  await r.host.waitForSelector('.final', { timeout: 60000 });
  const s = await r.scores();
  console.log('  poeni:', JSON.stringify(s), '| natpisi:', [...r.hostBadges].join(', '));
  check(s['Đorđe'] >= 13, `Đorđe staje tačno na svaki cilj → ~15 poena (ima ${s['Đorđe']})`);
  check(s.Mika === 0, `Mika ne staje → 0 (ima ${s.Mika})`);
  check(['Zapamti', 'Unazad', 'Tihi start'].every((t) => [...r.hostBadges].some((b) => b.includes(t))), 'sva tri natpisa preokreta su se videla na TV-u');
  check(!r.errors.length, `bez grešaka na stranicama ${r.errors.join('; ')}`);
  await r.done();
}

// ---------------------------------------------------------------------------
// ⚡ Refleks: obrnuto, duplo, mrak, brojanje, treći put.
// Đorđe tapka tačno na pravi znak (posle 150 ms; u „Mraku“ tek kad se ugasi), Mika tapka na sve ZELENO
// (pada na zeleni SAD! u „Obrnuto“ i „Treći put“), Žika nikad.
async function reflex(browser) {
  console.log('⚡ reflex: reverse,double,dark,count,third');
  const r = await room(browser, 'reflex', { n: 3, speed: 0.6, twist: 'reverse,double,dark,count,third' });
  const [dj, mika] = r.bots;
  const tapper = (page, mode) => page.evaluate((mode) => new Promise((resolve) => {
    const tapped = new Set();
    const stopAt = performance.now() + 240000;
    let started = false; // soba (.center-card) se vidi i pre početka — kraj tek kad je igra već tekla
    const tick = () => {
      if (window.__g?.step === 'live') started = true;
      if (performance.now() > stopAt || (started && document.querySelector('.final, .center-card, .party-final'))) return resolve();
      const zone = document.querySelector('.tap-zone');
      const g = window.__g;
      const sig = g?.signal;
      if (zone && sig && g.step === 'live' && !tapped.has(`${g.round}:${sig.seq}`)) {
        const want = mode === 'smart' ? zone.classList.contains('signal-go') : zone.classList.contains('color-green');
        if (want) {
          tapped.add(`${g.round}:${sig.seq}`);
          setTimeout(() => zone.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })), mode === 'smart' ? (sig.flash ? sig.flash + 250 : 150) : 300);
        }
      }
      return requestAnimationFrame(tick);
    };
    tick();
  }), mode);
  const playing = Promise.all([tapper(dj.page, 'smart'), tapper(mika.page, 'naive')]);
  // Rezultat svake runde (iz stanja koje šalje glavni ekran).
  await r.spy.evaluate(() => {
    window.rounds = {};
    setInterval(() => {
      const g = window.lastState?.game;
      if (g?.id === 'reflex' && g.step === 'result') window.rounds[g.round] = g.result.map((x) => `${window.lastState.players.find((p) => p.id === x.id)?.name}:${x.pts}${x.out ? `(${x.out})` : ''}`).join(' ');
    }, 100);
  });
  if (SHOTS) {
    await r.host.waitForSelector('.round-label:has-text("Runda 3/")', { timeout: 90000 });
    await dj.page.waitForSelector('.blink-cover', { state: 'attached', timeout: 30000 });
    await dj.page.waitForTimeout(80);
    await shot(dj.page, 'tw-reflex-dark-flash');
    await dj.page.waitForTimeout(600);
    await shot(dj.page, 'tw-reflex-dark-cover');
  }
  await r.host.waitForSelector('.final', { timeout: 120000 });
  await playing;
  const s = await r.scores();
  const rounds = await r.spy.evaluate(() => [1, 2, 3, 4, 5].map((k) => window.rounds[k] ?? ''));
  console.log('  runde:', rounds.join(' | '));
  console.log('  poeni:', JSON.stringify(s), '| natpisi:', [...r.hostBadges].join(', '));
  check(s['Đorđe'] >= 13, `Đorđe tapka na pravi znak → ~15 (ima ${s['Đorđe']})`);
  check(rounds[0].includes('Mika:-1'), 'Obrnuto: Mika je pao na zeleni SAD!');
  check(rounds[1].includes('Mika:2'), 'Duplo: Mika je tapnuo oba SAD! (drugi)');
  check(rounds[4].includes('Mika:-1'), 'Treći put: Mika je pao na prvi SAD!');
  check(s['Žika'] === 0, `Žika ne tapka → 0 (ima ${s['Žika']})`);
  check(['Obrnuto', 'Duplo', 'Mrak', 'Brojanje', 'Treći put'].every((t) => [...r.hostBadges].some((b) => b.includes(t))), 'svih pet natpisa preokreta se videlo na TV-u');
  check(!r.errors.length, `bez grešaka na stranicama ${r.errors.join('; ')}`);
  await r.done();
}

// ---------------------------------------------------------------------------
// 💣 Bomba: bot rešava svaki zadatak (kao tests/bomb.cjs) i baca prvom ponuđenom.
const WORD_TO_COLOR = { CRVENU: 'red', PLAVU: 'blue', ZELENU: 'green', 'ŽUTU': 'yellow', 'LJUBIČASTU': 'purple', 'NARANDŽASTU': 'orange' };
const taskShots = new Set();
async function bombBot(page, stop, seen) {
  const ARROW = { '⬆️': 'up', '⬇️': 'down', '⬅️': 'left', '➡️': 'right' };
  const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  // Kad bomba pukne usred klika, dugme nestane: bot ne sme da ga čeka 30 s (prespavao bi sledeću rundu).
  page.setDefaultTimeout(1500);
  while (!stop()) {
    try {
      if (await page.locator('.bomb-holder-phone').count()) {
        await page.waitForTimeout(150);
        const has = async (sel) => (await page.locator(sel).count()) > 0;
        const type = await page.evaluate(() => {
          const t = document.querySelector('.bomb-task');
          if (!t) return null;
          for (const [sel, name] of [['.wire', 'wire'], ['.count-grid', 'count'], ['.max-grid', 'max'], ['.math', 'math'], ['.tap-bomb', 'taps'], ['.pump-gauge', 'pump'], ['.odd-grid', 'odd'], ['.keypad', 'code'], ['.arrow-pad', 'arrow'], ['.throw-target', 'throw']]) if (t.querySelector(sel)) return name;
          return null;
        });
        if (type) seen[type] = (seen[type] ?? 0) + 1;
        if (SHOTS && type && !taskShots.has(type)) { taskShots.add(type); await shot(page, `tw-bomb-task-${type}`); }
        if (type === 'wire') await page.click(`.wire-${WORD_TO_COLOR[(await page.locator('.ink').innerText()).trim()]}`);
        else if (type === 'count') await page.click(`.option:text-is("${(await page.locator('.count-grid span').allInnerTexts()).filter((x) => x === '💣').length}")`);
        else if (type === 'max') await page.click(`.option:text-is("${Math.max(...(await page.locator('.max-grid .option').allInnerTexts()).map(Number))}")`);
        else if (type === 'math') await page.click(`.option:text-is("${Function(`return (${(await page.locator('.math').innerText()).replace('= ?', '').replace('−', '-').replace('×', '*')})`)()}")`);
        else if (type === 'taps') { const need = Number((await page.locator('.tap-bomb span').innerText()).split('/')[1]); for (let i = 0; i < need; i++) await page.click('.tap-bomb'); }
        else if (type === 'pump') {
          const lo = Number(await page.locator('.pump-gauge').getAttribute('data-lo'));
          while (Number(await page.locator('.pump-gauge').getAttribute('data-level')) < lo) await page.click('.pump-btn');
          await page.click('[data-bomb=pump-done]');
        } else if (type === 'odd') {
          const cells = await page.locator('.odd-cell').allInnerTexts();
          await page.locator('.odd-cell').nth(cells.findIndex((c) => cells.filter((x) => x === c).length === 1)).click();
        } else if (type === 'code') { for (const d of await page.locator('.code-digits b').allInnerTexts()) await page.click(`.key[data-v="${d}"]`); }
        else if (type === 'arrow') {
          const flip = (await page.locator('.bomb-task h2').innerText()).includes('SUPROTNO');
          const dir = ARROW[(await page.locator('.arrow-big').innerText()).trim()];
          await page.click(`.arrow-btn[data-v="${flip ? OPP[dir] : dir}"]`);
        } else if (type === 'throw') await page.locator('.throw-target').first().click();
        else if (await has('.pump-btn')) await page.click('.pump-btn');
      }
    } catch { /* ekran se promenio */ }
    await page.waitForTimeout(100);
  }
  page.setDefaultTimeout(30000);
}

// Dve bombe (5 igrača), samo u krug, vruć krompir.
async function bomb(browser) {
  console.log('💣 bomb: two,ring,potato (5 igrača) · short,silent (3 igrača)');
  let r = await room(browser, 'bomb', { n: 5, speed: 0.5, twist: 'two,ring,potato' });
  let stop = false;
  const seen = {};
  let bots = r.bots.map((b) => bombBot(b.page, () => stop, seen));
  // Glavni ekran: koliko bombi istovremeno, i da li bacanja u „krugu“ idu redom.
  await r.spy.evaluate(() => {
    window.track = { maxBombs: 0, ringOk: true, ringPasses: 0, potatoPasses: 0, sums: {} };
    let prev = null;
    setInterval(() => {
      const g = window.lastState?.game;
      if (!g || g.id !== 'bomb') return;
      if (g.step === 'live') {
        window.track.maxBombs = Math.max(window.track.maxBombs, g.bombs.filter((b) => !b.gone).length);
        const b = g.bombs[0];
        if (prev && prev.round === g.round && prev.seq !== b.seq && b.from) {
          if (g.twist === 'ring') {
            window.track.ringPasses += 1;
            const i = g.ring.indexOf(b.from);
            if (g.ring[(i + 1) % g.ring.length] !== b.holder) window.track.ringOk = false;
          }
          if (g.twist === 'potato') window.track.potatoPasses += 1;
        }
        prev = { round: g.round, seq: b.seq };
      }
      if (g.step === 'boom') window.track.sums[g.round] = window.lastState.players.reduce((s, p) => s + p.score, 0);
    }, 40);
  });
  if (SHOTS) {
    await r.host.waitForSelector('.bomb-live.two-bombs', { timeout: 30000 });
    await r.host.waitForTimeout(400);
    await shot(r.host, 'tw-bomb-two-tv');
    await r.host.waitForSelector('.bomb-ring', { timeout: 60000 });
    await r.host.waitForTimeout(400);
    await shot(r.host, 'tw-bomb-ring-tv');
  }
  await r.host.waitForSelector('.final', { timeout: 120000 });
  stop = true;
  await Promise.all(bots);
  let t = await r.spy.evaluate(() => window.track);
  const s = await r.scores();
  console.log('  poeni:', JSON.stringify(s), '| praćenje:', JSON.stringify(t), '| natpisi:', [...r.hostBadges].join(', '));
  check(t.maxBombs === 2, 'Dve bombe: dve bombe istovremeno u igri');
  check(Object.values(s).reduce((a, b) => a + b, 0) === 8, 'zbir poena: 2 eksplozije (5 igrača: +2 svaka) + 1 + 1 = 8');
  check(t.ringOk && t.ringPasses >= 1, `Samo u krug: svako bacanje ide sledećem u krugu (${t.ringPasses} bacanja)`);
  check(t.potatoPasses >= 3, `Vruć krompir: brza bacanja bez zadatka (${t.potatoPasses})`);
  check(['Dve bombe', 'Samo u krug', 'Vruć krompir'].every((x) => [...r.hostBadges].some((b) => b.includes(x))), 'natpisi preokreta su se videli na TV-u');
  check(!r.errors.length, `bez grešaka na stranicama ${r.errors.join('; ')}`);
  await r.done();

  r = await room(browser, 'bomb', { n: 3, speed: 0.3, twist: 'classic,short,silent' });
  stop = false;
  const seen2 = {};
  bots = r.bots.map((b) => bombBot(b.page, () => stop, seen2));
  await r.spy.evaluate(() => {
    window.track = { heat: {}, start: {}, len: {} };
    setInterval(() => {
      const g = window.lastState?.game;
      if (!g || g.id !== 'bomb') return;
      if (g.step === 'live') {
        window.track.heat[g.twist] = Math.max(window.track.heat[g.twist] ?? 0, g.heat);
        window.track.start[g.round] ??= performance.now();
      }
      if (g.step === 'boom' && window.track.start[g.round] && !window.track.len[g.twist]) window.track.len[g.twist] = Math.round(performance.now() - window.track.start[g.round]);
    }, 40);
  });
  if (SHOTS) {
    await r.bots[0].page.waitForSelector('.bomb-holder-phone, .bomb-watch', { timeout: 30000 });
    for (const b of r.bots) if (await b.page.locator('.bomb-holder-phone').count()) await shot(b.page, 'tw-bomb-hard-phone');
  }
  await r.host.waitForSelector('.final', { timeout: 120000 });
  stop = true;
  await Promise.all(bots);
  t = await r.spy.evaluate(() => window.track);
  console.log('  praćenje:', JSON.stringify(t), '| zadaci:', JSON.stringify(seen2), '| natpisi:', [...r.hostBadges].join(', '));
  check(t.heat.silent === 0, 'Tihi fitilj: nema vrućine (tresenja) cele runde');
  check(t.len.short < 4500, `Kratak fitilj: runda kratka (${t.len.short} ms pri brzini 0,3)`);
  check(['Kratak fitilj', 'Tihi fitilj'].every((x) => [...r.hostBadges].some((b) => b.includes(x))), 'natpisi preokreta su se videli na TV-u');
  check(!r.errors.length, `bez grešaka na stranicama ${r.errors.join('; ')}`);
  console.log('  vrste zadataka (sve probe):', JSON.stringify({ ...seen, ...seen2 }));
  await r.done();
}

// ---------------------------------------------------------------------------
// 🐔 Kukavica: zlatni balon, slepo, veliki lav. Đorđe izlazi čim može, Mika na ❓ (ili ≥ 4), Žika nikad.
async function chicken(browser) {
  console.log('🐔 chicken: gold,blind,lion');
  const r = await room(browser, 'chicken', { n: 3, speed: 0.5, twist: 'gold,blind,lion' });
  let finished = false;
  const run = async (page, want) => {
    while (!finished) {
      try {
        const t = await page.locator('#p-value').innerText({ timeout: 100 }).catch(() => null);
        if (t != null && want(t)) await page.click('.tap-zone');
      } catch { /* */ }
      await page.waitForTimeout(40);
    }
  };
  const [dj, mika] = r.bots;
  const bots = [run(dj.page, (t) => t !== '0'), run(mika.page, (t) => t === '❓' || Number(t) >= 4)];
  await r.spy.evaluate(() => {
    window.res = {}; window.blindShown = false;
    setInterval(() => {
      const g = window.lastState?.game;
      if (!g || g.id !== 'chicken') return;
      if (g.step === 'live' && g.twist === 'blind' && g.value === null) window.blindShown = true;
      if (g.step === 'pop') window.res[g.twist] = g.result;
    }, 40);
  });
  if (SHOTS) {
    await r.host.waitForSelector('.crash-value.gold', { timeout: 30000 });
    await r.host.waitForTimeout(1500);
    await shot(r.host, 'tw-chicken-gold-tv');
  }
  await r.host.waitForSelector('.final', { timeout: 120000 });
  finished = true;
  await Promise.all(bots);
  const res = await r.spy.evaluate(() => window.res);
  const blindShown = await r.spy.evaluate(() => window.blindShown);
  const s = await r.scores();
  console.log('  poeni:', JSON.stringify(s), '| pucanja:', JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.bust]))), '| natpisi:', [...r.hostBadges].join(', '));
  check(s['Žika'] === 0, `Žika nikad ne izlazi → 0 (ima ${s['Žika']})`);
  check(res.gold?.timeline.every((x) => x.value % 2 === 0) && res.gold.bust % 2 === 0, 'Zlatni balon: sve vrednosti su duple (parne)');
  check(res.blind?.bust <= 3 || blindShown, 'Slepo: posle 3 tabla više ne zna broj (❓)');
  check(res.lion?.timeline.find((x) => x.id === res.lion.lion)?.bonus === 3, 'Veliki lav: poslednji izašli dobija +3');
  check(['Zlatni balon', 'Slepo', 'Veliki lav'].every((x) => [...r.hostBadges].some((b) => b.includes(x))), 'natpisi preokreta su se videli na TV-u');
  check(!r.errors.length, `bez grešaka na stranicama ${r.errors.join('; ')}`);
  await r.done();
}

// ---------------------------------------------------------------------------
// 🤠 Dvoboj (3 telefona sa senzorom): trostruki dvoboj, pucaj u nebo, kapisle.
// Na PUC! botovi podignu telefon posle 150/300/250 ms. U „Pucaj u nebo“ prvo samo do vodoravno (ne sme da važi),
// pa posle 400 ms visoko.
async function duel(browser) {
  console.log('🤠 duel: triple,high,cap');
  const r = await room(browser, 'duel', { n: 3, speed: 0.4, twist: 'triple,high,cap', motion: true });
  const delays = [150, 300, 250];
  let finished = false;
  const run = async (page, delay) => {
    let busy = false;
    while (!finished) {
      try {
        if (await page.locator('.bet-zone .throw-target').count()) await page.locator('.bet-zone .throw-target').first().click();
        else if (await page.locator('.duel-phone:not(.standoff):not(.ready)').count()) await page.evaluate(() => { window.__beta = -80; });
        else if (!busy && (await page.locator('[data-duel-signal]').count())) {
          busy = true;
          await page.evaluate((delay) => new Promise((resolve) => {
            const tick = () => {
              const zone = document.querySelector('[data-duel-signal]');
              if (!zone) return resolve();
              if (zone.dataset.duelSignal !== 'go') return requestAnimationFrame(tick);
              const high = window.__g?.twist === 'high';
              setTimeout(() => {
                window.__beta = 0;
                if (high) setTimeout(() => { window.__beta = 70; resolve(); }, 400);
                else resolve();
              }, delay);
            };
            tick();
          }), delay);
        } else if (busy && !(await page.locator('[data-duel-signal]').count())) busy = false;
      } catch { /* */ }
      await page.waitForTimeout(50);
    }
  };
  const bots = r.bots.map((b, i) => run(b.page, delays[i]));
  await r.spy.evaluate(() => {
    window.res = {}; window.capSnd = new Set(); window.maxDuelists = 0;
    setInterval(() => {
      const g = window.lastState?.game;
      if (!g || g.id !== 'duel') return;
      if (g.duel) window.maxDuelists = Math.max(window.maxDuelists, g.duel.ids.length);
      if (g.twist === 'cap' && g.signal?.kind === 'fake') window.capSnd.add(g.signal.snd);
      if (g.step === 'result') window.res[g.twist] = { ...g.result, draws: g.draws, names: Object.fromEntries(window.lastState.players.map((p) => [p.id, p.name])) };
    }, 30);
  });
  if (SHOTS) {
    await r.host.waitForSelector('.arena.three', { timeout: 30000 });
    await r.host.waitForTimeout(600);
    await shot(r.host, 'tw-duel-triple-tv');
    await r.host.waitForSelector('.arena.three .crown', { timeout: 30000 });
    await r.host.waitForTimeout(600);
    await shot(r.host, 'tw-duel-triple-result');
  }
  await r.host.waitForSelector('.final', { timeout: 120000 });
  finished = true;
  await Promise.all(bots);
  const res = await r.spy.evaluate(() => window.res);
  const capSnd = await r.spy.evaluate(() => [...window.capSnd]);
  const maxDuelists = await r.spy.evaluate(() => window.maxDuelists);
  const s = await r.scores();
  const name = (k, id) => res[k]?.names[id];
  console.log('  poeni:', JSON.stringify(s), '| trostruki:', name('triple', res.triple?.winner), '>', name('triple', res.triple?.second), '| nebo:', JSON.stringify(res.high?.draws), '| kapisle zvuci:', capSnd.join(','));
  check(maxDuelists === 3, 'Trostruki dvoboj: troje u dvoboju odjednom');
  check(name('triple', res.triple?.winner) === 'Đorđe' && name('triple', res.triple?.second) === 'Žika', 'Trostruki: najbrži +3 (Đorđe), drugi +1 (Žika)');
  const winMs = res.high?.draws?.[res.high?.winner]?.ms;
  check(winMs >= 350, `Pucaj u nebo: vodoravno ne važi — pucanj tek kad je telefon visoko (${winMs} ms)`);
  check(res.cap?.winner && capSnd.every((x) => x === 'tick'), 'Kapisle: lažnjaci škljocaju, dvoboj ima pobednika');
  check(['Trostruki', 'Pucaj u nebo', 'Kapisle'].every((x) => [...r.hostBadges].some((b) => b.includes(x))), 'natpisi preokreta su se videli na TV-u');
  check(!r.errors.length, `bez grešaka na stranicama ${r.errors.join('; ')}`);
  await r.done();
}

// ---------------------------------------------------------------------------
// 🗿 Statua (3 telefona sa senzorom): ples, puna čaša, zemljotres.
// Đorđe trese telefon SAMO dok svira muzika (u plesu ne sme da prospe), Mika trese kad muzika stane (prospe),
// Žika miruje (u 2. i 3. rundi prospe posle 9 s, da runda ne traje dugo).
async function statue(browser) {
  console.log('🗿 statue: dance,tight,quake');
  const r = await room(browser, 'statue', { n: 3, speed: 0.5, twist: 'dance,tight,quake', motion: true });
  const [dj, mika, zika] = r.bots;
  let finished = false;
  const loop = async (page, fn) => { while (!finished) { try { await fn(); } catch { /* */ } await page.waitForTimeout(60); } };
  const shake = (page, on) => page.evaluate((v) => { window.__shake = v; }, on);
  const bots = [
    loop(dj.page, async () => shake(dj.page, (await dj.page.locator('.statue-phone.dancing').count()) > 0)),
    loop(mika.page, async () => {
      const g = await mika.page.evaluate(() => window.__g);
      // Mika: u plesu trese kad muzika NE svira (posle predaha), inače miruje.
      const freeze = g?.twist === 'dance' && g.step === 'live' && g.music === false;
      if (freeze) await mika.page.waitForTimeout(1500);
      const g2 = await mika.page.evaluate(() => window.__g);
      await shake(mika.page, freeze && g2?.music === false);
    }),
    (async () => {
      let done = 0;
      while (!finished) {
        const g = await zika.page.evaluate(() => window.__g).catch(() => null);
        if (g?.step === 'live' && g.round >= 2 && done < g.round) {
          done = g.round;
          await zika.page.waitForTimeout(9000);
          await shake(zika.page, true);
          await zika.page.waitForTimeout(2000);
          await shake(zika.page, false);
        }
        await zika.page.waitForTimeout(100);
      }
    })(),
  ];
  await r.spy.evaluate(() => {
    window.st = { out: {}, sens: {}, maxMs: {}, cmds: {}, music: false };
    setInterval(() => {
      const g = window.lastState?.game;
      if (!g || g.id !== 'statue' || g.step !== 'live') return;
      const name = (id) => window.lastState.players.find((p) => p.id === id)?.name;
      window.st.out[g.twist] = g.out.map(name);
      window.st.sens[g.twist] = g.sens;
      window.st.maxMs[g.twist] = g.maxMs;
      if (g.music) window.st.music = true;
      if (g.command) { window.st.cmds[g.twist] ??= {}; window.st.cmds[g.twist][g.command.seq] ??= performance.now(); }
    }, 50);
  });
  if (SHOTS) {
    await r.host.waitForSelector('.statue-live.dancing', { timeout: 60000 });
    await r.host.waitForTimeout(500);
    await shot(r.host, 'tw-statue-dance-tv');
    await shot(dj.page, 'tw-statue-dance-phone');
  }
  await r.host.waitForSelector('.final', { timeout: 200000 });
  finished = true;
  await Promise.all(bots);
  const st = await r.spy.evaluate(() => window.st);
  const gaps = Object.values(st.cmds.quake ?? {}).sort((a, b) => a - b).map((t, i, a) => (i ? t - a[i - 1] : null)).filter(Boolean);
  const avg = gaps.reduce((a, b) => a + b, 0) / (gaps.length || 1);
  console.log('  ispali:', JSON.stringify(st.out), '| osetljivost:', JSON.stringify(st.sens), '| dužine:', JSON.stringify(st.maxMs), '| zemljotres razmak:', Math.round(avg), 'ms');
  check(st.music, 'Ples: muzika je svirala');
  check(!(st.out.dance ?? []).includes('Đorđe'), 'Ples: Đorđe trese telefon samo dok svira muzika — nije prosuo');
  check((st.out.dance ?? []).includes('Mika'), 'Ples: Mika trese kad muzika stane — prosuo');
  check(st.sens.tight === 1.6 && st.maxMs.tight <= 34000, 'Puna čaša: osetljivije (×1,6) i kraća runda');
  check(gaps.length >= 2 && avg < 3500, `Zemljotres: zadaci na manje od 3,5 s (${Math.round(avg)} ms)`);
  check(['Ples', 'Puna čaša', 'Zemljotres'].every((x) => [...r.hostBadges].some((b) => b.includes(x))), 'natpisi preokreta su se videli na TV-u');
  check(!r.errors.length, `bez grešaka na stranicama ${r.errors.join('; ')}`);
  await r.done();
}

// ---------------------------------------------------------------------------
// 🪢 Konopac: izdajnik, zlatnih 5 s, sprint (4 igrača, svi jednako brzi) · svako za sebe, nokaut (3 igrača).
const rowBot = (page, every) => page.evaluate((every) => new Promise((resolve) => {
  let side = 'L'; let started = false; const stopAt = performance.now() + 200000;
  const tick = () => {
    if (performance.now() > stopAt || (started && document.querySelector('.center-card'))) return resolve();
    const btn = document.querySelector(`.oar[data-rope="${side}"]:not([disabled])`);
    if (btn) { started = true; btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); side = side === 'L' ? 'R' : 'L'; }
    setTimeout(tick, every);
  };
  tick();
}), every);
async function rope(browser) {
  console.log('🪢 rope: swap,gold5,sprint (4) · ffa,knock (3)');
  let r = await room(browser, 'rope', { n: 4, speed: 0.5, twist: 'swap,gold5,sprint' });
  const track = () => r.spy.evaluate(() => {
    window.tr = { swap: null, gold: false, total: {}, res: {} };
    setInterval(() => {
      const g = window.lastState?.game;
      if (!g || g.id !== 'rope') return;
      if (g.swap) window.tr.swap = g.swap.ids.map((id) => window.lastState.players.find((p) => p.id === id)?.name);
      if (g.gold) window.tr.gold = true;
      if (g.total) window.tr.total[g.twist] = g.total;
      if (g.step === 'result') window.tr.res[g.twist] = { ...g.result, taps: g.taps, pos: g.pos };
    }, 40);
  });
  await track();
  let rowing = Promise.all(r.bots.map((b) => rowBot(b.page, 160)));
  if (SHOTS) {
    await r.host.waitForSelector('.rope-swap', { state: 'attached', timeout: 60000 });
    await r.host.waitForTimeout(300);
    await shot(r.host, 'tw-rope-swap-tv');
    for (const b of r.bots) if (await b.page.locator('.rope-swapped').count()) { await shot(b.page, 'tw-rope-swap-phone'); break; }
  }
  await r.host.waitForSelector('.final', { timeout: 200000 });
  await rowing;
  let tr = await r.spy.evaluate(() => window.tr);
  console.log('  izdajnici:', JSON.stringify(tr.swap), '| zlatno:', tr.gold, '| dužine:', JSON.stringify(tr.total), '| natpisi:', [...r.hostBadges].join(', '));
  check(tr.swap?.length === 2, 'Izdajnik: po jedan iz svakog tima je prešao na drugu stranu');
  check(tr.gold, 'Zlatnih 5 s: poslednjih 5 s tapovi vuku duplo');
  check(tr.total.sprint <= 11000 && tr.total.gold5 >= 15000, `Sprint kratak (${tr.total.sprint} ms), obična runda 15–25 s (${tr.total.gold5} ms)`);
  check(['Izdajnik', 'Zlatnih 5', 'Sprint'].every((x) => [...r.hostBadges].some((b) => b.includes(x))), 'natpisi preokreta su se videli na TV-u');
  check(!r.errors.length, `bez grešaka na stranicama ${r.errors.join('; ')}`);
  await r.done();

  r = await room(browser, 'rope', { n: 3, speed: 0.5, twist: 'ffa,knock' });
  await track();
  rowing = Promise.all(r.bots.map((b, i) => rowBot(b.page, [60, 140, 220][i])));
  if (SHOTS) {
    await r.host.waitForSelector('.ffa-lane .taps:not(:empty)', { timeout: 60000 });
    await r.host.waitForTimeout(3000);
    await shot(r.host, 'tw-rope-ffa-tv');
    await shot(r.bots[1].page, 'tw-rope-ffa-phone');
  }
  await r.host.waitForSelector('.rope-live .round-label:has-text("Runda 2/")', { timeout: 120000 });
  const afterFfa = await r.scores();
  await r.host.waitForSelector('.final', { timeout: 200000 });
  await rowing;
  tr = await r.spy.evaluate(() => window.tr);
  console.log('  svako za sebe:', JSON.stringify(afterFfa), '| nokaut:', JSON.stringify({ ko: tr.res.knock?.knockout, pos: tr.res.knock?.pos }));
  check(afterFfa['Đorđe'] === 3 && afterFfa.Mika === 2 && afterFfa['Žika'] === 1, 'Svako za sebe: 3/2/1 po broju tapova');
  check(tr.res.knock?.knockout && Math.abs(tr.res.knock.pos) === 50, 'Nokaut: pobeda već na pola puta (±50)');
  check(!r.errors.length, `bez grešaka na stranicama ${r.errors.join('; ')}`);
  await r.done();
}

const GAMES = { clock, reflex, bomb, chicken, duel, statue, rope };

(async () => {
  const browser = await chromium.launch();
  const list = ONLY === 'all' ? Object.keys(GAMES) : ONLY.split(',');
  for (const name of list) await GAMES[name](browser);
  await browser.close();
  if (fail.length) { console.error('GREŠKE:', fail); process.exit(1); }
  console.log('OK ✅');
})().catch((e) => { console.error(e); process.exit(1); });
