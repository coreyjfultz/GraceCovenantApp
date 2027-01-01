// Tests server-watch.ps1 with a pretend app, server and VirtualBox:
//   node deploy/selfhost/windows/test/server-watch.test.cjs [powershell|pwsh|a path]
const { spawn } = require('child_process');
const fs = require('fs'), http = require('http'), net = require('net'), os = require('os'), path = require('path');
const shell = process.argv[2] || (process.platform === 'win32' ? 'powershell' : 'pwsh');
const script = path.join(__dirname, '..', 'server-watch.ps1');
const now = () => Math.floor(Date.now() / 1000);
let bad = 0;

async function scene(name, set, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watch ')), file = path.join(dir, 'fake-vm.json'), folder = path.join(dir, 'watch');
  const o = { app: 401, internet: 200, ssh: true, vm: {}, state: {}, runs: 1, ...set };
  fs.mkdirSync(path.join(dir, 'Logs')); fs.mkdirSync(folder); fs.writeFileSync(path.join(dir, 'Logs', 'VBox.log'), 'log');
  fs.writeFileSync(file, JSON.stringify({ name: 'Church App Server', state: 'running', logs: path.join(dir, 'Logs'), calls: [], startFails: 0, ...o.vm }));
  const win = process.platform === 'win32', vbox = path.join(dir, win ? 'VBoxManage.cmd' : 'VBoxManage');
  const fake = path.join(__dirname, 'fake-vbox.cjs');
  fs.writeFileSync(vbox, win ? `@"${process.execPath}" "${fake}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${fake}" "$@"\n`, { mode: 0o755 });
  const web = http.createServer((q, r) => { const s = q.url === '/app' ? o.app : o.internet; if (!s) return q.socket.destroy(); r.writeHead(s); r.end('x'); });
  const ssh = net.createServer((c) => { c.on('error', () => {}); if (o.ssh === true) c.end('SSH-2.0-OpenSSH_9.6\r\n'); });
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); await new Promise((r) => ssh.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${web.address().port}`, port = ssh.address().port;
  if (!o.ssh) await new Promise((r) => ssh.close(r));
  if (o.state) fs.writeFileSync(path.join(folder, 'state.json'), JSON.stringify({ failing: 0, fails: 0, checked: -120, address: '127.0.0.1', looked: -120, restarts: [], told: '', ...o.state }, (k, v) => (typeof v === 'number' && v < 0 ? now() + v : v)));
  let out = '';
  for (let i = 0; i < o.runs; i++) await new Promise((done) => {
    const p = spawn(shell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Url', base + '/app', '-Internet', base + '/net', '-Address', '127.0.0.1', '-Port', port, '-Folder', folder, '-VBoxManage', vbox, '-ShutdownSeconds', '4'], { env: { ...process.env, VBOX_FAKE: file } });
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('close', (code) => { if (code) out += ` exit ${code}`; done(); });
  });
  web.close(); if (o.ssh) ssh.close();
  const read = (f) => { try { return fs.readFileSync(path.join(folder, f), 'utf8'); } catch { return ''; } };
  const vm = JSON.parse(fs.readFileSync(file, 'utf8')), saved = fs.readdirSync(folder, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const r = { log: read('log.txt'), status: read('status.txt'), state: JSON.parse(read('state.json') || '{}'), vm, saved, files: saved[0] ? fs.readdirSync(path.join(folder, saved[0])) : [], did: vm.calls.filter((c) => !c.startsWith('showvminfo')).map((c) => c.replace(/Church App Server ?/, '').split(' ').slice(0, 2).join(' ')) };
  const wrong = Object.entries(check).filter(([, f]) => { try { return !f(r); } catch { return true; } }).map(([k]) => k);
  if (out.trim()) wrong.push('it printed: ' + out.trim().slice(0, 600));
  console.log(wrong.length ? 'FAIL' : 'ok  ', name);
  if (wrong.length) { bad++; console.log('     ', wrong.join('; '), '\n', JSON.stringify(r, null, 1)); }
  fs.rmSync(dir, { recursive: true, force: true });
}
const down = { app: 530, ssh: false }, tenMinutes = { failing: -700, fails: 5 }; // times: seconds from when the scene starts
const untouched = { 'the VM was touched': (r) => r.did.length === 0 && !r.saved.length };
const off = (r) => r.did.includes('controlvm poweroff'), started = (r) => r.did.includes('startvm --type') && r.vm.state === 'running';

const scenes = [
  ['all well', { state: null }, { ...untouched, status: (r) => /The app answers\. VM: running\. On the church network: 127/.test(r.status), logged: (r) => /server is at 127/.test(r.log) }],
  ['all well twice: one line in the log', { runs: 2 }, { ...untouched, once: (r) => r.log.trim().split('\n').length === 1 }],
  ["the account can't see the VM", { vm: { name: 'Another' } }, { ...untouched, said: (r) => /PROBLEM/.test(r.status) && /Could not find/.test(r.log) }],
  ['just gone down', down, { ...untouched, counted: (r) => r.state.fails === 1 && r.state.failing > now() - 90 }],
  ['down 10 minutes, frozen', { ...down, state: tenMinutes }, { frozen: (r) => /FROZEN/.test(r.log) && off(r) && started(r), picture: (r) => r.did[0] === 'controlvm screenshotpng' && ['screen.png', 'VBox.log', 'notes.txt', 'vm.txt'].every((f) => r.files.includes(f)), counted: (r) => r.state.restarts.length === 1 && r.state.fails === 0 }],
  ['down 10 minutes, nothing answers at all', { ...down, app: 0, state: tenMinutes }, { started }],
  ['down 10 minutes, only the network gone', { ...down, state: tenMinutes, vm: { alive: true } }, { alive: (r) => /ALIVE/.test(r.log) && !off(r) && started(r) }],
  ['down 10 minutes, accepts connections but never answers', { app: 530, ssh: 'mute', state: tenMinutes }, { started }],
  ['down 10 minutes, no picture to be had', { ...down, state: tenMinutes, vm: { noScreen: true } }, { started }],
  ['down 10 minutes, slow to start', { ...down, state: tenMinutes, vm: { startFails: 2 } }, { started }],
  ['crashed (aborted)', { ...down, state: tenMinutes, vm: { state: 'aborted' } }, { 'started only': (r) => !off(r) && started(r) }],
  ['paused', { ...down, state: tenMinutes, vm: { state: 'paused' } }, { resumed: (r) => r.vm.state === 'running' && !off(r) && /paused/.test(r.log) }],
  ['shut down by someone', { ...down, state: tenMinutes, vm: { state: 'poweroff' } }, { ...untouched, said: (r) => /left off/.test(r.log) }],
  ['no internet', { ...down, internet: 0, state: tenMinutes }, { ...untouched, reset: (r) => r.state.fails === 0 }],
  ['app down but the server answers (a backup, say)', { app: 503, state: { failing: -7200, fails: 60 } }, { ...untouched, said: (r) => /Ubuntu is alive/.test(r.log) }],
  ['never seen on the church network: waits', { ...down, state: { ...tenMinutes, address: '' } }, untouched],
  ['never seen on the church network: an hour', { ...down, state: { fails: 31, failing: -3700, address: '' } }, { started }],
  ['restarted 20 minutes ago', { ...down, state: { ...tenMinutes, restarts: [-1200] } }, untouched],
  ['restarted 3 times today', { ...down, state: { ...tenMinutes, restarts: [-20000, -10000, -5000] } }, { ...untouched, said: (r) => /Someone needs to look/.test(r.log) }],
  ['restarted 3 times, one of them yesterday', { ...down, state: { ...tenMinutes, restarts: [-90000, -10000, -5000] } }, { started, kept: (r) => r.state.restarts.length === 3 }],
  ['the computer has been asleep', { ...down, state: { ...tenMinutes, checked: -5000 } }, { ...untouched, again: (r) => r.state.fails === 1 }],
  ['back again', { state: tenMinutes }, { ...untouched, said: (r) => /answers again, 1[12] minutes/.test(r.log) && r.state.fails === 0 }],
];
(async () => {
  const queue = scenes.slice();
  await Promise.all([1, 2, 3, 4].map(async () => { for (let s; (s = queue.shift());) await scene(...s); }));
  console.log(bad ? `${bad} of ${scenes.length} FAILED` : `all ${scenes.length} passed`); process.exit(bad ? 1 : 0);
})();
