// 🎡 Točak kazne — posle igre poslednji vrti točak.
// Kazne može da upiše društvo sa telefona (u sobi), a ostatak dopunjuju podrazumevane.
import { esc, shuffle } from './ui.js';
import { L, byLang } from './i18n.js';

const PENALTIES_SR = [
  'Imitiraj nekog iz sobe dok ne pogode koga 🎭',
  'Otpevaj refren pesme koju izabere pobednik 🎤',
  'Pričaj sa stranim akcentom do sledeće igre 🗣️',
  '10 čučnjeva, odmah! 🏋️',
  'Daj iskren kompliment svakome u sobi 💐',
  'Plesni potez od 10 sekundi 💃',
  'Ispričaj vic — neko mora da se nasmeje 😂',
  'Govori u rimi do sledeće igre 📜',
  'Pobednik ti bira nadimak do kraja večeri 🏷️',
  'Glumi robota 30 sekundi 🤖',
  'Tri puta brzo: „Riba ribi grize rep“ 🐟',
  'Sledeću igru igraš slabijom rukom ✋',
];

const PENALTIES_EN = [
  'Impersonate someone in the room until they guess who 🎭',
  'Sing the chorus of a song the winner picks 🎤',
  'Talk in a foreign accent until the next game 🗣️',
  '10 squats, right now! 🏋️',
  'Give everyone in the room an honest compliment 💐',
  'Show us a 10-second dance move 💃',
  'Tell a joke — someone has to laugh 😂',
  'Speak only in rhymes until the next game 📜',
  'The winner picks your nickname for the night 🏷️',
  'Act like a robot for 30 seconds 🤖',
  'Say it three times fast: "Red lorry, yellow lorry" 🚚',
  'Play the next game with your weaker hand ✋',
];

// Podrazumevane kazne na jeziku sobe.
export const defaultPenalties = () => byLang({ sr: PENALTIES_SR, en: PENALTIES_EN });

export const SLICES = 8;
export const SPIN_MS = 5200;
const COLORS = ['#ff4f8b', '#ffcf3f', '#3b82f6', '#22c55e', '#a855f7', '#f97316', '#06b6d4', '#ef4444'];

export function makeSpin(players, custom, seq) {
  const lowest = Math.min(...players.map((p) => p.score));
  const victim = shuffle(players.filter((p) => p.score === lowest))[0];
  const pool = [...new Set([...shuffle(custom), ...shuffle(defaultPenalties())])].slice(0, SLICES);
  const pick = Math.floor(Math.random() * pool.length);
  const slice = 360 / SLICES;
  // Strelica je gore; okrećemo tako da sredina izabranog polja stane ispod nje.
  const angle = 360 * 6 + (360 - (pick + 0.5) * slice) + (Math.random() - 0.5) * slice * 0.6;
  return { victim: victim.id, items: pool, pick, angle, seq, done: false };
}

const short = (text) => (text.length > 26 ? `${text.slice(0, 24)}…` : text);

// Krug sa poljima (isti na TV-u i na telefonu).
function wheelDisc(wheel, attrs = '') {
  const slice = 360 / SLICES;
  const gradient = wheel.items.map((_, i) => `${COLORS[i % COLORS.length]} ${i * slice}deg ${(i + 1) * slice}deg`).join(', ');
  const labels = wheel.items.map((text, i) => `
    <span class="slice-label" style="transform: rotate(${(i + 0.5) * slice}deg)"><span>${esc(short(text))}</span></span>`).join('');
  return `
        <div class="wheel-pointer">▼</div>
        <div class="wheel" ${attrs} style="background: conic-gradient(${gradient}); --angle:${wheel.angle}deg">${labels}</div>
        <div class="wheel-hub" aria-hidden="true">🎡</div>`;
}

export function renderWheelHost(wheel, player) {
  const victim = player(wheel.victim);
  return `
    <section class="wheel-stage ${wheel.done ? 'done' : 'spinning'}">
      <h1>🎡 ${L('Točak kazne za', 'Forfeit wheel for')} ${victim?.avatar ?? ''} <b>${esc(victim?.name ?? '?')}</b></h1>
      <div class="wheel-wrap">${wheelDisc(wheel, `id="wheel" data-seq="${wheel.seq}" data-angle="${wheel.angle}"`)}
      </div>
      <div class="wheel-result ${wheel.done ? 'show' : ''}">${wheel.done ? esc(wheel.items[wheel.pick]) : L('Vrti se… 😱', 'Spinning… 😱')}</div>
    </section>`;
}

// Animacija: novi spin kreće od nule do cilja; ponovno crtanje usred spina skače na kraj.
let animatedSeq = null;
export function animateWheel() {
  const el = document.getElementById('wheel');
  if (!el) return;
  const seq = el.dataset.seq;
  const angle = Number(el.dataset.angle);
  if (animatedSeq === seq) {
    el.style.transition = 'none';
    el.style.transform = `rotate(${angle}deg)`;
    return;
  }
  animatedSeq = seq;
  el.style.transform = 'rotate(0deg)';
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.transition = `transform ${SPIN_MS}ms cubic-bezier(.12, .7, .1, 1)`;
    el.style.transform = `rotate(${angle}deg)`;
  }));
}

export function renderWheelPlayer(wheel, me, players) {
  const victim = players.find((p) => p.id === wheel.victim);
  const mine = wheel.victim === me;
  if (!wheel.done) {
    return `
      <div class="huge spin-emoji">🎡</div>
      <h2>${mine ? L('Točak se vrti… za TEBE 😱', 'The wheel spins… for YOU 😱') : L(`Točak se vrti za ${esc(victim?.name ?? '?')}`, `The wheel spins for ${esc(victim?.name ?? '?')}`)}</h2>`;
  }
  return `
    <div class="huge wheel-face">${mine ? '😬' : '😈'}</div>
    <p class="muted">${mine ? L('Tvoja kazna:', 'Your forfeit:') : L(`Kazna za ${esc(victim?.name ?? '?')}:`, `Forfeit for ${esc(victim?.name ?? '?')}:`)}</p>
    <h2 class="penalty-text">${esc(wheel.items[wheel.pick])}</h2>`;
}

// Online soba (bez TV-a): točak se vrti na samom telefonu. Okretanje je CSS animacija vezana za „sat“ ekrana
// (--t, vidi player.js), pa ponovno crtanje usred vrtenja nastavlja tamo gde je stalo.
export function renderWheelOnline(wheel, me, players) {
  const victim = players.find((p) => p.id === wheel.victim);
  const mine = wheel.victim === me;
  return `
    <h2 class="wheel-title">🎡 ${mine ? L('Točak kazne za TEBE 😱', 'Forfeit wheel for YOU 😱') : `${L('Točak kazne za', 'Forfeit wheel for')} ${victim?.avatar ?? ''} ${esc(victim?.name ?? '?')}`}</h2>
    <div class="wheel-wrap ${wheel.done ? 'done' : 'spinning'}">${wheelDisc(wheel)}
    </div>
    ${wheel.done
      ? `<p class="muted">${mine ? L('Tvoja kazna:', 'Your forfeit:') : L(`Kazna za ${esc(victim?.name ?? '?')}:`, `Forfeit for ${esc(victim?.name ?? '?')}:`)}</p>
         <h2 class="penalty-text">${esc(wheel.items[wheel.pick])}</h2>`
      : `<p class="wheel-wait">${L('Vrti se… 😱', 'Spinning… 😱')}</p>`}`;
}
