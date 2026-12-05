// Telefon igrača. Prikazuje ono što mu glavni ekran pošalje i šalje nazad dodire.
import { NET_MODE, PROTO, connect, netFlags } from './net.js';
import { gamesWord, getLang, L, ordinal, setLang } from './i18n.js';
import { AVATARS, PID_RE, confetti, esc, joinUrl, morph, qrSvg, store, uid } from './ui.js';
import { askReview, isNative } from './native.js';
import { APP_STORE_URL, appLive, offerApp } from './store.js';
import { musicMuted, musicVolume, needsTap, onSoundState, play, setMusicDucked, setMusicMuted, startMusic, stopMusic, unlock as unlockSound, wake as wakeSound } from './sound.js';
import { GAMES, GAME_ORDER, estMinutes, metaOf } from './games/index.js';
import { burstOf, count321 } from './games/common.js';
import { renderWheelPlayer } from './wheel.js';
import { listenMotion, motion } from './games/motion.js';
import { prepareCard, shareCard } from './share.js';
import { createVoice } from './voice.js';
import { RECORDS, recordBest, recordGame, recordParty, tonightMedals } from './stats.js';

// creator = ovaj telefon je napravio online sobu (i vodi igru u pozadini).
// solo = „Probaj sam“: igrač protiv robota — bez upisa imena, sobe i glasa.
export function startPlayer(app, code, { creator = false, solo = false } = {}) {
  // Id po kartici (sessionStorage), da više kartica = više igrača.
  // Ako je kartica zatvorena pa link ponovo otvoren, vrati se pod istim imenom u istu sobu
  // (id za tu sobu je zapamćen, a nijedna druga otvorena kartica ga trenutno ne koristi).
  // Uz id ide i tajni ključ (tok): samo sa njim nova kartica sme da preuzme igrača koji je ostao bez veze.
  let id = store.get('ludnica:id', 'session');
  let tok = store.get('ludnica:tok', 'session');
  let reclaimed = false;
  if (!id || !PID_RE.test(id) || !tok) {
    const [prev, prevTok] = (store.get(`ludnica:pid:${code}`) ?? '').split(' ');
    const alive = Number(store.get(`ludnica:alive:${prev}`) ?? 0);
    if (prev && PID_RE.test(prev) && prevTok && Date.now() - alive > 6000) { id = prev; tok = prevTok; reclaimed = true; }
    else { id = uid(); tok = uid(16); }
    store.set('ludnica:id', id, 'session');
    store.set('ludnica:tok', tok, 'session');
  }
  listenMotion(); // da glavni ekran zna ko ima senzor pokreta (Android odmah; iPhone posle dozvole)
  const heartbeat = () => store.set(`ludnica:alive:${id}`, String(Date.now()));
  heartbeat();
  setInterval(heartbeat, 2000);

  const net = connect(code, id);
  const profile = {
    name: store.get('ludnica:name') ?? '',
    avatar: store.get('ludnica:avatar') ?? AVATARS[Math.floor(Math.random() * AVATARS.length)],
  };
  let state = null;
  let joined = false;
  let joining = false;
  let error = '';
  let hostGone = false;
  let newRecord = null; // 🏅 upravo oboren lični rekord (traka na telefonu)
  let recordTimer = null;
  let reviewTimer = null; // ⭐ pitanje za ocenu u App Store-u (vidi maybeReview)
  let reviewParty = null;
  let soloName = false; // „Probaj sam“ bez sačuvanog imena: igrač se zove „Ti“ (i to se ne pamti)
  let hostAway = false; // domaćin je trenutno bez veze — čekamo da se vrati
  let netFail = false; // nema veze sa serverom igre
  let outdated = 0; // ≠ 0: ovaj telefon i soba imaju različite verzije igre (1 = telefon je stariji, -1 = soba)
  let kicked = false; // izbačen/a iz sobe — ne vraćaj se sam/a
  let retry = null;
  const local = {}; // stanje koje živi samo na telefonu (npr. trenutak signala)
  const KEEP_LOCAL = ['gamesOpen', 'penaltiesOpen', 'readyKey', 'readyAt'];
  let penaltyDraft = '';
  let penaltiesAdded = 0;
  let toast = '';
  let voice = null; // 🎙️ glas (samo u online sobi)
  const link = joinUrl(code, netFlags());
  // Soba koju vodi starija verzija (npr. aplikacija koja još nije ažurirana) ne zna za „Završi žurku“,
  // „Još jednu rundu“ i žurke od 10/40 min — tada se ta dugmad ne prikazuju.
  const hostNew = () => (state?.rev ?? 1) >= 2;

  const pc = {
    id,
    local,
    get state() { return state; },
    send: (type, payload) => net.send(type, payload),
    render,
  };

  let board = null; // poslednja tabla (stiže posebno, samo kad se promeni)
  let lastSfx = null;
  net.on(({ type, payload, from, uid: sender }) => {
    if (type === 'netfail') { netFail = true; render(); return; }
    if (type === 'aud') {
      // Glas preko servera: pošiljalac mora da bude baš taj igrač (njegov nalog = `ru` iz stanja sobe).
      if (!from || from === 'host') return;
      if (net.kind === 'firebase' && state?.players?.find((p) => p.id === from)?.ru !== sender) return;
      voice?.onRelay(from, payload);
      return;
    }
    if (from !== 'host') return;
    if (type === 'board') {
      board = String(payload?.html ?? '');
      if (state?.online && joined) updateBoard(board);
      return;
    }
    if (type === 'sfx') {
      const list = Array.isArray(payload?.list) ? payload.list : [];
      const newest = list.length ? list[list.length - 1].seq : 0;
      // Stari zvuci od pre ulaska (ili pre osvežavanja) se preskaču.
      if (lastSfx != null && joined && state?.online) for (const x of list) if (x.seq > lastSfx) play(x.kind, x.opts);
      lastSfx = lastSfx == null ? newest : Math.max(lastSfx, newest);
      return;
    }
    if (type === 'kicked') {
      kicked = true; joined = false; joining = false; clearInterval(retry);
      voice?.disable();
      error = L('Izbačen/a si iz ove sobe.', 'You were removed from this room.');
      render();
      return;
    }
    if (type === 'version') { outdated = (payload?.v ?? 0) > PROTO ? 1 : -1; joining = false; clearInterval(retry); render(); return; }
    if (type === 'state') {
      if ((payload?.v ?? 1) !== PROTO) { outdated = (payload?.v ?? 1) > PROTO ? 1 : -1; render(); return; }
      outdated = 0;
      state = payload;
      // Telefon priča jezikom sobe (pitanja, pravila i tabla su na tom jeziku).
      if (state.lang) setLang(state.lang, false);
      hostGone = false;
      // Preko Firebase-a „odsutan/vratio se“ javlja baza (closed); stanje koje zakasni posle odlaska domaćina
      // ne sme da sakrije „Čekamo domaćina…“. Lokalno (probe) toga nema, pa stanje znači da je domaćin tu.
      if (net.kind !== 'firebase') hostAway = false;
      const me = state.players.find((p) => p.id === id);
      if (me && !joined && !kicked) {
        joined = true;
        joining = false;
        error = '';
        clearInterval(retry);
        store.set(`ludnica:joined:${code}`, '1', 'session');
        store.set(`ludnica:pid:${code}`, `${id} ${tok} ${Date.now()}`);
      }
      // Bili smo u sobi, a više nismo na spisku (npr. zaključan telefon pa „Nova žurka“ izbaci one bez veze):
      // vrati se sam/a pod istim imenom.
      if (joined && !me) {
        joined = false;
        if (profile.name && !joining) { join(); return; }
      }
      // Glavni ekran je mogao da promeni lika (isti lik ne sme dvaput u sobi).
      if (me && me.avatar !== profile.avatar) { profile.avatar = me.avatar; store.set('ludnica:avatar', me.avatar); }
      // Nova igra = čist „lokalni“ prostor (da nešto iz prošle igre ne pređe u sledeću).
      const nonce = state.phase === 'game' ? state.game?.nonce : null;
      if (nonce && local.__nonce !== nonce) {
        for (const k of Object.keys(local)) if (!KEEP_LOCAL.includes(k)) delete local[k];
        local.__nonce = nonce;
      }
      // Tabla tek kad si u sobi — inače bi prekrila polje za ime (Firebase odmah šalje
      // trenutno stanje sobe i onome ko tek otvara link).
      if (joined && me) { trackStats(me); maybeReview(me); }
      if (state.online && joined) {
        if (!state.solo) {
          voice ??= createVoice({
            myId: id,
            send: (msg) => net.send('rtc', msg),
            sendPeer: (to, data) => net.sendPeer?.(to, 'aud', data, state?.players?.find((p) => p.id === to)?.ru),
            onChange: () => { if (talkTime()) render(); },
          });
          voice.sync(state.voice, talkTime());
        }
        if (board != null) updateBoard(board);
        else ensureBoard();
        if (state.phase === 'lobby') startMusic();
        else stopMusic();
      }
      if (joined) render();
    }
    if (type === 'started') { error = L('Žurka je već krenula 🎉 Uđi kad počne nova — pitaj društvo da te sačeka u sobi.', 'The party has already started 🎉 Join when a new one begins — ask your friends to wait for you in the room.'); joining = false; clearInterval(retry); render(); }
    if (type === 'full') { error = L('Soba je puna (max 10 igrača).', 'The room is full (max 10 players).'); joining = false; clearInterval(retry); render(); }
    if (type === 'closed') { hostGone = true; render(); }
    if (type === 'away') { hostAway = true; render(); return; }
    if (type === 'back') { hostAway = false; render(); return; }
    if (type === 'rtc') { voice?.onSignal(payload); return; }
    // Privatne poruke samo za ovaj telefon (npr. tajna uloga u Saboteru).
    if (!['state', 'full', 'closed', 'started', 'away', 'back'].includes(type) && joined && state?.gameId) GAMES[state.gameId]?.onPrivate?.(pc, type, payload);
  });

  function join() {
    profile.name = profile.name.trim().slice(0, 14);
    if (!profile.name) { error = L('Upiši ime 🙂', 'Enter your name 🙂'); return render(); }
    if (!soloName) store.set('ludnica:name', profile.name);
    store.set('ludnica:avatar', profile.avatar);
    joining = true;
    kicked = false;
    error = '';
    render();
    const startedAt = Date.now();
    const notFound = () => L(`Soba ${code} nije pronađena. Da li je soba još otvorena?`, `Room ${code} not found. Is the room still open?`);
    const attempt = () => {
      if (joined) return clearInterval(retry);
      // Posle 30 s odustajemo (soba ne postoji ili nema veze) — dugme „Uđi u igru“ pokušava ponovo.
      if (Date.now() - startedAt > 30000) {
        clearInterval(retry);
        joining = false;
        error ||= notFound();
        render();
        return;
      }
      net.send('join', { ...profile, v: PROTO, tok });
      if (Date.now() - startedAt > 3000 && !error) {
        error = notFound();
        render();
      }
    };
    clearInterval(retry);
    retry = setInterval(attempt, 1500);
    attempt();
  }

  // Javljamo se glavnom ekranu da smo još tu (i da li telefon ima senzor pokreta).
  let sensorSent = null;
  setInterval(() => {
    if (!joined) return;
    net.send('ping');
    if (motion.ok !== sensorSent) { sensorSent = motion.ok; net.send('sensor', { ok: motion.ok }); }
  }, 2000);
  window.addEventListener('pagehide', () => { if (joined) net.send('leave'); });

  // --- ulaz -----------------------------------------------------------------
  app.addEventListener('input', (event) => {
    if (event.target.name === 'name') profile.name = event.target.value;
    if (event.target.name === 'penalty') penaltyDraft = event.target.value;
    // Polja u igrama (ime počinje sa „g-“) pamte šta je otkucano, da osvežavanje ekrana ne obriše tekst.
    if (event.target.name?.startsWith('g-')) {
      local.draft ??= {};
      local.draft[event.target.name] = event.target.value;
    }
  });

  app.addEventListener('submit', (event) => {
    event.preventDefault();
    if (joined && state?.phase === 'game') {
      GAMES[state.gameId].playerSubmit?.(pc, event.target);
      return;
    }
    if (event.target.id === 'penalty-form') {
      const text = penaltyDraft.trim();
      if (text.length < 3) return;
      net.send('penalty', { text });
      penaltyDraft = '';
      penaltiesAdded += 1;
      render();
      return;
    }
    join();
  });

  app.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    play('tap');
    if (action === 'avatar') {
      profile.avatar = target.dataset.value;
      app.querySelectorAll('.avatar-pick').forEach((el) => el.classList.toggle('selected', el === target));
    }
    if (action === 'start') net.send('start');
    if (action === 'lobby') net.send('lobby');
    if (action === 'pick') net.send('pick', { game: target.dataset.game });
    if (action === 'spin') net.send('spin');
    if (action === 'next') net.send('next');
    if (action === 'ready') { local.readyKey = gateKey(); local.readyAt = performance.now(); net.send('ready'); render(); }
    if (action === 'go') net.send('go');
    if (action === 'voice') {
      if (!voice?.enabled) voice?.enable().then((ok) => { if (ok) { setMusicDucked(true); net.send('voice', { on: true }); voice.sync(state.voice, talkTime()); } });
      else { voice.disable(); setMusicDucked(false); net.send('voice', { on: false }); }
    }
    if (action === 'skip-ask') { local.skipAsk = state.game?.nonce; render(); }
    if (action === 'skip-no') { local.skipAsk = null; render(); }
    if (action === 'skip') { local.skipAsk = null; net.send('skip'); }
    if (action === 'end-ask') { local.endAsk = true; render(); }
    if (action === 'end-no') { local.endAsk = false; render(); }
    if (action === 'end') { local.endAsk = false; local.skipAsk = null; net.send('end'); }
    if (action === 'more') net.send('more');
    if (action === 'music') { setMusicMuted(!musicMuted()); render(); }
    if (action === 'games') { local.gamesOpen = !local.gamesOpen; render(); }
    if (action === 'penalties') { local.penaltiesOpen = !local.penaltiesOpen; render(); }
    if (action === 'share') share();
    if (action === 'copy') copyLink();
    if (action === 'qr') { local.qrBig = !local.qrBig; render(); }
    if (action === 'resume') net.send('resume');
    if (action === 'board') { boardOpenFor = boardAlways() ? null : (state?.game?.nonce ?? state?.gameId ?? null); render(); }
    if (action === 'share-card') shareCard(state, id).catch(() => {});
    if (action === 'kick-ask') { local.kickAsk = target.dataset.id; render(); }
    if (action === 'kick-no') { local.kickAsk = null; render(); }
    if (action === 'kick') { net.send('kick', { id: local.kickAsk }); local.kickAsk = null; }
    if (action === 'retry') location.reload();
    if (action === 'react') { net.send('react', { e: target.dataset.e }); target.classList.remove('sent'); void target.offsetWidth; target.classList.add('sent'); }
  });

  // Svaki dodir „otključava“ zvuk na telefonu (browser ga inače ne pušta).
  document.addEventListener('pointerdown', () => { unlockSound(); voice?.resume(); }, { capture: true });
  // iPhone priznaje „dodir“ za zvuk tek kad se prst podigne (touchend/click), ne na pointerdown.
  for (const ev of ['touchend', 'click']) document.addEventListener(ev, () => { unlockSound(); voice?.resume(); }, { capture: true, passive: true });

  // Dodir u igri: pointerdown je brži od click-a (bitno za refleks).
  app.addEventListener('pointerdown', (event) => {
    if (!joined || state?.phase !== 'game') return;
    // Polja za kucanje moraju normalno da dobiju fokus (tastatura na telefonu).
    if (!event.target.closest('input, textarea, select, label')) event.preventDefault();
    if (event.target.closest('[data-action]')) return; // dugmad za žurku (npr. ⏭) nisu potez u igri
    GAMES[state.gameId].playerTap?.(pc, event);
  });
  // Pušten prst — neke igre (Dvoboj) reaguju na to, a iOS samo tad daje dozvolu za senzore.
  const release = (event) => {
    if (!joined || state?.phase !== 'game') return;
    GAMES[state.gameId].playerRelease?.(pc, event);
  };
  app.addEventListener('pointerup', release);
  app.addEventListener('pointermove', (event) => {
    if (!joined || state?.phase !== 'game') return;
    GAMES[state.gameId].playerMove?.(pc, event);
  });
  app.addEventListener('pointercancel', release);
  app.addEventListener('contextmenu', (event) => { if (state?.phase === 'game') event.preventDefault(); });

  // --- prikaz ---------------------------------------------------------------
  function render() {
    document.body.className = 'player';
    if (outdated) {
      const app = isNative();
      return show(`
      <section class="center-card">
        <div class="huge">🆕</div>
        <h2>${L('Nova verzija igre', 'New version of the game')}</h2>
        <p>${outdated > 0
          ? (app ? L('Ažuriraj aplikaciju (App Store), pa uđi ponovo.', 'Update the app (App Store), then join again.') : L('Osveži stranicu da dobiješ najnoviju verziju.', 'Refresh the page to get the latest version.'))
          : L('Onaj ko vodi igru ima stariju verziju — neka osveži svoju stranicu, pa uđi ponovo.', 'Whoever runs the game has an older version — ask them to refresh their page, then join again.')}</p>
        ${outdated > 0 && app ? '' : `<button class="btn primary big" data-action="retry">${L('Osveži', 'Refresh')} 🔄</button>`}
      </section>`);
    }
    if (netFail) return show(`
      <section class="center-card">
        <div class="huge">📡</div>
        <h2>${L('Nema veze', 'No connection')}</h2>
        <p>${L('Ne možemo da dođemo do servera igre. Proveri internet pa pokušaj ponovo.', "We can't reach the game server. Check your internet and try again.")}</p>
        <button class="btn primary big" data-action="retry">${L('Pokušaj ponovo', 'Try again')}</button>
      </section>`);
    if (hostGone) return show(`
      <section class="center-card">
        <div class="huge">📺💤</div>
        <h2>${L('Soba je zatvorena', 'The room was closed')}</h2>
        <p>${L('Onaj ko vodi igru je izašao. Napravite novu sobu.', 'Whoever was running the game has left. Start a new room.')}</p>
        <a class="btn" href="./">${L('Početna', 'Home')}</a>
      </section>`);
    if (hostAway && joined) {
      local.awaySince ??= Date.now();
      const long = Date.now() - local.awaySince > 25000;
      if (!long) setTimeout(() => { if (hostAway) render(); }, 26000 - (Date.now() - local.awaySince));
      return show(`
      <section class="center-card host-away">
        <div class="huge">⏳</div>
        <h2>${L('Čekamo domaćina…', 'Waiting for the host…')}</h2>
        <p>${L('Ekran koji vodi igru je trenutno bez veze (osvežavanje, poziv, zaključan ekran…). Igra se nastavlja čim se vrati — ne izlazi iz sobe.', 'The screen running the game is offline right now (reload, a call, locked screen…). The game continues as soon as it is back — stay in the room.')}</p>
        ${long ? `<p class="muted">${L('Predugo traje? Možda je domaćin zatvorio igru.', 'Taking too long? The host may have closed the game.')}</p><a class="btn" href="./">${L('Izađi na početnu', 'Back to home')}</a>` : ''}
      </section>`);
    }
    local.awaySince = null;
    if (!joined) return show(renderJoin());

    const me = state.players.find((p) => p.id === id);
    if (!me) return show(renderJoin()); // nismo (više) na spisku — upravo se vraćamo
    if (state.phase === 'lobby') return show(renderLobby(me));
    if (state.phase === 'resume') return show(renderResume());
    // Boja „eksplozije“ iza ikonice igre — samo dok se čitaju pravila.
    if (state.phase === 'game' && state.game?.step === 'intro') document.body.style.setProperty('--burst', burstOf(state.gameId));
    else document.body.style.removeProperty('--burst');
    if (state.phase === 'game') {
      local.endAsk = false;
      const html = GAMES[state.gameId].renderPlayer(pc);
      if (html === null) { // igra traži da ekran ostane kakav jeste (npr. dok se crta)
        document.body.className = `player in-game ${state.online ? 'online' : ''} ${boardHidden() ? 'board-hidden' : ''} ${hasBar() ? 'has-bar' : ''}`;
        boardShown(!!state.online && !boardHidden());
        return undefined;
      }
      // Igre koje se igraju pričanjem (Uljez): u online sobi dugmad za glas ostaju i tokom igre.
      const talk = state.online && GAMES[state.gameId]?.meta?.voice && !(state.gate && !state.gate.open) ? `<div class="game-voice">${voiceBar(true)}</div>` : '';
      return show(html + partyPos() + recordToast() + readyBar() + phoneCount() + talk + roundTable() + skipButton() + boardToggle(), 'in-game');
    }
    return show(renderFinal(me));
  }

  // Animacije na telefonu: ekran se pri svakom stanju crta ispočetka (innerHTML), pa bi svaka
  // animacija stalno kretala iz početka. Zato CSS dobija dva „sata“:
  //   --t  = pre koliko je ms počeo ovaj ekran/korak igre (negativno, kao animation-delay),
  //   --ft = pre koliko se promenilo stanje unutar koraka (npr. „ispao“, „rešeno“).
  // Nov element nastavlja animaciju tamo gde je stari stao; kad istekne — miruje.
  const fx = { key: null, at: 0, sub: null, subAt: 0 };
  function screenKey() {
    if (outdated) return 'outdated';
    if (netFail) return 'netfail';
    if (hostGone) return 'gone';
    if (hostAway) return 'away';
    if (!joined) return 'join';
    if (state.phase === 'lobby') return 'lobby';
    if (state.phase === 'game') return `g:${state.gameId}:${state.game?.nonce ?? ''}:${state.game?.step ?? ''}`;
    const w = state.wheel;
    return `f:${state.party?.index ?? 0}:${state.party?.done ? 'end' : 'next'}:${w ? `w${w.seq}${w.done ? 'd' : ''}` : ''}`;
  }
  function stampFx(html) {
    const now = performance.now();
    const key = screenKey();
    if (key !== fx.key) { fx.key = key; fx.at = now; }
    // Stanje unutar koraka: klasa glavnog elementa (bez „heat-N“, koja se menja usput) + sve data-fx oznake.
    const root = (html.match(/class="([^"]*)"/)?.[1] ?? '').replace(/\bheat-\d\b/, '');
    const sub = `${key}|${root}|${(html.match(/data-fx="[^"]*"/g) ?? []).join()}`;
    if (sub !== fx.sub) { fx.sub = sub; fx.subAt = now; }
    app.style.setProperty('--t', `${Math.round(fx.at - now)}ms`);
    app.style.setProperty('--ft', `${Math.round(fx.subAt - now)}ms`);
  }

  // Osvežavanje ekrana ne sme da „pojede“ polje u koje neko upravo kuca.
  // Tabla se ne prikazuje u sobi, ni dok se čitaju pravila (tada su pravila jednom, preko celog telefona).
  // U igri se tabla gore prikazuje samo kad je stvarno potrebna (otkrivanje rezultata, simboli u Memoriji,
  // zadaci u Saboteru, dvoboj za one koji gledaju) — sve ostalo je već na telefonu. Dugme 📺 je otvara za tekuću igru.
  const BOARD_STEPS = /^(reveal|result|pop|boom|splash|winner|show|tasks|standoff|pair|teams|wait-board)$/;
  const RESULT_STEPS = /^(reveal|result|pop|boom|splash|winner)$/; // objava rezultata runde
  // Dugme 📺 otvara tablu samo za igru koja traje — sledeća igra opet kreće bez table
  // (ranije se izbor pamtio zauvek, pa je tabla posle jednog dodira ostajala stalno otvorena).
  const boardForce = new URLSearchParams(location.search).get('board') === 'open'; // za probe
  let boardOpenFor = null;
  const boardAlways = () => boardForce || (boardOpenFor != null && boardOpenFor === (state?.game?.nonce ?? state?.gameId));
  const boardHidden = () => {
    if (state?.phase === 'lobby') return true;
    if (state?.phase !== 'game') return false;
    if (state.game?.step === 'intro') return true;
    if (!state.online || boardAlways()) return false;
    // Igra može sama da kaže kad joj treba tabla (boardSteps) — npr. kad telefon već pokazuje ceo rezultat.
    const steps = GAMES[state.gameId]?.boardSteps ?? BOARD_STEPS;
    return !steps.test(String(state.game?.step ?? ''));
  };
  // Rezultat runde na telefonu kad je tabla sakrivena: svi igrači, koliko su dobili ove runde i ukupno u igri.
  // Pojavljuje se u trenutku kad bi se inače otvorila tabla (otkrivanje rezultata).
  function roundTable() {
    if (!state.online || state.phase !== 'game' || !boardHidden() || GAMES[state.gameId]?.ownTable) return '';
    const step = String(state.game?.step ?? '');
    const nonce = state.game?.nonce ?? state.gameId;
    const scores = Object.fromEntries(state.players.map((p) => [p.id, p.score ?? 0]));
    if (!RESULT_STEPS.test(step)) { local.scoreBase = { nonce, scores }; return ''; }
    const base = local.scoreBase?.nonce === nonce ? local.scoreBase.scores : {};
    const rows = state.players.filter((p) => p.connected || p.score).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    if (rows.length < 2) return '';
    return `
      <style>body.player.online.in-game #app .tap-zone { padding-bottom: ${Math.min(rows.length * 30 + 60, 330)}px; }</style>
      <div class="round-table" role="status">
        <p class="rt-title">📊 ${L('Posle ove runde', 'After this round')}</p>
        <ol>${rows.map((p, i) => {
          const d = (p.score ?? 0) - (base[p.id] ?? p.score ?? 0);
          return `<li class="${p.id === id ? 'me' : ''} ${d > 0 ? 'up' : ''}"><span class="rt-place">${i + 1}.</span><span class="avatar">${p.avatar}</span><span class="name">${esc(p.name)}</span>${d ? `<b class="rt-delta ${d > 0 ? 'plus' : 'minus'}">${d > 0 ? '+' : ''}${d}</b>` : ''}<b class="rt-score">${p.score ?? 0}</b></li>`;
        }).join('')}</ol>
      </div>`;
  }

  // Dugme za tablu (samo online, u igri, kad nije uvodni ekran).
  const hasBar = () => !!state?.online && state.phase === 'game' && state.game?.step !== 'intro';
  const boardToggle = () => (hasBar()
    ? `<button class="board-toggle ${boardAlways() ? 'on' : ''}" data-action="board" aria-pressed="${boardAlways()}">📺 ${boardAlways() ? L('Sakrij tablu', 'Hide board') : L('Tabla', 'Board')}</button>` : '');

  function show(html, mode = '') {
    // has-bar: traka za dugmad 📺 i ⏭ — sadržaj igre počinje ispod nje, da dugmad ne stoje preko teksta.
    document.body.className = `player ${mode} ${state?.online && joined ? 'online' : ''} ${boardHidden() ? 'board-hidden' : ''} ${joined && mode === 'in-game' && hasBar() ? 'has-bar' : ''}`;
    boardShown(!!state?.online && joined && !boardHidden());
    const focused = document.activeElement?.name;
    stampFx(html);
    app.innerHTML = html;
    if (focused) {
      const el = app.querySelector(`[name="${focused}"]`);
      if (el) {
        el.focus();
        el.setSelectionRange?.(el.value.length, el.value.length);
      }
    }
  }

  function renderJoin() {
    // Likovi koje su drugi u sobi već uzeli (soba šalje stanje i pre ulaska).
    const taken = new Set((state?.players ?? []).filter((p) => p.id !== id).map((p) => p.avatar));
    if (taken.has(profile.avatar)) profile.avatar = AVATARS.find((a) => !taken.has(a)) ?? profile.avatar;
    return `
      <form class="join" autocomplete="off">
        ${creator
          ? `<h2 class="online-title">🌍 ${L('Online soba', 'Online room')}</h2><p class="muted">${L('Bez TV-a: svako igra sa svog telefona, gde god da je. Prvo — ko si ti?', 'No TV needed: everyone plays on their own phone, wherever they are. First — who are you?')}</p>`
          : `<p class="room-label">${L('Soba', 'Room')} <b>${esc(code)}</b></p>`}
        <label for="name">${L('Kako se zoveš?', "What's your name?")}</label>
        <input id="name" name="name" maxlength="14" value="${esc(profile.name)}" placeholder="${L('Ime', 'Name')}" ${joining ? 'disabled' : ''}>
        <p class="label">${L('Izaberi lika', 'Pick a character')}</p>
        <div class="avatar-grid">
          ${AVATARS.map((a) => { const busy = taken.has(a); return `<button type="button" class="avatar-pick ${a === profile.avatar ? 'selected' : ''} ${busy ? 'taken' : ''}" data-action="avatar" data-value="${a}" ${busy ? `disabled aria-label="${L('zauzet', 'taken')}"` : ''}>${a}</button>`; }).join('')}
        </div>
        ${error ? `<p class="error">${esc(error)}</p>` : ''}
        <button class="btn primary big" type="submit" ${joining ? 'disabled' : ''}>${joining ? L('Ulazim…', 'Joining…') : L('Uđi u igru', 'Join the game')}</button>
      </form>`;
  }

  // Kad je ko prvi put viđen u sobi — novi igrač „iskoči“ (a ne svi pri svakom osvežavanju).
  const seenAt = new Map();
  function sinceSeen(pid) {
    const now = performance.now();
    if (!seenAt.has(pid)) seenAt.set(pid, now);
    return Math.round(seenAt.get(pid) - now);
  }

  function renderLobby(me) {
    // 🤖 „Probaj sam“ nema sobu — žurka kreće sama; ovo se vidi samo na tren (ili posle prekinute igre).
    if (state.solo) {
      return `
        <section class="center-card solo-lobby">
          <div class="huge">🤖</div>
          <h2>${L('Ti protiv robota', 'You vs. the robots')}</h2>
          <p>${L('Par brzih igara da vidiš kako Ludnica izgleda. Prava žurka je sa društvom!', 'A few quick games to see what Ludnica is like. The real party is with friends!')}</p>
          <button class="btn primary big" data-action="start">${L('Kreni', 'Start')} ▶</button>
          <a class="link" href="./">← ${L('Početna', 'Home')}</a>
        </section>`;
    }
    const isVip = state.vip === id;
    const inRoom = state.players.filter((p) => p.connected);
    const vip = state.players.find((p) => p.id === state.vip);
    const selected = state.selected ?? [];
    const total = GAME_ORDER.length;

    const start = isVip
      ? (inRoom.length >= 2 && selected.length
        ? `<button class="btn primary big" data-action="start">${L(`Kreni žurku ▶ <small>(${selected.length} ${gamesWord(selected.length)} · ~${estMinutes(selected)} min)</small>`, `Start the party ▶ <small>(${selected.length} ${gamesWord(selected.length)} · ~${estMinutes(selected)} min)</small>`)}</button>`
        : `<p class="lobby-wait">${selected.length ? L(`Čekamo još bar jednog igrača${state.online ? ' — pozovi društvo ☝️' : ''}`, `Waiting for at least one more player${state.online ? ' — invite your friends ☝️' : ''}`) : L('Štikliraj bar jednu igru 👇', 'Tick at least one game 👇')}</p>`)
      : `<p class="lobby-wait">${L(`👑 ${esc(vip?.name ?? 'Prvi igrač')} bira igre i pokreće žurku`, `👑 ${esc(vip?.name ?? 'The first player')} picks the games and starts the party`)}</p>`;

    const kickName = state.players.find((p) => p.id === local.kickAsk)?.name ?? '';
    const gamesOpen = isVip && local.gamesOpen;
    const games = `
      <div class="lobby-box">
        <button class="box-head" data-action="${isVip ? 'games' : ''}" ${isVip ? '' : 'disabled'}>
          <span>${L(`🎮 Igre: <b>${selected.length}/${total}</b> · oko ${estMinutes(selected)} min`, `🎮 Games: <b>${selected.length}/${total}</b> · about ${estMinutes(selected)} min`)}</span>
          ${isVip ? `<span class="box-toggle">${gamesOpen ? L('Zatvori ▴', 'Close ▴') : L('Izmeni ▾', 'Edit ▾')}</span>` : ''}
        </button>
        ${gamesOpen ? `
          <div class="quick-picks small-picks">
            ${hostNew() ? '<button class="chip-btn" data-action="pick" data-game="min10">⏱️ 10 min</button>' : ''}
            <button class="chip-btn" data-action="pick" data-game="min20">⏱️ 20 min</button>
            ${hostNew() ? '<button class="chip-btn" data-action="pick" data-game="min40">⏱️ 40 min</button>' : ''}
            <button class="chip-btn" data-action="pick" data-game="all">✅ ${L('Sve', 'All')}</button>
            <button class="chip-btn" data-action="pick" data-game="blitz">⚡ ${L('Blic', 'Quick')}</button>
            <button class="chip-btn" data-action="pick" data-game="none">${L('Ništa', 'None')}</button>
          </div>
          <div class="games-grid">
            ${GAME_ORDER.map((gid) => {
              const m = metaOf(gid);
              const on = selected.includes(gid);
              return `<button class="game-chip ${on ? 'on' : ''}" data-action="pick" data-game="${gid}"><span class="tick">${on ? '✓' : ''}</span>${m.emoji} ${m.name}${m.min ? ` <small>${m.min}+</small>` : ''}</button>`;
            }).join('')}
          </div>` : ''}
      </div>`;

    const penalties = `
      <div class="lobby-box">
        <button class="box-head" data-action="penalties">
          <span>${L(`🎡 Kazne za točak: <b>${state.penaltyCount ?? 0}</b> od društva`, `🎡 Wheel forfeits: <b>${state.penaltyCount ?? 0}</b> from the group`)}</span>
          <span class="box-toggle">${local.penaltiesOpen ? L('Zatvori ▴', 'Close ▴') : L('Dodaj ▾', 'Add ▾')}</span>
        </button>
        ${local.penaltiesOpen ? `
          <form id="penalty-form" class="penalty-form" autocomplete="off">
            <div class="row">
              <label for="penalty" class="sr-only">${L('Nova kazna za točak', 'New forfeit for the wheel')}</label>
              <input id="penalty" name="penalty" maxlength="80" placeholder="${L('npr. Otpevaj himnu 🎤', 'e.g. Sing the national anthem 🎤')}" value="${esc(penaltyDraft)}">
              <button class="btn" type="submit">➕</button>
            </div>
            ${penaltiesAdded ? `<p class="muted small">${L(`Dodao/la si ${penaltiesAdded} ✅`, `You added ${penaltiesAdded} ✅`)}</p>` : ''}
          </form>` : ''}
      </div>`;

    return `
      <section class="lobby-phone center-card">
        <header class="me-row">
          <span class="me-avatar">${me.avatar}</span>
          <div class="me-text"><b>${esc(me.name)}</b><small>${isVip ? L('👑 ti vodiš sobu', "👑 you're the host") : L('unutra si! 🎉', "you're in! 🎉")}</small></div>
        </header>
        ${state.online ? renderInvite() : `<p class="lobby-tv">📺 ${L('Gledaj u glavni ekran', 'Watch the main screen')}</p>`}
        <div class="who-row">
          <span class="muted">${L('U sobi', 'In the room')} (${inRoom.length}):</span>
          ${inRoom.map((p) => `<span class="who-chip ${p.id === id ? 'me' : ''} ${voice?.talking(p.id) ? 'talking' : ''}" style="--since:${sinceSeen(p.id)}ms">${p.avatar} ${esc(p.name)}${(state.voice ?? []).includes(p.id) ? ' 🎙️' : ''}${isVip && p.id !== id ? `<button class="kick-btn" data-action="kick-ask" data-id="${esc(p.id)}" aria-label="${esc(L(`Izbaci: ${p.name}`, `Remove: ${p.name}`))}">✕</button>` : ''}</span>`).join('')}
        </div>
        ${isVip && kickName ? `<div class="kick-confirm">${L(`Izbaciti <b>${esc(kickName)}</b> iz sobe?`, `Remove <b>${esc(kickName)}</b> from the room?`)} <button class="btn primary" data-action="kick">${L('Izbaci', 'Remove')}</button> <button class="btn" data-action="kick-no">${L('Ne', 'No')}</button></div>` : ''}
        ${state.online ? voiceBar() : ''}
        ${start}
        ${games}
        ${penalties}
      </section>`;
  }

  function renderResume() {
    const isVip = state.vip === id;
    return `
      <section class="center-card">
        <div class="huge">🔄</div>
        <h2>${L('Žurka se nastavlja!', 'The party continues!')}</h2>
        <p>${L('Ekran koji vodi igru se osvežio. Bodovi za žurku su sačuvani.', 'The screen running the game reloaded. Party points are saved.')}</p>
        ${isVip ? (state.players.filter((p) => p.connected).length < 2
          ? `<button class="btn primary big" disabled>${L('Čekamo igrače…', 'Waiting for players…')}</button>`
          : `<button class="btn primary big" data-action="resume">${L('Nastavi', 'Continue')} ▶</button>`)
          : `<p class="muted">${L('👑 Prvi igrač nastavlja žurku…', '👑 The first player continues the party…')}</p>`}
        <p class="muted small">${state.players.map((p) => `${p.avatar} ${p.connected ? '✅' : '⏳'}`).join(' ')}</p>
        ${state.online ? voiceBar() : ''}
      </section>`;
  }

  function renderFinal(me) {
    const isVip = state.vip === id;
    const party = state.party ?? { done: true, index: 0, queue: [] };
    const medalFor = (place) => ['🥇', '🥈', '🥉'][place - 1] ?? '🎉';
    // ▶ Još jedna runda: žurka se nastavlja sa još ~10 minuta igara (bodovi ostaju).
    const moreBtn = (primary = false) => (!hostNew() ? '' : `<button class="btn ${primary ? 'primary big' : ''}" data-action="more">▶ ${L('Još jedna runda <small>(~10 min)</small>', 'One more round <small>(~10 min)</small>')}</button>`);

    if (state.wheel) {
      return `
        <section class="center-card wheel-phone ${state.wheel.victim === id ? 'victim' : ''}">
          ${renderWheelPlayer(state.wheel, id, state.players)}
          ${isVip && state.wheel.done ? `${moreBtn(true)}<button class="btn big" data-action="lobby">${L('Nova žurka', 'New party')} 🎉</button>` : ''}
          ${state.online ? voiceBar() : ''}
        </section>`;
    }

    const totals = [...state.players].sort((a, b) => (b.total ?? 0) - (a.total ?? 0));
    const totalPlace = totals.filter((p) => (p.total ?? 0) > (me?.total ?? 0)).length + 1;

    // 🤖 „Probaj sam“: kraj — poziv da se odigra prava žurka sa društvom.
    if (party.done && state.solo) {
      return `
        <section class="center-card final-phone party-end solo-end ${totalPlace === 1 ? 'winner' : ''}">
          ${totalPlace === 1 ? confetti(26) : ''}
          <div class="huge">${medalFor(totalPlace)}</div>
          <h2>${totalPlace === 1 ? L('Pobedio/la si robote! 🤖💥', 'You beat the robots! 🤖💥') : L(`${totalPlace}. mesto — roboti su ovaj put bolji 🤖`, `${ordinal(totalPlace)} place — the robots win this time 🤖`)}</h2>
          <p>${L(`Ovo je bila samo proba. Sa društvom je duplo luđe: ${GAME_ORDER.length} igara, glas, kazne na točku…`, `That was just a taste. With friends it gets twice as crazy: ${GAME_ORDER.length} games, voice chat, forfeits on the wheel…`)}</p>
          <a class="btn primary big" href="./?new">🎉 ${L('Pozovi društvo', 'Invite your friends')}</a>
          <button class="btn" data-action="more">🤖 ${L('Još jedna runda protiv robota', 'One more round vs. the robots')}</button>
          <a class="link" href="./">← ${L('Početna', 'Home')}</a>
        </section>`;
    }

    // Kraj cele žurke.
    if (party.done) {
      // Slika za „Podeli rezultat“ se crta odmah, da deljenje krene čim se dodirne dugme.
      setTimeout(() => prepareCard(state, id), 0);
      const tonight = party.id && !state.solo ? tonightMedals(party.id) : [0, 0, 0];
      return `
        <section class="center-card final-phone party-end ${totalPlace === 1 ? 'winner' : ''}">
          ${totalPlace === 1 ? confetti(26) : ''}
          <div class="huge">${medalFor(totalPlace)}</div>
          <h2>${L(`${totalPlace}. mesto na žurci!`, `${ordinal(totalPlace)} place in the party!`)}</h2>
          <p>${L(`Ukupno: <b>${me?.total ?? 0}</b> bodova za žurku`, `Total: <b>${me?.total ?? 0}</b> party points`)}</p>
          ${tonight.some(Boolean) ? `<p class="tonight-medals">${L('Tvoje medalje večeras', 'Your medals tonight')}: ${['🥇', '🥈', '🥉'].map((m, i) => (tonight[i] ? `<b>${m}×${tonight[i]}</b>` : '')).join(' ')}</p>` : ''}
          <button class="btn share-card-btn" data-action="share-card">📸 ${L('Podeli rezultat', 'Share the result')}</button>
          ${offerApp() ? `
            <a class="store-card" href="${APP_STORE_URL}">
              <img src="icons/icon-192.png" alt="" width="52" height="52">
              <span><b>${L('Sledeći put ti vodi žurku!', 'Host the next party!')}</b><small>${L('Skini Ludnicu — besplatno', 'Get Ludnica — free')}</small></span>
              <span class="store-get">${L('Preuzmi', 'Get')}</span>
            </a>` : ''}
          ${isVip ? `
            <button class="btn primary big" data-action="spin">🎡 ${L('Točak kazne', 'Forfeit wheel')}</button>
            <div class="end-btns">${moreBtn()}<button class="btn" data-action="lobby">${L('Nova žurka', 'New party')} 🎉</button></div>` : `<p class="muted">${L('Gledaj tablu — sledi Točak kazne? 😈', 'Watch the board — forfeit wheel next? 😈')}</p>`}
          ${state.online ? voiceBar() : ''}
        </section>`;
    }

    // Kraj jedne igre — sledeća kreće sama.
    const ranked = [...state.players].sort((a, b) => b.score - a.score);
    const place = ranked.filter((p) => p.score > (me?.score ?? 0)).length + 1;
    const next = GAMES[party.next]?.meta;
    return `
      <section class="center-card final-phone ${place === 1 ? 'winner' : ''}">
        <div class="huge">${medalFor(place)}</div>
        <h2>${L(`${place}. mesto u ovoj igri`, `${ordinal(place)} place in this game`)}</h2>
        <p>${L(`${me?.score ?? 0} poena u igri → <b class="gain">+${me?.gain ?? 0}</b> za žurku`, `${me?.score ?? 0} points in the game → <b class="gain">+${me?.gain ?? 0}</b> party points`)}</p>
        ${party.skipped ? `<p class="muted small">${L('Igra je preskočena — bez bodova za žurku.', 'The game was skipped — no party points.')}</p>` : party.finale ? `<p class="muted small">🏆 ${L('Finale — duplo bodova!', 'Final — double points!')}</p>` : ''}
        <p>${L(`Žurka: <b>${me?.total ?? 0}</b> (${totalPlace}. mesto)`, `Party: <b>${me?.total ?? 0}</b> (${ordinal(totalPlace)} place)`)}</p>
        ${next ? `<p class="next-phone">${party.of > 1 ? `<span class="party-pos">${L('Igra', 'Game')} ${Math.min((party.pos ?? 0) + 1, party.of)}/${party.of}</span> ` : ''}${L('Sledeća', 'Next')}: <b>${next.emoji} ${next.name}</b></p>` : ''}
        ${isVip ? `<button class="btn primary big" data-action="next">${L('Dalje', 'Next')} ▶</button>
          ${!hostNew() ? '' : local.endAsk
            ? `<div class="end-ask">${L('Završiti žurku ovde?', 'End the party here?')} <button class="btn primary" data-action="end">🏁 ${L('Da', 'Yes')}</button> <button class="btn" data-action="end-no">${L('Ne', 'No')}</button></div>`
            : `<button class="link end-link" data-action="end-ask">🏁 ${L('Završi žurku', 'End the party')}</button>`}` : `<p class="muted">${L('Kreće za par sekundi…', 'Starting in a few seconds…')}</p>`}
        ${state.online ? voiceBar() : ''}
      </section>`;
  }

  // --- 🎙️ glas ---------------------------------------------------------------
  // Vreme za priču: soba, čitanje pravila (pre „Spreman“) i između igara. Dok igra traje — tišina.
  function talkTime() {
    if (!state) return true;
    if (state.phase !== 'game') return true;
    // Igre koje se igraju pričanjem (Uljez) — glas ostaje uključen.
    if (GAMES[state.gameId]?.meta?.voice) return true;
    return !!(state.gate && !state.gate.open);
  }

  // Dva prekidača: 🎙️ Glas (mikrofon + zvuk drugih zajedno) i 🎵 Muzika.
  function voiceBar(compact = false) {
    if (!voice) return '';
    const on = voice.enabled;
    const others = (state.voice ?? []).filter((pid) => pid !== id);
    const linked = others.filter((pid) => voice.connected(pid)).length;
    let note = L('Uključi da se čujete u sobi i između igara. Glas mora da uključi svako ko želi da priča.', 'Turn on to talk in the room and between games. Everyone who wants to talk has to turn it on.');
    if (on) note = others.length ? L(`Čuješ ${linked}/${others.length} · tokom igre je tišina 🤫`, `You hear ${linked}/${others.length} · silence during games 🤫`) : L('Čekamo da još neko uključi glas…', 'Waiting for someone else to turn on voice…');
    // Ko je uključio glas i da li smo povezani — da se vidi gde zapinje.
    const LABEL = { connected: '✅', relay: '📡', failed: '❌', disconnected: '⚠️', closed: '❌' };
    const people = on && others.length ? `<div class="voice-people">${others.map((pid) => {
      const p = state.players.find((x) => x.id === pid);
      const st = voice.state(pid);
      return `<span class="${voice.talking(pid) ? 'talking' : ''}">${p?.avatar ?? ''} ${esc(p?.name ?? '')} ${LABEL[st] ?? '⏳'}</span>`;
    }).join('')}</div>` : '';
    if (on && others.some((pid) => voice.state(pid) === 'relay')) note += L(' · 📡 = preko servera (malo kasni)', ' · 📡 = via server (slight delay)');
    // Glas isključen, a drugi su u glasu — jasan poziv da se priključi (dugme „diše“, imena ko priča).
    const names = others.map((pid) => esc(state.players.find((x) => x.id === pid)?.name ?? '')).filter(Boolean);
    const invite = !on && names.length
      ? `<p class="voice-invite">🗣️ ${names.length === 1 ? L(`<b>${names[0]}</b> je u glasu — uključi i ti!`, `<b>${names[0]}</b> is on voice — join in!`) : L(`<b>${names.slice(0, 3).join(', ')}</b>${names.length > 3 ? ` +${names.length - 3}` : ''} su u glasu — uključi i ti!`, `<b>${names.slice(0, 3).join(', ')}</b>${names.length > 3 ? ` +${names.length - 3}` : ''} are on voice — join in!`)}</p>` : '';
    return `
      <div class="voice-bar ${compact ? 'compact' : ''}">
        ${invite}
        <button class="toggle ${on ? 'on' : 'nudge'}" data-action="voice" aria-pressed="${on}">${!on && names.length ? `<i class="voice-count">${names.length}</i>` : ''}
          <span class="${on && voice.talking(id) ? 'mic-live' : ''}">🎙️</span> ${on ? `${L('Glas', 'Voice')} <b>${L('uključen', 'on')}</b>` : `${L('Glas isključen', 'Voice off')} <b>${L('Uključi ▸', 'Turn on ▸')}</b>`}
        </button>
        <button class="toggle ${musicMuted() ? '' : 'on'}" data-action="music" aria-pressed="${!musicMuted()}">
          <span>${musicMuted() ? '🔇' : '🎵'}</span> ${L('Muzika', 'Music')} <b>${musicMuted() ? L('isključena', 'off') : L('uključena', 'on')}</b>
        </button>
        ${compact ? '' : `${people}<span class="muted small">${note}</span>`}
        ${voice.error ? `<p class="error small">${esc(voice.error)}</p>` : ''}
      </div>`;
  }

  // 🏅 Medalje i rekordi (stats.js): upisuju se na ovom telefonu kad se igra / žurka završi.
  // Ključ = žurka + redni broj odigrane igre, pa osvežena stranica ne broji dvaput.
  function trackStats(me) {
    const party = state.party;
    if (state.phase === 'game') {
      const rec = GAMES[state.gameId]?.record?.(state.game, id);
      if (rec && recordBest(rec.id, rec.v, rec.low)) {
        newRecord = { ...rec, at: Date.now(), nonce: state.game?.nonce };
        // Traka se sklanja sama posle 6 s (i kad se na ekranu u međuvremenu ništa ne menja).
        clearTimeout(recordTimer);
        recordTimer = setTimeout(() => { if (joined && state) render(); }, 6100);
      }
      return;
    }
    if (state.phase !== 'final' || !party?.id || state.solo) return;
    if (party.played) {
      // Medalja: mesto 1–3 u igri, ako ima bodova (nije preskočeno / svi isti) i ako je neko ispod tebe.
      const place = state.players.filter((p) => p.score > me.score).length + 1;
      const below = state.players.some((p) => p.score < me.score);
      recordGame(`${party.id}:${id}:g${party.played}`, party.id, state.gameId, me.gain > 0 && below ? place : 0);
    }
    if (party.done && party.played >= 2) {
      const won = !state.players.some((p) => (p.total ?? 0) > (me.total ?? 0)) && state.players.some((p) => (p.total ?? 0) < (me.total ?? 0));
      recordParty(`${party.id}:${id}:end${party.round ?? 1}`, party.id, won);
    }
  }
  // „Novi lični rekord“ — traka na telefonu nekoliko sekundi posle rezultata.
  function recordToast() {
    if (!newRecord || newRecord.nonce !== state.game?.nonce || Date.now() - newRecord.at > 6000) return '';
    const def = RECORDS[newRecord.id];
    if (!def) return '';
    return `<p class="record-toast" style="--since:${newRecord.at - Date.now()}ms">🏅 ${L('Novi rekord', 'New best')}: <b>${def.show(newRecord.v)}</b></p>`;
  }

  // ⭐ „Oceni aplikaciju“ (native.js): par sekundi posle kraja prave žurke (bar 3 igre), kad se svi smeju
  // pred postoljem. Ne dok se točak vrti i ne onome ko je poslednji (taj upravo dobija kaznu).
  function maybeReview(me) {
    const party = state.party;
    if (state.solo || state.phase !== 'final' || !party?.done || (party.played ?? 0) < 3 || reviewParty === party.id) return;
    if (!state.players.some((p) => (p.total ?? 0) < (me.total ?? 0))) return;
    if (state.wheel && !state.wheel.done) { clearTimeout(reviewTimer); reviewTimer = null; return; }
    if (reviewTimer) return;
    reviewTimer = setTimeout(() => {
      reviewTimer = null;
      if (state?.phase !== 'final' || !state.party?.done || state.party.id !== party.id || (state.wheel && !state.wheel.done)) return;
      reviewParty = party.id;
      askReview();
    }, state.wheel?.done ? 4000 : 7000);
  }

  // „Igra 3/8“ dok se čitaju pravila — da se zna dokle je žurka stigla.
  function partyPos() {
    const party = state.party;
    if (!party || !(party.of > 1) || state.game?.step !== 'intro' || state.gate?.open) return '';
    return `<p class="party-pos party-pos-top">${L('Igra', 'Game')} ${party.pos}/${party.of}</p>`;
  }

  // --- ⏭ preskakanje igre (samo prvi igrač) ----------------------------------
  function skipButton() {
    if (state.vip !== id) return '';
    if (local.skipAsk && local.skipAsk === state.game?.nonce) {
      return `
        <div class="skip-confirm">
          <span>${L('Preskočiti ovu igru?', 'Skip this game?')}</span>
          <button class="btn primary" data-action="skip">⏭ ${L('Preskoči', 'Skip')}</button>
          <button class="btn" data-action="skip-no">${L('Ne', 'No')}</button>
          ${hostNew() && (state.party?.of ?? 1) > 1 ? `<button class="btn skip-end" data-action="end">🏁 ${L('Završi celu žurku', 'End the whole party')}</button>` : ''}
        </div>`;
    }
    return `<button class="skip-btn" data-action="skip-ask" aria-label="${L('Preskoči igru', 'Skip game')}">⏭</button>`;
  }

  // --- „Spreman“ pre svake igre --------------------------------------------
  const gateKey = () => `${state.gameId}:${state.game?.nonce ?? ''}`;

  // Odbrojavanje 3-2-1 na telefonu: prikazuje se samo dok traje pauza pred start
  // (ekran se crta iznova, pa animacija nastavlja odakle je stala).
  function phoneCount() {
    const gate = state.gate;
    if (!gate?.open) { local.countKey = null; return ''; }
    const key = gateKey();
    if (local.countKey !== key) { local.countKey = key; local.countAt = performance.now(); }
    const speed = gate.speed ?? 1;
    const passed = performance.now() - local.countAt;
    if (passed > 2500 * speed) return '';
    return count321(speed, `${-Math.round(passed)}ms`);
  }

  function readyBar() {
    const gate = state.gate;
    if (!gate || gate.open) return '';
    const mine = gate.ready?.[id] || local.readyKey === gateKey();
    const players = state.players.filter((p) => p.connected);
    const waiting = players.filter((p) => !gate.ready?.[p.id]);
    const isVip = state.vip === id;
    return `
      <div class="ready-bar">
        ${state.party?.finale ? `<p class="finale-tag">🏆 ${L('FINALE · duplo bodova', 'FINAL · double points')}</p>` : ''}
        ${mine
          ? `<p class="ready-ok" style="--since:${Math.round((local.readyAt ?? -1e6) - performance.now())}ms">${L(`✅ Spreman/na si · čekamo: ${waiting.map((p) => esc(p.name)).join(', ') || 'još sekund…'}`, `✅ You're ready · waiting for: ${waiting.map((p) => esc(p.name)).join(', ') || 'one more second…'}`)}</p>`
          : `<button class="btn primary big ready-btn" data-action="ready">${L('Spreman', 'Ready')} ✋</button>`}
        ${isVip && mine && waiting.length ? `<button class="link" data-action="go">${L('Kreni bez čekanja', "Start without waiting")} ▶</button>` : ''}
        ${state.online ? voiceBar(true) : ''}
      </div>`;
  }

  // --- online: poziv drugih i tabla umesto TV-a -----------------------------
  function renderInvite() {
    const qr = qrSvg(link);
    return `
      <div class="invite">
        <p class="invite-title">🎉 ${L('Pozovi društvo', 'Invite your friends')}</p>
        <div class="invite-main">
          ${qr ? `<button class="invite-qr" data-action="qr" aria-label="${L('Uvećaj QR kod', 'Enlarge QR code')}">${qr}</button>` : ''}
          <div class="invite-info">
            <p class="muted small">${L('Šifra sobe', 'Room code')}</p>
            <div class="invite-code">${esc(code)}</div>
            <p class="muted small">${qr ? L('Pored tebe? Neka skeniraju kod kamerom.', 'Next to you? Let them scan the code.') : ''}</p>
          </div>
        </div>
        <div class="invite-btns">
          <button class="btn primary" data-action="share">📤 ${L('Pošalji pozivnicu', 'Send invite')}</button>
          <button class="btn invite-copy" data-action="copy" aria-label="${L('Kopiraj link', 'Copy link')}">📋</button>
        </div>
        ${toast ? `<p class="toast">${esc(toast)}</p>` : ''}
        ${creator ? `<p class="muted small invite-note">📱 ${isNative() ? L('Tvoj telefon vodi igru — ne zaključavaj ga i ne izlazi iz aplikacije.', "Your phone runs the game — don't lock it or leave the app.") : L('Tvoj telefon vodi igru — ne zaključavaj ga i ne izlazi iz browsera.', "Your phone runs the game — don't lock it or leave the browser.")}</p>` : ''}
      </div>
      ${local.qrBig && qr ? `
        <div class="qr-big" data-action="qr" role="dialog" aria-label="QR">
          <div class="qr-big-card">
            <div class="qr-big-code">${qr}</div>
            <div class="invite-code">${esc(code)}</div>
            <p>${L('Skeniraj kamerom telefona', 'Scan with the phone camera')}</p>
            <p class="muted small">${L('Dodirni bilo gde da zatvoriš', 'Tap anywhere to close')}</p>
          </div>
        </div>` : ''}`;
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(link); toast = L('Link kopiran ✅ — pošalji ga u grupu', 'Link copied ✅ — send it to the group'); }
    catch { toast = link; }
    render();
  }

  async function share() {
    const text = L(`🎉 Zovem te u Ludnicu! Soba ${code} — otvori link, upiši ime i uđi:`, `🎉 Join me in Ludnica! Room ${code} — open the link, type your name and you're in:`);
    // Kad je aplikacija u prodavnici — link za nju ide na kraj poruke (ulazak i dalje preko sajta, bez instaliranja).
    const appLine = appLive() ? `\n\n📲 ${L('Ludnica ima i aplikaciju:', 'Ludnica is also an app:')} ${APP_STORE_URL}` : '';
    try {
      if (navigator.share) {
        await navigator.share(appLine ? { title: 'Ludnica!', text: `${text}\n${link}${appLine}` } : { title: 'Ludnica!', text, url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      toast = L('Link kopiran ✅ — pošalji ga u grupu', 'Link copied ✅ — send it to the group');
    } catch (err) {
      if (err?.name === 'AbortError') return; // zatvoren meni za deljenje — ništa
      toast = link;
    }
    render();
  }

  // Tabla: ono što bi bilo na TV-u, na vrhu telefona. Iframe je „mali TV“ (854×480) i raspored je
  // uvek isti kao na TV-u; telefon iz njega prikaže samo deo u kom je sadržaj („isečak“), uvećan
  // na širinu telefona. Tako tabla zauzme tačno onoliko mesta koliko joj treba i lepo se čita.
  const BOARD_W = 854;
  const BOARD_H = 480;
  const BOARD_MAX_SCALE = 0.86; // krupnije od ovoga nema smisla (slova bi bila veća nego na telefonu)
  const FULL_BOX = { top: 0, h: BOARD_H, half: BOARD_W / 2 };
  let boardBox = FULL_BOX; // deo table koji se vidi (u merama table)
  let fitWrap = () => {};
  let boardFrame = null;
  let boardReady = false;
  let boardPending = null;
  let boardVisible = false;

  function ensureBoard() {
    if (boardFrame) return;
    const wrap = document.createElement('div');
    wrap.className = 'board-wrap';
    boardFrame = document.createElement('iframe');
    boardFrame.className = 'board';
    boardFrame.title = L('Tabla igre', 'Game board');
    boardFrame.setAttribute('aria-hidden', 'true');
    // Tabla je samo HTML i CSS — bez skripti (allow-same-origin: da je telefon može da menja i da učita CSS).
    boardFrame.setAttribute('sandbox', 'allow-same-origin');
    boardFrame.tabIndex = -1;
    boardFrame.style.width = `${BOARD_W}px`;
    const links = ['style', 'art', 'games-a', 'games-b1', 'games-b2', 'games-c'].map((f) => `<link rel="stylesheet" href="${new URL(`css/${f}.css`, location.href).href}">`).join('');
    // Mere „po visini ekrana“ su zakucane na TV od 480 — raspored ne zavisi od toga koliko je okvir visok.
    boardFrame.srcdoc = `<!doctype html><html lang="${getLang()}" class="${window.CSS?.registerProperty ? 'has-prop' : ''}" style="--vh1:${BOARD_H / 100}px;--dvh1:${BOARD_H / 100}px;--c1h:${BOARD_H / 100}px"><head><meta charset="utf-8">${links}</head><body class="host board-body"><main id="app"></main></body></html>`;
    boardFrame.addEventListener('load', () => {
      boardReady = true;
      if (boardPending != null) updateBoard(boardPending);
    });
    wrap.append(boardFrame);
    document.body.prepend(wrap);
    const fit = () => {
      const box = boardBox;
      const width = Math.min(window.innerWidth, 720);
      // Tabla ne sme da pojede više od ~45 % ekrana (dole ostaje tvoj deo).
      const scale = Math.min(width / Math.min(BOARD_W, box.half * 2), BOARD_MAX_SCALE, (window.innerHeight * 0.45) / box.h);
      const height = Math.round(box.h * scale);
      boardFrame.style.height = `${Math.max(BOARD_H, Math.ceil(box.top + box.h))}px`;
      boardFrame.style.transform = `translate(${(width / 2 - (BOARD_W / 2) * scale).toFixed(1)}px, ${(-box.top * scale).toFixed(1)}px) scale(${scale.toFixed(4)})`;
      // Okvir table ima donju ivicu (5 px) i senku (6 px): ivica ne sme preko sadržaja table, a senka preko telefona.
      wrap.style.height = `${height + 5}px`;
      wrap.style.width = `${width}px`;
      document.documentElement.style.setProperty('--board-h', `${height + 11}px`);
      const inner = boardFrame.contentDocument?.documentElement;
      if (inner) { inner.style.setProperty('--crop-top', `${Math.round(box.top)}px`); inner.style.setProperty('--crop-h', `${Math.round(box.h)}px`); }
    };
    fitWrap = fit;
    fit();
    window.addEventListener('resize', fit);
    keepAwake();
  }

  // Tabla je upravo postala vidljiva (ili sakrivena): dok je sakrivena ne može da se meri.
  function boardShown(visible) {
    if (visible && !boardVisible) {
      const root = boardFrame?.contentDocument?.getElementById('app');
      if (root && boardReady) fitBoard(root, true);
    }
    boardVisible = visible;
  }

  let lastBoard = null;
  let fitKey = null;
  let fitLater = null; // još jednom malo kasnije (slova i slike koje se tek učitaju)
  let fitSoon = null;
  let fitAt = 0;
  function updateBoard(html) {
    ensureBoard();
    if (!boardReady) { boardPending = html; return; }
    boardPending = null;
    const doc = boardFrame.contentDocument;
    const root = doc?.getElementById('app');
    if (doc && doc.documentElement.lang !== getLang()) doc.documentElement.lang = getLang();
    if (root && html != null && html !== lastBoard) {
      lastBoard = html;
      morph(root, html);
      const key = root.querySelector('.stage')?.dataset.key ?? '';
      const now = performance.now();
      if (key !== fitKey) {
        // Nov ekran table (scena): isečak se određuje ispočetka.
        fitKey = key;
        fitAt = now;
        fitBoard(root, true);
        clearTimeout(fitLater);
        fitLater = setTimeout(() => fitBoard(root, false), 600);
      } else if (now - fitAt > 200) {
        // Isti ekran, nov sadržaj (npr. još jedan red u spisku): proveri odmah da li i dalje sve staje…
        fitAt = now;
        fitBoard(root, false);
      } else if (!fitSoon) {
        // …ali ne češće od pet puta u sekundi (merenje obilazi celu tablu).
        fitSoon = setTimeout(() => { fitSoon = null; fitAt = performance.now(); fitBoard(root, false); }, 200);
      }
    }
  }

  // Gde je na tabli sadržaj: tekst, crteži i sve što ima svoju pozadinu ili okvir. Efekti preko celog
  // ekrana („fixed“), nevidljivo i pozadine se ne računaju. Meri se stanje POSLE animacija: one se na
  // tren premotaju na kraj, pa vrate — isečak se ne pomera dok elementi uleću, a čestice koje na kraju
  // nestanu (krhotine, varnice) ga ne šire. (aria-hidden se NE preskače: tako su označeni i crteži igara.)
  function measureBoard(root) {
    const doc = root.ownerDocument;
    const view = doc.defaultView;
    const seeked = [];
    try {
      for (const a of doc.getAnimations?.() ?? []) {
        const end = a.effect?.getComputedTiming?.().endTime;
        // Duge animacije su tajmeri (traka koja se prazni) — one ne menjaju raspored i ne diraju se.
        if (!Number.isFinite(end) || end > 6000 || a.currentTime == null || a.playState === 'finished' || a.playState === 'idle') continue;
        seeked.push([a, a.currentTime]);
        a.currentTime = end;
      }
    } catch { /* stariji pregledač: meri se trenutno stanje */ }
    let top = Infinity; let bottom = -Infinity; let left = Infinity; let right = -Infinity;
    const add = (r) => {
      if (r.width < 1 || r.height < 1 || r.right <= 0 || r.left >= BOARD_W || r.bottom <= 0) return;
      top = Math.min(top, Math.max(0, r.top)); bottom = Math.max(bottom, r.bottom);
      left = Math.min(left, Math.max(0, r.left)); right = Math.max(right, Math.min(BOARD_W, r.right));
    };
    const clear = (c) => !c || c === 'transparent' || /,\s*0\)$/.test(c);
    const paints = (cs) => !clear(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none'
      || ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(cs[`border${k}Width`]) > 0 && cs[`border${k}Style`] !== 'none' && !clear(cs[`border${k}Color`]));
    const range = doc.createRange();
    const walk = (el, hidden) => {
      for (const node of el.childNodes) {
        if (node.nodeType === 3) {
          if (!hidden && node.nodeValue.trim()) { range.selectNodeContents(node); for (const r of range.getClientRects()) add(r); }
          continue;
        }
        if (node.nodeType !== 1) continue;
        const cs = view.getComputedStyle(node);
        if (cs.display === 'none' || cs.position === 'fixed' || cs.opacity === '0') continue;
        const hid = cs.visibility === 'hidden' || cs.visibility === 'collapse';
        const tag = node.tagName.toLowerCase();
        if (tag === 'svg' || tag === 'img' || tag === 'canvas') { if (!hid) add(node.getBoundingClientRect()); continue; }
        if (!hid && paints(cs)) {
          const r = node.getBoundingClientRect();
          // Pozadina preko cele table nije sadržaj.
          if (!(r.width >= BOARD_W * 0.9 && r.height >= BOARD_H * 0.9)) add(r);
        }
        walk(node, hid);
      }
    };
    try { walk(root, false); } finally {
      for (const [a, t] of seeked) { try { a.currentTime = t; } catch { /* animacija je u međuvremenu nestala */ } }
    }
    if (top === Infinity) return null;
    const padX = 16; const padTop = 16; const padBottom = 16;
    const y0 = Math.max(0, top - padTop);
    return {
      top: y0,
      h: bottom + padBottom - y0,
      // Levo i desno podjednako oko sredine table: sadržaj je na TV-u centriran, pa i efekti ostaju u sredini.
      half: Math.min(BOARD_W / 2, Math.max(BOARD_W / 2 - left, right - BOARD_W / 2) + padX),
    };
  }

  // Određuje isečak table. „fresh“ = nov ekran (uvek se primeni); inače samo ako sadržaj više ne staje
  // u isečak ili se baš mnogo smanjio — da tabla ne poskakuje pri svakoj sitnoj promeni.
  function fitBoard(root, fresh) {
    if (!boardFrame || document.body.classList.contains('board-hidden')) return;
    const box = measureBoard(root) ?? FULL_BOX;
    const cur = boardBox;
    const grows = box.top < cur.top - 4 || box.top + box.h > cur.top + cur.h + 4 || box.half > cur.half + 4;
    const shrinks = box.h < cur.h * 0.75 || box.half < cur.half * 0.75;
    if (!fresh && !grows && !shrinks) return;
    boardBox = box;
    fitWrap();
  }

  // Ekran ne sme da se ugasi usred igre (posebno kod onog ko vodi igru).
  let wakeLock = null;
  async function keepAwake() {
    try {
      if (!wakeLock && navigator.wakeLock && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch { /* nije podržano ili odbijeno */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (boardFrame) keepAwake();
    // Vratio/la se u igru (npr. posle poziva) — vrati zvuk i glas.
    if (document.visibilityState === 'visible') { wakeSound(); voice?.revive(); }
  });
  window.addEventListener('pageshow', () => { wakeSound(); voice?.revive(); });
  // Ako zvuk i dalje ne radi, pokaži „tapni za zvuk“ (dodir ga vraća).
  const soundHint = document.createElement('div');
  soundHint.className = 'sound-wake';
  soundHint.hidden = true;
  document.body.append(soundHint);
  onSoundState(() => {
    // Tekst se piše tek kad se pokaže — do tada je stigao i jezik sobe.
    soundHint.textContent = L('🔇 Zvuk je pauziran — tapni bilo gde', '🔇 Sound paused — tap anywhere');
    soundHint.hidden = !needsTap();
  });

  // Za automatske probe (samo uz ?emu / ?local).
  if (NET_MODE !== 'firebase') window.__ludnicaVoice = () => (voice ? { ...voice.debug(), musicVolume: musicVolume() } : null);

  // Ako se kartica osvežila usred igre, vrati se automatski.
  if (solo && !profile.name) { soloName = true; profile.name = L('Ti', 'You'); }
  if (((store.get(`ludnica:joined:${code}`, 'session') || reclaimed) && profile.name) || solo) join();
  else render();
}
