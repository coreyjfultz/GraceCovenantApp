// A pretend VBoxManage for server-watch.test.cjs: one VM, kept in fake-vm.json beside VBOX_FAKE.
const fs = require('fs');
const file = process.env.VBOX_FAKE;
const vm = JSON.parse(fs.readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
vm.calls.push(args.join(' '));
const save = () => fs.writeFileSync(file, JSON.stringify(vm));
const fail = (m) => { save(); console.error('VBoxManage.exe: error: ' + m); process.exit(1); };
save();
if (args[0] === 'showvminfo') {
  if (args[1] !== vm.name) fail(`Could not find a registered machine named '${args[1]}'`);
  console.log(`name="${vm.name}"\nUUID="11111111-2222-3333-4444-555555555555"\nLogFldr="${vm.logs.replace(/\\/g, '\\\\')}"\nmacaddress1="080027ABCDEF"\nVMState="${vm.state}"\nVMStateChangeTime="2027-01-01T00:00:00"`);
} else if (args[0] === 'controlvm') {
  if (args[2] === 'screenshotpng') { if (vm.noScreen) fail('no screen'); fs.writeFileSync(args[3], 'png'); }
  if (args[2] === 'acpipowerbutton' && vm.alive) vm.state = 'poweroff';
  if (args[2] === 'poweroff') { if (vm.stuck) fail('stuck'); vm.state = 'poweroff'; }
  if (args[2] === 'resume') vm.state = 'running';
} else if (args[0] === 'startvm') {
  if (vm.startFails-- > 0) fail('The machine is already locked by a session');
  vm.state = 'running';
}
save();
