#!/usr/bin/env bash
# Tries server-watch.ps1's restart with the real VirtualBox and real VMs, on a GitHub Linux test machine only
# (its Windows machines can't run a VM). Two VMs: one with nothing to boot, which ignores the power button as a
# frozen one would, and one running Alpine Linux, which shuts down when asked.
set -euo pipefail
[ -n "${GITHUB_ACTIONS:-}" ] || { echo 'Only for a GitHub test machine.'; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "linux-headers-$(uname -r)" virtualbox virtualbox-dkms > /tmp/apt.log 2>&1 || { tail -40 /tmp/apt.log; exit 1; }
sudo modprobe -r kvm_intel kvm_amd kvm 2>/dev/null || true
sudo modprobe vboxdrv; sudo chmod 666 /dev/vboxdrv
VBoxManage --version
iso=$(curl -fsS https://dl-cdn.alpinelinux.org/alpine/latest-stable/releases/x86_64/latest-releases.yaml | grep -o 'alpine-virt-[0-9.]*-x86_64.iso' | head -1)
curl -fsSo /tmp/alpine.iso "https://dl-cdn.alpinelinux.org/alpine/latest-stable/releases/x86_64/$iso"

try() { # name, word expected in the log, seconds to let it boot, something to type there
  local vm=$1 want=$2 folder="/tmp/watch $1" now before after
  VBoxManage startvm "$vm" --type headless
  sleep "$3"
  if [ -n "${4:-}" ]; then # sign in to Alpine and have it listen for the power button
    VBoxManage controlvm "$vm" keyboardputstring root; VBoxManage controlvm "$vm" keyboardputscancode 1c 9c; sleep 4
    VBoxManage controlvm "$vm" keyboardputstring "$4"; VBoxManage controlvm "$vm" keyboardputscancode 1c 9c; sleep 4
  fi
  before=$(VBoxManage showvminfo "$vm" --machinereadable | grep VMStateChangeTime)
  mkdir -p "$folder"; now=$(date +%s)
  echo "{\"failing\":$((now - 700)),\"fails\":5,\"checked\":$now,\"address\":\"127.0.0.1\",\"looked\":$now,\"restarts\":[],\"told\":\"\"}" > "$folder/state.json"
  pwsh -NoProfile -File "$here/../server-watch.ps1" -VM "$vm" -Url http://127.0.0.1:9/ -Address 127.0.0.1 -Port 9 -Folder "$folder" -VBoxManage "$(command -v VBoxManage)" -ShutdownSeconds 40
  cat "$folder/log.txt"; ls -l "$folder"/*/
  after=$(VBoxManage showvminfo "$vm" --machinereadable | grep VMStateChangeTime)
  grep -q "$want" "$folder/log.txt"; grep -q 'started again' "$folder/log.txt"
  [ "$before" != "$after" ]; VBoxManage list runningvms | grep -q "\"$vm\""
  file "$folder"/*/screen.png | grep -q 'PNG image'; [ -s "$(ls -d "$folder"/*/)VBox.log" ]
  VBoxManage controlvm "$vm" poweroff
  echo "ok: $vm"
}
for vm in 'Frozen server' 'Healthy server'; do
  VBoxManage createvm --name "$vm" --ostype Linux26_64 --register > /dev/null
  VBoxManage modifyvm "$vm" --memory 512 --vram 16 --acpi on --ioapic on
done
VBoxManage storagectl 'Healthy server' --name IDE --add ide
VBoxManage storageattach 'Healthy server' --storagectl IDE --port 0 --device 0 --type dvddrive --medium /tmp/alpine.iso
try 'Frozen server' FROZEN 10
try 'Healthy server' ALIVE 60 'modprobe button; modprobe evdev; rc-service acpid restart || acpid'
echo 'All good.'
