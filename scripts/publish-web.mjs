#!/usr/bin/env node
/**
 * Publish the web version of the app on the church website, at https://gracecovenant-church.com/webapp/
 * (for iPhone users until the App Store, and anyone on a computer without the Windows app).
 *
 *   npm run web:publish            # builds into .content-publish/webapp/ and uploads what's new
 *   npm run web:publish -- --dry-run
 *   npm run web:publish -- --upload-only   # upload the last build again, without rebuilding
 *   npm run web:publish -- --upload-only --only index.html,.htaccess   # just these files, no checks of the rest
 *
 * It builds with the church's live server (.env.production) and the folder as the app's base path,
 * then uploads with Hostinger's file-upload link, like `npm run content:publish`:
 *   HOSTINGER_UPLOAD_URL=… HOSTINGER_AUTH_KEY=… HOSTINGER_REST_AUTH_KEY=… npm run web:publish
 * Without those, it only builds (upload the folder to public_html/webapp/ with the File Manager).
 *
 * The bundles' names carry a hash, so only new ones are uploaded; index.html and .htaccess always are.
 * Sign-in with Google or Microsoft needs https://gracecovenant-church.com/webapp/auth-callback in the
 * server's ADDITIONAL_REDIRECT_URLS (docs/SIGN_IN_PROVIDERS.md).
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FOLDER = 'webapp';
const SITE = 'https://gracecovenant-church.com';
const OUT = path.join(ROOT, '.content-publish', FOLDER);
const DRY = process.argv.includes('--dry-run');
const BUILD = !process.argv.includes('--upload-only');
// After a run cut short by the host's rate limit: upload only these (checking the whole site again
// is ~500 requests, which is what the limit counts).
const ONLY = (() => {
  const i = process.argv.indexOf('--only');
  return i > 0 ? process.argv[i + 1].split(',').map((f) => f.trim()).filter(Boolean) : null;
})();

// ── Build, with the folder as the base path (set only for this export) ──
const appJson = path.join(ROOT, 'app.json');
const original = fs.readFileSync(appJson, 'utf8');
if (BUILD) try {
  const cfg = JSON.parse(original);
  cfg.expo.experiments = { ...cfg.expo.experiments, baseUrl: `/${FOLDER}` };
  fs.writeFileSync(appJson, JSON.stringify(cfg, null, 2) + '\n');
  fs.rmSync(OUT, { recursive: true, force: true });
  execSync(`npx expo export --platform web --output-dir "${OUT}" --clear`, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } });
} finally {
  fs.writeFileSync(appJson, original);
}
if (!fs.existsSync(path.join(OUT, 'index.html'))) throw new Error('Nothing built yet: run without --upload-only.');

// Every path in the app opens index.html (the app finds its own page); files are cached for good
// except the page itself, so a new version shows on the next visit.
fs.writeFileSync(
  path.join(OUT, '.htaccess'),
  [
    'Options -Indexes',
    'DirectoryIndex index.html',
    '<IfModule mod_rewrite.c>',
    '  RewriteEngine On',
    `  RewriteBase /${FOLDER}/`,
    '  RewriteCond %{REQUEST_FILENAME} !-f',
    '  RewriteCond %{REQUEST_FILENAME} !-d',
    // A missing script or picture is a real 404, not the app's page in its place.
    `  RewriteCond %{REQUEST_URI} !^/${FOLDER}/(_expo|assets)/`,
    `  RewriteRule . /${FOLDER}/index.html [L]`,
    '</IfModule>',
    '<IfModule mod_headers.c>',
    '  <FilesMatch "\\.(js|css|png|jpg|ttf|otf|woff2?|ico|svg|mp3|m4a)$">',
    '    Header set Cache-Control "public, max-age=31536000, immutable"',
    '  </FilesMatch>',
    '  <FilesMatch "\\.(html|json)$">',
    '    Header set Cache-Control "no-cache"',
    '  </FilesMatch>',
    '</IfModule>',
    '',
  ].join('\n'),
);

const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else files.push(path.relative(OUT, p).split(path.sep).join('/'));
  }
};
walk(OUT);
const bytes = files.reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`Built ${files.length} files (${(bytes / 1e6).toFixed(1)} MB) in ${path.relative(ROOT, OUT)}/`);

const UPLOAD = process.env.HOSTINGER_UPLOAD_URL?.replace(/\/+$/, '');
const AUTH = process.env.HOSTINGER_AUTH_KEY;
const REST = process.env.HOSTINGER_REST_AUTH_KEY;
if (!UPLOAD || !AUTH || !REST) {
  console.log(`No upload link set: upload ${path.relative(ROOT, OUT)}/ to public_html/${FOLDER}/ yourself, or see the header of this script.`);
  process.exit(0);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Hostinger answers 429 when asked too much too fast: wait as long as it says (or longer each time). */
const pause = (res, tries) => sleep(Math.max(Number(res.headers.get('retry-after')) * 1000 || 0, 15000 * tries));

const always = (rel) => rel === 'index.html' || rel === '.htaccess' || rel.endsWith('.json') || !/[.-][0-9a-f]{8,}\./.test(rel);
// On the site: really there, not the app's page answering in its place (as it did for a missing file
// before the .htaccess above). A one-byte request also gives the size for scripts to compare.
const published = async (rel) => {
  try {
    let r;
    for (let tries = 1; ; tries++) {
      r = await fetch(`${SITE}/${FOLDER}/${rel}`, { headers: { Range: 'bytes=0-0', 'Accept-Encoding': 'identity' } });
      await r.arrayBuffer();
      if (r.status !== 429 || tries >= 6) break;
      await pause(r, tries);
    }
    if (!r.ok || (/text\/html/.test(r.headers.get('content-type') ?? '') && !rel.endsWith('.html'))) return false;
    const total = Number(r.headers.get('content-range')?.split('/')[1]);
    return !rel.endsWith('.js') || !total || total === fs.statSync(path.join(OUT, rel)).size;
  } catch {
    return false;
  }
};
const headers = { 'X-Auth': AUTH, 'X-Auth-Rest': REST, 'Tus-Resumable': '1.0.0' };
class TooFast extends Error {}
async function upload(rel) {
  const data = fs.readFileSync(path.join(OUT, rel));
  const url = `${UPLOAD}/${FOLDER}/${rel}?override=true`;
  const make = await fetch(url, { method: 'POST', headers: { ...headers, 'Upload-Length': String(data.length), 'Upload-Offset': '0' } });
  if (make.status === 429) {
    await make.text();
    throw Object.assign(new TooFast(`${rel}: create failed (429, too many requests)`), { res: make });
  }
  if (make.status !== 201) throw new Error(`${rel}: create failed (${make.status} ${await make.text()})`);
  const put = await fetch(url, { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/offset+octet-stream', 'Upload-Offset': '0' }, body: data });
  if (put.status !== 204) throw new Error(`${rel}: upload failed (${put.status} ${await put.text()})`);
}

const todo = [];
if (ONLY) {
  for (const rel of ONLY) if (!files.includes(rel)) throw new Error(`${rel} isn't in the build.`);
  todo.push(...ONLY);
} else for (const rel of files) if (always(rel) || !(await published(rel))) todo.push(rel);
// The page last, so it never points at bundles that aren't there yet.
todo.sort((a, b) => (a === 'index.html') - (b === 'index.html'));
console.log(`${todo.length} file(s) to upload${DRY ? ' (dry run)' : ''}.`);
if (DRY) process.exit(0);
let done = 0;
for (const rel of todo) {
  for (let tries = 1; ; tries++) {
    try {
      await upload(rel);
      break;
    } catch (e) {
      if (e instanceof TooFast && tries < 8) {
        console.log(`  the host asks to slow down: waiting (${rel})`);
        await pause(e.res, tries);
        continue;
      }
      if (tries >= 3) throw e;
      await sleep(2000 * tries);
    }
  }
  if (++done % 25 === 0 || done === todo.length) console.log(`  uploaded ${done}/${todo.length}`);
}
// Check the site has every file, as built.
const wrong = [];
for (const rel of ONLY ?? files) if (rel !== '.htaccess' && !(await published(rel))) wrong.push(rel);
if (wrong.length) throw new Error(`${wrong.length} file(s) not on the site as built, e.g. ${wrong.slice(0, 3).join(', ')}`);
console.log(`Done, and checked: ${SITE}/${FOLDER}/`);
