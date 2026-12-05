# Proba table na telefonu u WebKit-u — istom motoru koji koriste Safari i iPhone aplikacija.
# Playwright ovde ima samo Chromium, a tabla se baš u WebKit-u ranije merila pogrešno (sitan sadržaj,
# ogroman prazan prostor), pa se isti tok kao u tests/board-fit.cjs pušta i kroz WebKitGTK:
# online soba bez TV-a, dva igrača, „Najbliži“ pa „Bomba“.
#   • dok se odgovara tabla je sakrivena, a dugmad 📺 i ⏭ ne stoje preko teksta;
#   • otvorena tabla, tačan odgovor, između igara i kraj runde: ništa odsečeno, najviše 45 % ekrana,
#     bez praznog prostora; medalja je ispod table.
# Priprema (jednom):  apt-get install -y gir1.2-webkit2-4.1 gir1.2-gtk-3.0 python3-gi python3-gi-cairo xvfb
# Pokretanje:
#   WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 \
#     xvfb-run -a python3 tests/webkit-board.py http://localhost:4180 <folder-za-slike> [390x844] [igre,redom]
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

BOARD = r'''
  const frame = document.querySelector('iframe.board'); const wrap = document.querySelector('.board-wrap');
  if (!frame) return { none: true };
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
  return { hidden: document.body.classList.contains('board-hidden'), wrapH: Math.round(wr.height), contentH: Math.round(bottom - top), cut, scale: +scale.toFixed(3), bottom: Math.round(wr.bottom), transform: frame.style.transform, key: root.querySelector('.stage')?.dataset.key, anims: (doc.getAnimations ? doc.getAnimations().length : -1) };
'''
OVER = r'''
  const hit = (a, r) => a.left < r.right - 1 && a.right > r.left + 1 && a.top < r.bottom - 1 && a.bottom > r.top + 1;
  const bars = [...document.querySelectorAll('.board-toggle, .skip-btn')].map((el) => el.getBoundingClientRect());
  const bad = []; const range = document.createRange();
  const walker = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim() || n.parentElement.closest('.board-toggle, .skip-btn, [aria-hidden="true"]')) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width && r.height && bars.some((a) => hit(a, r))) bad.push(n.nodeValue.trim().slice(0, 30));
  }
  return bad;
'''
errors = []
def check(what, i):
    print(f"{what}: {json.dumps(i, ensure_ascii=False)}")
    if i.get('none'): errors.append(f'{what}: nema table'); return
    if i['hidden']: errors.append(f'{what}: tabla nije vidljiva')
    if i['cut']: errors.append(f"{what}: odsečen tekst: {sorted(set(i['cut']))}")
    if i['wrapH'] > H * 0.45 + 8: errors.append(f"{what}: tabla viša od 45 % ({i['wrapH']}px)")
    if i['wrapH'] - i['contentH'] > 110: errors.append(f"{what}: {i['wrapH'] - i['contentH']}px praznog prostora")

CLICK = lambda sel: f"const el = document.querySelector('{sel}'); if (!el) return false; el.click(); return true;"
STEP = lambda rx: f"/{rx}/.test(document.querySelector('iframe.board')?.contentDocument?.querySelector('.stage')?.dataset.key ?? '')"

c = make(); p = make()
print('UA:', js(c, 'return navigator.userAgent;'))
load(c, f'{B}/?online&local&twist=off&speed=0.4&order={ORDER}')
wait_for(c, "document.querySelector('input[name=name]')", 30)
js(c, "const i = document.querySelector('input[name=name]'); i.focus(); i.value = 'Đorđe'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('button[type=submit]').click();")
wait_for(c, "document.querySelector('.invite-code')", 30, 'soba')
code = js(c, "return document.querySelector('.invite-code').innerText.trim();")
print('soba', code)
load(p, f'{B}/?room={code}&local')
wait_for(p, "document.querySelector('input[name=name]')", 30)
js(p, "const i = document.querySelector('input[name=name]'); i.focus(); i.value = 'Lile'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('button[type=submit]').click();")
wait_for(p, "document.querySelector('.center-card')", 30, 'ulazak')
spin(500)
js(c, CLICK('[data-action=start]'))
for v in (c, p):
    wait_for(v, "document.querySelector('[data-action=ready]')", 30, 'pravila'); spin(300); shot(v, '0-pravila' if v is c else '0-pravila-p'); js(v, CLICK('[data-action=ready]'))

wait_for(c, "document.querySelector('#app input')", 40, 'pitanje'); spin(700)
print('klase:', js(c, 'return document.body.className;'), '| preko:', js(c, OVER))
shot(c, '1-pitanje')
js(c, CLICK('.board-toggle')); spin(800)
check('otvorena tabla', js(c, BOARD)); print('preko:', js(c, OVER)); shot(c, '2-tabla-otvorena')

wait_for(c, STEP(':reveal$'), 90, 'odgovor'); spin(1000)
check('tačan odgovor', js(c, BOARD)); shot(c, '3-odgovor')
spin(1500); shot(c, '3b-odgovor-kasnije'); check('tačan odgovor +1,5 s', js(c, BOARD))

wait_for(c, "document.querySelector('.final-phone [data-action=next]')", 300, 'između igara'); spin(1500)
fin = js(c, BOARD); check('između igara', fin)
medal = js(c, "return Math.round(document.querySelector('.final-phone > .huge').getBoundingClientRect().top);")
if medal < fin.get('bottom', 0): errors.append(f'medalja pod tablom ({medal} < {fin["bottom"]})')
shot(c, '4-izmedju-igara')

js(c, CLICK('[data-action=next]'))
for v in (c, p):
    wait_for(v, "document.querySelector('[data-action=ready]')", 40, 'pravila 2'); spin(300); js(v, CLICK('[data-action=ready]'))
wait_for(c, "document.body.classList.contains('has-bar')", 40, 'igra 2'); spin(600)
print('klase:', js(c, 'return document.body.className;'), '| preko:', js(c, OVER))
shot(c, '5-sledeca-igra')
wait_for(c, STEP(':(boom|result|reveal|pop|splash|winner)$') + " && !document.body.classList.contains('board-hidden')", 180, 'rezultat 2'); spin(1000)
check('rezultat druge igre', js(c, BOARD)); shot(c, '6-rezultat-2')

print('GREŠKE:\n- ' + '\n- '.join(errors) if errors else '✅ WebKit: tabla na telefonu u redu')
sys.exit(1 if errors else 0)
