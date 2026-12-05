# Proba telefona BEZ TABLE u WebKit-u — istom motoru koji koriste Safari i iPhone aplikacija.
# Playwright ovde ima samo Chromium, pa se isti tok kao u tests/phone-only.cjs pušta i kroz WebKitGTK:
# online soba bez TV-a, dva igrača, „Najbliži“ pa „Bomba“.
#   • na telefonu nema table ni dugmeta 📺; dugme ⏭ ne stoji preko teksta ni polja igre;
#   • spisak „posle runde“: svi igrači, opis šta je ko uradio, ne prekriva igru, najviše 46 % ekrana;
#   • između igara postolje igre i poredak žurke; na kraju postolje i točak koji se stvarno vrti.
# Priprema (jednom):  apt-get install -y gir1.2-webkit2-4.1 gir1.2-gtk-3.0 python3-gi python3-gi-cairo xvfb
# Pokretanje:
#   WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 \
#     xvfb-run -a python3 tests/webkit-phone.py http://localhost:4180 <folder-za-slike> [390x844] [igre,redom]
# (Sandbox se gasi samo zato što proba radi kao root u kontejneru i otvara isključivo lokalni server.
#  python3 mora biti sistemski — onaj uz koji je instaliran python3-gi, npr. /usr/bin/python3.12.)
import sys, json, time, gi
gi.require_version('Gtk', '3.0'); gi.require_version('WebKit2', '4.1')
from gi.repository import Gtk, WebKit2, GLib

B = sys.argv[1]; OUT = sys.argv[2]; W, H = [int(x) for x in (sys.argv[3] if len(sys.argv) > 3 else '390x844').split('x')]
ORDER = sys.argv[4] if len(sys.argv) > 4 else 'closest,bomb'
ctx = GLib.MainContext.default()

def spin(ms):
    end = time.time() + ms / 1000
    while time.time() < end:
        while ctx.pending(): ctx.iteration(False)
        time.sleep(0.005)

def make():
    win = Gtk.Window(); win.set_default_size(W, H); win.set_decorated(False)
    view = WebKit2.WebView()
    s = view.get_settings(); s.set_enable_developer_extras(True); s.set_enable_write_console_messages_to_stdout(False)
    win.add(view); win.show_all(); win.resize(W, H)
    return view

def js(view, code):
    box = {}
    def done(v, res, _):
        try: box['v'] = v.evaluate_javascript_finish(res).to_string()
        except Exception as e: box['e'] = str(e)
    wrapped = '(function(){ try { return JSON.stringify((function(){' + code + '})()); } catch (e) { return JSON.stringify({ __err: String(e) }); } })()'
    view.evaluate_javascript(wrapped, -1, None, None, None, done, None)
    end = time.time() + 10
    while 'v' not in box and 'e' not in box and time.time() < end:
        ctx.iteration(False); time.sleep(0.002)
    if 'e' in box: raise RuntimeError(box['e'])
    v = box.get('v')
    if v in (None, 'undefined'): return None
    return json.loads(v)

def wait_for(view, cond, timeout=60, what=''):
    end = time.time() + timeout
    while time.time() < end:
        if js(view, 'return !!(' + cond + ');'): return True
        spin(150)
    print('STANJE:', js(view, "return document.body.className + ' || ' + document.body.innerText.slice(0, 400);"))
    shot(view, 'greska')
    raise RuntimeError('čekanje isteklo: ' + (what or cond))

def shot(view, name):
    box = {}
    def done(v, res, _):
        try: box['s'] = v.get_snapshot_finish(res)
        except Exception as e: box['e'] = str(e)
    view.get_snapshot(WebKit2.SnapshotRegion.VISIBLE, WebKit2.SnapshotOptions.NONE, None, done, None)
    end = time.time() + 10
    while not box and time.time() < end:
        ctx.iteration(False); time.sleep(0.002)
    if 's' in box: box['s'].write_to_png(f'{OUT}/{name}.png')
    else: print('slika nije uspela', name, box.get('e'))

def load(view, url):
    view.load_uri(url)
    end = time.time() + 30
    spin(300)
    while view.is_loading() and time.time() < end: spin(100)

LAYOUT = r'''
  const hit = (a, r) => a.left < r.right - 1 && a.right > r.left + 1 && a.top < r.bottom - 1 && a.bottom > r.top + 1;
  const app = document.getElementById('app'); const bad = [];
  if (document.querySelector('iframe.board, .board-wrap, .board-toggle') || /board-hidden|has-bar/.test(document.body.className)) bad.push('na telefonu je i dalje tabla');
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
      if (skips.some((a) => hit(a, r))) bad.push('⏭ stoji preko „' + t + '“');
      if (table && !el.closest('.round-table') && hit(table, r)) bad.push('„' + t + '“ je ispod spiska');
      if (r.left < -2 || r.right > innerWidth + 2) bad.push('„' + t + '“ viri van ekrana');
    }
  }
  for (const el of app.querySelectorAll('input, button:not(.skip-btn)')) { const r = el.getBoundingClientRect(); if (r.width && skips.some((a) => hit(a, r))) bad.push('⏭ stoji preko <' + el.tagName.toLowerCase() + '>'); }
  if (document.documentElement.scrollWidth > innerWidth + 2) bad.push('strana klizi u stranu');
  return [...new Set(bad)];
'''
TABLE = r'''
  const t = document.querySelector('.round-table'); if (!t) return null; const r = t.getBoundingClientRect();
  return { rows: [...t.querySelectorAll('.score-list li')].map((li) => ({ me: li.classList.contains('me'), name: li.querySelector('.name')?.textContent.trim(), note: li.querySelector('small')?.textContent.trim() ?? '', delta: li.querySelector('.rt-delta')?.textContent.trim() ?? '', score: li.querySelector('.rt-score')?.textContent.trim() })),
    title: t.querySelector('.rt-title')?.textContent.trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height), vh: innerHeight, vw: innerWidth };
'''
errors = []
def layout(what, view):
    bad = js(view, LAYOUT) or []
    print(f'{what}: raspored', 'u redu' if not bad else bad)
    for x in bad: errors.append(f'{what}: {x}')

def table(what, view, who):
    t = js(view, TABLE)
    print(f"{what}: {json.dumps(t, ensure_ascii=False)}")
    if not t: errors.append(f'{what}: nema spiska posle runde'); return
    if len(t['rows']) != 2: errors.append(f"{what}: spisak ima {len(t['rows'])} reda, a treba 2")
    if any(not r['note'] for r in t['rows']): errors.append(f'{what}: spisak ne kaže šta je ko uradio')
    if [r['name'] for r in t['rows'] if r['me']] != [who]: errors.append(f'{what}: nije označen red igrača {who}')
    if t['bottom'] > t['vh'] + 1 or t['left'] < 0 or t['right'] > t['vw']: errors.append(f'{what}: spisak viri van ekrana')
    if t['h'] > t['vh'] * 0.46 + 8: errors.append(f"{what}: spisak viši od 46 % ekrana ({t['h']}px)")

CLICK = lambda sel: f"const el = document.querySelector('{sel}'); if (!el) return false; el.click(); return true;"
NAME = lambda n: "const i = document.querySelector('input[name=name]'); i.focus(); i.value = '" + n + "'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('button[type=submit]').click();"

c = make(); p = make()
print('UA:', js(c, 'return navigator.userAgent;'))
load(c, f'{B}/?online&local&twist=off&speed=0.4&order={ORDER}')
wait_for(c, "document.querySelector('input[name=name]')", 30)
js(c, NAME('Đorđe'))
wait_for(c, "document.querySelector('.invite-code')", 30, 'soba')
code = js(c, "return document.querySelector('.invite-code').innerText.trim();")
print('soba', code)
load(p, f'{B}/?room={code}&local')
wait_for(p, "document.querySelector('input[name=name]')", 30)
js(p, NAME('Lile'))
wait_for(p, "document.querySelector('.center-card')", 30, 'ulazak')
spin(500)
js(c, CLICK('[data-action=start]'))
for v in (c, p):
    wait_for(v, "document.querySelector('[data-action=ready]')", 30, 'pravila'); spin(300); js(v, CLICK('[data-action=ready]'))

# 1) Dok se igra: nema table, ⏭ ne stoji ni preko čega.
wait_for(c, "document.querySelector('.tap-zone input, .tap-zone button')", 40, 'igra 1'); spin(700)
print('klase:', js(c, 'return document.body.className;'))
layout('igra 1', c); shot(c, '1-igra')

# 2) Rezultat runde: spisak na oba telefona.
wait_for(c, "document.querySelector('.round-table')", 120, 'spisak posle runde'); spin(1600)
table('posle runde (Đorđe)', c, 'Đorđe'); layout('posle runde (Đorđe)', c); shot(c, '2-posle-runde')
table('posle runde (Lile)', p, 'Lile'); layout('posle runde (Lile)', p)

# 3) Između igara: postolje igre + poredak žurke.
wait_for(c, "document.querySelector('.final-phone [data-action=next]')", 300, 'između igara'); spin(1800)
mid = js(c, "return { podium: document.querySelectorAll('.game-podium .podium-spot').length, list: document.querySelectorAll('.standings .score-list li').length, next: !!document.querySelector('.next-phone') };")
print('između igara:', mid)
if mid['podium'] != 2: errors.append(f"između igara: postolje igre ima {mid['podium']} mesta")
if mid['list'] != 2: errors.append(f"između igara: poredak žurke ima {mid['list']} reda")
if not mid['next']: errors.append('između igara: ne piše koja je sledeća igra')
layout('između igara', c); shot(c, '3-izmedju-igara')

# 4) Druga igra i njen rezultat.
js(c, CLICK('[data-action=next]'))
for v in (c, p):
    wait_for(v, "document.querySelector('[data-action=ready]')", 40, 'pravila 2'); spin(300); js(v, CLICK('[data-action=ready]'))
wait_for(c, "document.body.classList.contains('in-game') && document.querySelector('.tap-zone') && !document.querySelector('[data-action=ready]')", 40, 'igra 2'); spin(900)
layout('igra 2', c); shot(c, '4-igra-2')
wait_for(c, "document.querySelector('.round-table')", 180, 'rezultat 2'); spin(1400)
table('rezultat druge igre', c, 'Đorđe'); layout('rezultat druge igre', c); shot(c, '5-rezultat-2')

# 5) Kraj žurke: postolje, pa točak koji se stvarno vrti i na telefonu gosta.
wait_for(c, "document.querySelector('.party-end [data-action=spin]')", 300, 'kraj žurke'); spin(2000)
if js(p, "return document.querySelectorAll('.party-end .podium-spot').length;") != 2: errors.append('kraj: gost nema postolje')
layout('kraj žurke', c); shot(c, '6-kraj')
js(c, CLICK('[data-action=spin]'))
wait_for(p, "document.querySelector('.wheel-online .wheel-wrap.spinning .wheel')", 15, 'točak na telefonu gosta'); spin(500)
TURN = "return getComputedStyle(document.querySelector('.wheel-online .wheel')).transform;"
a = js(p, TURN); spin(400); z = js(p, TURN)
print('točak:', a, '→', z)
if a == z: errors.append('točak se ne vrti')
shot(p, '7-tocak')
wait_for(p, "document.querySelector('.wheel-online .wheel-wrap.done ~ .penalty-text')", 30, 'kazna'); spin(600)
layout('kazna', p); shot(p, '8-kazna')

print('GREŠKE:\n- ' + '\n- '.join(errors) if errors else '✅ WebKit: telefon bez table u redu')
sys.exit(1 if errors else 0)
