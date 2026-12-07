// Pravi sajt za objavu (GitHub Pages): node scripts/build-web.cjs <izlazni-folder> [verzija]
//
// Umesto ~85 malih fajlova (svaki modul posebno) telefon skida 2 sažeta fajla:
//   js/app-<otisak>.js   — sav kod igre + Firebase, jedan fajl, umanjen
//   css/app-<otisak>.css — svi stilovi, jedan fajl, umanjen
// Otisak (hash) se menja samo kad se sadržaj promeni, pa ih service worker (sw.js) čuva zauvek
// i drugi put se igra otvara bez čekanja mreže.
// Sajt dobija i zaštitni sloj (Content-Security-Policy): browser izvršava samo naš kod.
//
// Aplikacija (app/copy-web.cjs) i probe koriste izvorne fajlove — ova skripta je samo za sajt.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const out = path.resolve(process.argv[2] || '_site');
const version = (process.argv[3] || Date.now().toString(36)).slice(0, 12);
const ESBUILD = 'esbuild@0.28.2';

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
// Izvorni fajlovi ostaju na sajtu: stranica otvorena pre objave (stari kod) može još da ih traži.
for (const f of ['index.html', 'privacy.html', 'stats.html', 'manifest.webmanifest', 'sw.js', 'icons', 'css', 'js', 'vendor', '.well-known']) {
  fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
}

const esbuild = (args, input) => execFileSync('npx', ['--yes', ESBUILD, ...args], { cwd: root, input, maxBuffer: 64 << 20 });
const hashed = (dir, name, ext, data) => {
  const file = `${dir}/${name}-${crypto.createHash('sha256').update(data).digest('hex').slice(0, 10)}.${ext}`;
  fs.writeFileSync(path.join(out, file), data);
  return file;
};

// JS: jedan fajl (i Firebase u njemu — bez dodatnih delova koji bi posle objave mogli da nestanu).
const js = esbuild(['js/main.js', '--bundle', '--format=esm', '--minify', '--target=es2020,safari15', '--legal-comments=none', '--log-level=warning']);
const jsFile = hashed('js', 'app', 'js', js);

// CSS: istim redom kao u index.html.
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const links = [...html.matchAll(/^\s*<link rel="stylesheet" href="(css\/[^"]+)">\n/gm)];
if (!links.length) throw new Error('index.html: nema stilova');
const css = esbuild(['--loader=css', '--minify', '--log-level=warning'], links.map((m) => fs.readFileSync(path.join(root, m[1]), 'utf8')).join('\n'));
const cssFile = hashed('css', 'app', 'css', css);

// Zaštitni sloj: skripte samo sa našeg sajta (i Firebase-ova rezervna veza), bez ubačenog koda.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://*.firebasedatabase.app https://*.firebaseio.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.googleapis.com https://*.firebasedatabase.app wss://*.firebasedatabase.app https://*.firebaseio.com wss://*.firebaseio.com https://turn.ludnica.app",
  "frame-src 'self' https://*.firebaseapp.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

html = html
  .replace(links.map((m) => m[0]).join(''), `  <link rel="stylesheet" href="${cssFile}">\n`)
  .replace('<script type="module" src="js/main.js"></script>', `<script type="module" src="${jsFile}"></script>`)
  .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="${CSP}">`);
if (!html.includes(jsFile) || !html.includes(cssFile) || !html.includes('Content-Security-Policy')) throw new Error('index.html: zamena nije uspela');
fs.writeFileSync(path.join(out, 'index.html'), html);

// Service worker: nova verzija pri svakoj objavi (stari keš se briše).
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
if (!sw.includes("'ludnica-v2'")) throw new Error('sw.js: nema imena keša');
fs.writeFileSync(path.join(out, 'sw.js'), sw.replace("'ludnica-v2'", `'ludnica-${version}'`));

const kb = (b) => `${Math.round(b.length / 1024)} KB`;
console.log(`sajt spreman u ${out}: ${jsFile} (${kb(js)}), ${cssFile} (${kb(css)}), verzija ${version}`);
