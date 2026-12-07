import { isNative, keepScreenOn, setupNative } from './native.js';
import { APP_STORE_URL, appleLogo, offerApp } from './store.js';
import { SAVE_MAX_AGE, startHost } from './host.js';
import { startPlayer } from './player.js';
import { enableTapFx, esc, makeCode, pruneStore } from './ui.js';
import { freeRoomCode } from './net.js';
import { GAME_ORDER, metaOf } from './games/index.js';
import { L, LANGS, gamesWord, getLang, setLang } from './i18n.js';
import { balloonArt } from './art.js';
import { RECORDS, getStats, medalTotals } from './stats.js';
import { countVisit } from './usage.js';
import { bombArt } from './art/bomb.js';
import { handArt } from './art/rps.js';

// Instalacija na telefon (PWA): service worker + dugme „Instaliraj“ kad browser to dozvoli.
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  document.querySelector('[data-home-install]')?.removeAttribute('hidden');
});
const standalone = () => isNative() || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

setupNative();
pruneStore();
const app = document.getElementById('app');
// Brojači koji „odbrojavaju“ (CSS @property) — samo gde browser to ume; inače se odmah vidi konačan broj.
if (window.CSS?.registerProperty) document.documentElement.classList.add('has-prop');

// Ako nešto neočekivano pukne, igrač ne sme da ostane pred zaleđenim ekranom bez objašnjenja:
// pojavi se traka sa dugmetom „Osveži“ (osvežavanje vraća igrača u istu sobu).
let crashShown = false;
function showCrash() {
  if (crashShown) return;
  crashShown = true;
  const bar = document.createElement('div');
  bar.className = 'crash-bar';
  bar.innerHTML = `<span>⚠️ ${L('Nešto je zapelo. Ako igra stoji, osveži stranicu.', 'Something went wrong. If the game is stuck, reload the page.')}</span><button class="btn" type="button">${L('Osveži', 'Reload')}</button><button class="crash-x" type="button" aria-label="${L('Zatvori', 'Close')}">✕</button>`;
  bar.querySelector('.btn').addEventListener('click', () => location.reload());
  bar.querySelector('.crash-x').addEventListener('click', () => bar.remove());
  document.body.append(bar);
}
window.addEventListener('error', (event) => { if (event.error) showCrash(); });
window.addEventListener('unhandledrejection', (event) => {
  // Odbijena dozvola (mikrofon, senzori, deljenje) nije kvar.
  const name = event.reason?.name ?? '';
  if (['NotAllowedError', 'AbortError', 'NotFoundError'].includes(name)) return;
  showCrash();
});
const params = new URLSearchParams(location.search);

const speed = Number(params.get('speed')) || 1;
const only = params.has('only');
const autoready = params.has('autoready');
const order = params.get('order')?.split(',').filter(Boolean) ?? null;

let homeShown = false; // logo „upada“ samo pri prvom otvaranju, ne pri svakoj promeni pogleda
enableTapFx();
countVisit();
boot();

async function boot() {
  if (params.has('host') || params.has('online')) {
    app.innerHTML = `<section class="home-card"><h1 class="logo">Ludnica<span>!</span></h1><p class="tagline">${L('Pravim sobu…', 'Creating a room…')}</p></section>`;
    document.body.className = 'home';
    const online = !params.has('host');
    // 🤖 „Probaj sam“: online soba samo na ovom telefonu (bez servera), sa robotima.
    const solo = online && params.has('solo') && params.has('local');
    if (solo) app.querySelector('.tagline').textContent = L('Roboti se zagrevaju… 🤖', 'Robots warming up… 🤖');
    const restore = savedRoom(online, solo);
    // „fresh“ (nova soba sa početne) važi samo jednom — osvežavanje posle toga treba da vrati istu sobu.
    if (params.has('fresh')) { params.delete('fresh'); history.replaceState(null, '', `?${params.toString().replace(/=(?=&|$)/g, '')}`); }
    let code = restore?.code;
    try {
      code ??= await freeRoomCode(makeCode);
    } catch {
      // Nema veze sa serverom (nema interneta, blokiran Google): jasna poruka umesto večitog „Pravim sobu…“.
      app.innerHTML = `<section class="home-card"><h1 class="logo">Ludnica<span>!</span></h1><p class="tagline">📡 ${L('Nema veze', 'No connection')}</p><p class="home-sub">${L('Ne možemo da dođemo do servera igre. Proveri internet pa pokušaj ponovo.', "We can't reach the game server. Check your internet and try again.")}</p><button class="btn primary big" type="button" data-retry>${L('Pokušaj ponovo', 'Try again')}</button><a class="link" href="./">← ${L('Početna', 'Home')}</a></section>`;
      app.querySelector('[data-retry]').addEventListener('click', () => boot());
      return;
    }
    keepScreenOn();
    if (!online) {
      startHost(app, { speed, only, autoready, order, code, restore });
    } else {
      // Online soba bez TV-a: glavni ekran radi nevidljivo na ovom telefonu,
      // a ovaj telefon je ujedno i prvi igrač.
      startHost(document.createElement('div'), { speed, online: true, only, autoready, order, code, restore, solo });
      startPlayer(app, code, { creator: true, solo });
    }
  } else if (params.has('room')) {
    // Šifra iz linka: tačno 4 slova (inače bi neobični znakovi srušili vezu sa bazom).
    const room = String(params.get('room') ?? '').trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(room)) return renderHome('join', L('Ovaj link nema ispravnu šifru sobe. Upiši šifru od 4 slova.', "This link doesn't have a valid room code. Enter the 4-letter code."));
    keepScreenOn();
    startPlayer(app, room);
  } else {
    renderHome(params.has('join') ? 'join' : params.has('new') ? 'new' : 'start');
  }
}

// Osvežena stranica glavnog ekrana (ili iPhone koji je izbacio karticu iz memorije) nastavlja istu sobu.
// Samo pri osvežavanju / povratku, ili ako je soba sačuvana pre manje od 2 minuta.
function savedRoom(online, solo = false) {
  if (params.has('fresh')) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(`ludnica:host:${solo ? 'solo' : online ? 'online' : 'tv'}`) ?? 'null');
    if (!saved?.code || !/^[A-Z]{4}$/.test(saved.code)) return null;
    const age = Date.now() - (saved.savedAt ?? 0);
    const nav = performance.getEntriesByType?.('navigation')?.[0]?.type;
    if (age < 2 * 60 * 1000 || ((nav === 'reload' || nav === 'back_forward') && age < SAVE_MAX_AGE)) return saved;
  } catch { /* nema sačuvane sobe */ }
  return null;
}

// Množina u srpskom: 1 žurka, 3 žurke, 5 žurki. (Obična funkcija, ne const — boot() gore crta početnu pre nego što se stigne dovde.)
function srForm(n, one, few, many) {
  return n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
}

// 🏅 Moje medalje: sve što je ovaj telefon osvojio (stats.js) — žurke, medalje po igrama, lični rekordi.
function medalsView() {
  const s = getStats();
  const total = medalTotals(s);
  const recs = Object.entries(RECORDS).filter(([key]) => s.records[key]);
  const games = GAME_ORDER.filter((gid) => s.medals[gid]?.some(Boolean));
  const medals = (m) => ['🥇', '🥈', '🥉'].map((e, i) => `<span class="${m[i] ? '' : 'none'}">${e}<b>${m[i] ?? 0}</b></span>`).join('');
  const body = !s.games && !recs.length
    ? `<div class="huge">🏅</div><p class="home-sub">${L('Još nema medalja — odigraj žurku pa svrati! Ovde se skupljaju tvoje medalje i lični rekordi.', 'No medals yet — play a party and come back! Your medals and personal bests are collected here.')}</p>`
    : `
      <div class="stat-tiles">
        <div><b>${s.parties}</b><small>${L(srForm(s.parties, 'žurka', 'žurke', 'žurki'), s.parties === 1 ? 'party' : 'parties')}</small></div>
        <div><b>${s.wins}</b><small>${L(srForm(s.wins, 'pobeda', 'pobede', 'pobeda'), s.wins === 1 ? 'win' : 'wins')}</small></div>
        <div><b>${s.games}</b><small>${gamesWord(s.games)}</small></div>
      </div>
      <p class="medal-total">${medals(total)}</p>
      ${recs.length ? `<h2>${L('Lični rekordi', 'Personal bests')}</h2><ul class="stat-list">${recs.map(([key, def]) => `<li><span>${def.emoji} ${def.name()}</span><b>${def.show(s.records[key].v)}</b></li>`).join('')}</ul>` : ''}
      ${games.length ? `<h2>${L('Medalje po igrama', 'Medals by game')}</h2><ul class="stat-list">${games.map((gid) => { const m = metaOf(gid); return `<li><span>${m.emoji} ${esc(m.name)}</span><span class="medal-mini">${medals(s.medals[gid])}</span></li>`; }).join('')}</ul>` : ''}`;
  return `
      <div class="about medals-view">
        <p class="tagline">🏅 ${L('Moje medalje', 'My medals')}</p>
        ${body}
        <p class="muted small">${L('Čuva se samo na ovom telefonu.', 'Stored only on this phone.')}</p>
      </div>
      <button class="link back-btn" data-home="start">← ${L('Nazad', 'Back')}</button>`;
}

// Početna: dva velika dugmeta — „Nova igra“ i „Pridruži se“.
function renderHome(view = 'start', error = '') {
  document.body.className = 'home';
  const touch = matchMedia('(pointer: coarse)').matches;
  const flags = location.search.includes('emu') ? '&emu' : location.search.includes('local') ? '&local' : '';
  const views = {
    start: `
      <div class="home-hero" aria-hidden="true">
        <span class="hh hh-balloon">${balloonArt({ mood: '' })}</span>
        <span class="hh hh-bomb">${bombArt({ heat: 1 })}</span>
        <span class="hh hh-hand">${handArt('rock')}</span>
      </div>
      <p class="tagline">${L(`${GAME_ORDER.length} ludih igara za žurku`, `${GAME_ORDER.length} crazy party games`)}</p>
      <p class="home-sub">${L('Telefon je dugme, TV je tabla — ili svako sa svog telefona.', 'Your phone is the button, the TV is the board — or everyone on their own phone.')}</p>
      <div class="home-actions">
        <button class="btn primary big home-btn" data-home="new">🎉 ${L('Nova igra', 'New game')}</button>
        <button class="btn big home-btn" data-home="join">🚪 ${L('Pridruži se igri', 'Join a game')}</button>
        <a class="btn home-btn solo-btn" href="?online&local&solo&fresh&lang=${getLang()}">🤖 ${L('Probaj sam <small>protiv robota</small>', 'Try it solo <small>vs. robots</small>')}</a>
      </div>
      ${standalone() ? '' : `
        <button class="link install-btn" data-home-install ${installPrompt ? '' : 'hidden'}>📲 ${L('Instaliraj na telefon', 'Install on your phone')}</button>
        ${offerApp() ? `<a class="store-btn" href="${APP_STORE_URL}">${appleLogo} <span><small>${L('Preuzmi iz', 'Download on the')}</small>App Store</span></a>`
          : isIos ? `<p class="muted small install-ios">${L('📲 Da bude kao aplikacija: <b>Podeli</b> → <b>Dodaj na početni ekran</b>', '📲 To get it as an app: <b>Share</b> → <b>Add to Home Screen</b>')}</p>` : ''}`}
      <div class="home-links">
        <button class="chip-link" data-home="about">📖 ${L('Kako se igra', 'How to play')}</button>
        <button class="chip-link" data-home="medals">🏅 ${L('Moje medalje', 'My medals')}</button>
      </div>
      <footer class="home-foot"><a href="privacy.html">${L('Privatnost', 'Privacy')}</a> · <a href="mailto:ludnica.igra@gmail.com">${L('Kontakt', 'Contact')}</a>${isNative() ? '' : ' · © 2026 Ludnica!'}</footer>`,
    new: `
      <p class="tagline">${L('Gde će biti tabla sa igrom?', 'Where will the game board be?')}</p>
      <div class="mode-cards">
        <a class="mode-card ${touch ? '' : 'recommended'}" ${isNative() ? 'href="#" data-home="tv"' : `href="?host&fresh${flags}"`}>
          <span class="mode-emoji">📺</span>
          <b>${L('Na TV-u ili laptopu', 'On a TV or laptop')}</b>
          <span>${isNative() ? L('Svi ste zajedno. Tabla je na TV-u, a telefoni su kontroleri.', "You're all together. The board is on the TV, phones are the controllers.") : L('Svi ste zajedno. Ovaj ekran je tabla, a telefoni su kontroleri.', "You're all together. This screen is the board, phones are the controllers.")}</span>
          ${touch ? '' : `<span class="badge">${L('preporuka', 'recommended')}</span>`}
        </a>
        <a class="mode-card ${touch ? 'recommended' : ''}" href="?online&fresh${flags}">
          <span class="mode-emoji">📱</span>
          <b>${L('Samo telefoni', 'Phones only')}</b>
          <span>${L('Svako sa svog telefona — može i na daljinu, uz poziv.', 'Everyone on their own phone — even far apart, with voice chat.')}</span>
          ${touch ? `<span class="badge">${L('preporuka', 'recommended')}</span>` : ''}
        </a>
      </div>
      <button class="link back-btn" data-home="start">← ${L('Nazad', 'Back')}</button>`,
    // U aplikaciji: tabla ide na veliki ekran (sajt), a ovaj telefon je kontroler.
    tv: `
      <p class="tagline">${L('Tabla na TV-u', 'Board on the TV')}</p>
      <ol class="tv-steps">
        <li>${L('Na TV-u ili laptopu otvori <b>ludnica.app</b>', 'On the TV or laptop open <b>ludnica.app</b>')}</li>
        <li>${L('Klikni <b>Nova igra → Na TV-u ili laptopu</b>', 'Click <b>New game → On a TV or laptop</b>')}</li>
        <li>${L('Ovde klikni <b>Pridruži se</b> i upiši šifru sa TV-a', 'Here, tap <b>Join</b> and enter the code from the TV')}</li>
      </ol>
      <button class="btn primary big" data-home="join">🚪 ${L('Pridruži se', 'Join')}</button>
      <a class="chip-link" href="?host&fresh${flags}">${L('Ili neka ovaj telefon bude tabla', 'Or use this phone as the board')}</a>
      <button class="link back-btn" data-home="new">← ${L('Nazad', 'Back')}</button>`,
    about: `
      <div class="about">
        <h2>${L('Kako se igra', 'How to play')}</h2>
        <ol class="about-steps">
          <li>${L('<b>Nova igra</b> → izaberi gde je tabla: na <b>TV-u/laptopu</b> (svi ste zajedno) ili <b>samo telefoni</b> (i na daljinu).', '<b>New game</b> → choose where the board is: on a <b>TV/laptop</b> (you are all together) or <b>phones only</b> (even far apart).')}</li>
          <li>${L('Ostali uđu skeniranjem QR koda ili šifrom sobe od 4 slova — ništa se ne instalira.', 'Others join by scanning the QR code or with the 4-letter room code — nothing to install.')}</li>
          <li>${L('Prvi igrač bira igre (sve, nasumično 5 ili samo blic) i pokreće žurku. Igre idu jedna za drugom.', 'The first player picks the games (all, random 5 or quick only) and starts the party. Games follow one after another.')}</li>
          <li>${L('Pre svake igre pročitajte pravila i stisnite <b>Spreman</b>.', 'Before each game, read the rules and tap <b>Ready</b>.')}</li>
          <li>${L('Za žurku se broji mesto u svakoj igri: 1. mesto 10, 2. mesto 7, 3. mesto 5… Na kraju poslednji vrti 🎡 <b>Točak kazne</b>.', 'Party points go by place in each game: 1st 10, 2nd 7, 3rd 5… At the end, last place spins the 🎡 <b>Forfeit wheel</b>.')}</li>
          <li>${L('U online sobi uključite 🎙️ <b>Glas</b> da se čujete u sobi i između igara.', 'In an online room, turn on 🎙️ <b>Voice</b> to talk in the room and between games.')}</li>
        </ol>
        <h2>${L('Igre', 'Games')}</h2>
        <div class="about-games">
          ${GAME_ORDER.map((gid) => {
            const m = metaOf(gid);
            return `
              <details class="about-game">
                <summary><span class="about-emoji">${m.emoji}</span> <b>${m.name}</b>${m.blitz ? ` <span class="about-tag">⚡ ${L('blic', 'quick')}</span>` : ''}${m.min ? ` <span class="about-tag">${m.min}+ ${L('igrača', 'players')}</span>` : ''}</summary>
                <p>${m.rules}</p>
              </details>`;
          }).join('')}
        </div>
      </div>
      <button class="link back-btn" data-home="start">← ${L('Nazad', 'Back')}</button>`,
    medals: medalsView(),
    join: `
      <p class="tagline">${L('Upiši šifru sobe', 'Enter the room code')}</p>
      <p class="home-sub">${L('4 slova — sa table ili iz poruke', '4 letters — from the board or the message')}</p>
      <form class="join-code" id="join-form" autocomplete="off">
        <label for="code" class="sr-only">${L('Šifra sobe', 'Room code')}</label>
        <input id="code" name="code" maxlength="4" placeholder="ABCD" autocapitalize="characters" spellcheck="false" inputmode="text" enterkeyhint="go" autofocus>
        <button class="btn primary big" type="submit">${L('Uđi', 'Join')} 🚪</button>
        ${error ? `<p class="error">${esc(error)}</p>` : ''}
      </form>
      <button class="link back-btn" data-home="start">← ${L('Nazad', 'Back')}</button>`,
  };
  app.innerHTML = `
    <div class="lang-pick top" role="group" aria-label="${L('Jezik', 'Language')}">${Object.entries(LANGS).map(([code, l]) => `<button class="lang-btn ${code === getLang() ? 'on' : ''}" data-lang="${code}" aria-label="${l.name}">${l.flag} ${code.toUpperCase()}</button>`).join('')}</div>
    <section class="home-card view-${view} ${homeShown ? '' : 'first'}">
      <h1 class="logo">Ludnica<span>!</span></h1>
      ${views[view]}
    </section>`;
  homeShown = true;

  app.querySelectorAll('[data-home]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); renderHome(el.dataset.home); }));
  app.querySelectorAll('[data-lang]').forEach((el) => el.addEventListener('click', () => { setLang(el.dataset.lang); renderHome(view); }));
  app.querySelector('[data-home-install]')?.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    renderHome(view);
  });
  const form = document.getElementById('join-form');
  if (form) {
    const input = document.getElementById('code');
    const go = () => {
      const code = input.value.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) return renderHome('join', L('Šifra ima 4 slova.', 'The code has 4 letters.'));
      location.search = `?room=${code}${flags}`;
      return undefined;
    };
    input.addEventListener('input', () => {
      input.value = input.value.toUpperCase().replace(/[^A-ZČĆŠŽĐ]/g, '');
      if (input.value.length === 4) go();
    });
    form.addEventListener('submit', (event) => { event.preventDefault(); go(); });
    input.focus();
  }
}
