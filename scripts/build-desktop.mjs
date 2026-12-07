#!/usr/bin/env node
/**
 * Builds the Windows app (an installer .exe and a portable .exe) from the web build.
 *
 *   npm run build:desktop            # the live server, from .env.production
 *   npm run build:desktop -- --demo  # a demo-mode build, with no server
 *
 * The finished files are in desktop/release/. Run it on Windows, or let GitHub build it
 * (.github/workflows/desktop.yml). See docs/DESKTOP.md.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESKTOP = path.join(ROOT, 'desktop');
const demo = process.argv.includes('--demo');
const run = (cmd, cwd = ROOT, env = {}) => execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });

// The server's address and key are built into the app, as for the phone apps. Expo reads them
// from these files (the first that sets a value wins), unless the environment sets them.
function readEnvFile(name) {
  const file = path.join(ROOT, name);
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l))
      .filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^(['"])(.*)\1$/, '$2')]),
  );
}
const env = { ...readEnvFile('.env'), ...readEnvFile('.env.production'), ...readEnvFile('.env.local'), ...readEnvFile('.env.production.local'), ...process.env };
const live = !demo && !!(env.EXPO_PUBLIC_SUPABASE_URL && env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
if (!live && !demo) {
  console.error(
    '\nThe server isn’t set: EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are empty.\n' +
      'Put them in .env.production (see .env.example), or run `npm run build:desktop -- --demo` for a demo build.\n',
  );
  process.exit(1);
}
console.log(live ? `Server: ${env.EXPO_PUBLIC_SUPABASE_URL}` : 'Demo mode (no server).');

// 1. The web build.
const out = path.join(DESKTOP, 'app');
fs.rmSync(out, { recursive: true, force: true });
// Empty values override the files, so --demo builds without a server.
run(`npx expo export --platform web --output-dir "${out}" --clear`, ROOT, demo ? { EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_ANON_KEY: '' } : {});

// 2. What the window needs to know: where library books and the website's sermons come from.
const churchConfig = fs.readFileSync(path.join(ROOT, 'src', 'church.config.ts'), 'utf8');
const contentBaseUrl = env.EXPO_PUBLIC_CONTENT_BASE_URL || /content:\s*{[^}]*?baseUrl:\s*'([^']*)'/s.exec(churchConfig)?.[1] || '';
const sermonsWebsiteUrl = /sermonsWebsite:\s*{[^}]*?url:\s*'([^']*)'/s.exec(churchConfig)?.[1] || '';
fs.writeFileSync(path.join(DESKTOP, 'app-config.json'), JSON.stringify({ contentBaseUrl, sermonsWebsiteUrl }, null, 2) + '\n');

// 3. Icon and version from the app.
fs.mkdirSync(path.join(DESKTOP, 'build'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'assets', 'images', 'icon.png'), path.join(DESKTOP, 'build', 'icon.png'));
fs.copyFileSync(path.join(ROOT, 'assets', 'images', 'icon.png'), path.join(DESKTOP, 'tray.png'));
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
const pkgFile = path.join(DESKTOP, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
if (pkg.version !== appJson.expo.version) {
  pkg.version = appJson.expo.version;
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
}

// 4. Package it.
if (!fs.existsSync(path.join(DESKTOP, 'node_modules', 'electron-builder'))) run('npm ci', DESKTOP);
// Windows builds the installer and the portable .exe. Elsewhere that needs Wine; without it
// you get a zip of the app folder (unzip it and run "Grace Covenant.exe").
const hasWine = (() => {
  if (process.platform === 'win32') return true;
  try {
    execSync('wine --version', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
if (hasWine) run('npx electron-builder --win --publish never', DESKTOP);
else {
  console.warn('No Wine here: building a zip instead of the installer. Build on Windows (or with GitHub Actions, see docs/DESKTOP.md) for the installer.');
  run('npx electron-builder --win zip --publish never -c.win.signAndEditExecutable=false', DESKTOP);
}

const files = fs.readdirSync(path.join(DESKTOP, 'release')).filter((f) => /\.(exe|zip)$/.test(f));
console.log(`\nDone:\n${files.map((f) => `  desktop/release/${f}`).join('\n')}\n`);
