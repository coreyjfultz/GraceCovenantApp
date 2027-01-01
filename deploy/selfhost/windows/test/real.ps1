# Tries server-watch.ps1 with the real VirtualBox and Task Scheduler, on a GitHub test machine only: it makes a
# ChurchAppAdmin account with an empty VM (nothing to boot, so it ignores the power button like a frozen one).
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Only for a GitHub test machine.' }
$vbox = 'C:\Program Files\Oracle\VirtualBox\VBoxManage.exe'
$watch = Join-Path $PSScriptRoot '..\server-watch.ps1'
$password = 'Aa1!' + [guid]::NewGuid().ToString('N').Substring(0, 16)
$secure = ConvertTo-SecureString $password -AsPlainText -Force
New-LocalUser ChurchAppAdmin -Password $secure | Out-Null
Add-LocalGroupMember Administrators ChurchAppAdmin
$who = New-Object Management.Automation.PSCredential "$env:COMPUTERNAME\ChurchAppAdmin", $secure
New-Item -ItemType Directory -Force C:\VMs, C:\try | Out-Null

# Runs something as ChurchAppAdmin, in the background, and gives back what it printed.
function Invoke-AsOwner([string]$code) {
  Set-Content C:\try\do.ps1 "& { $code } *>&1 | Out-File C:\try\out.txt -Encoding ascii; Set-Content C:\try\done.txt x"
  Remove-Item C:\try\done.txt, C:\try\out.txt -ErrorAction SilentlyContinue
  $a = New-ScheduledTaskAction -Execute powershell.exe -Argument '-NoProfile -ExecutionPolicy Bypass -File C:\try\do.ps1'
  Register-ScheduledTask -TaskName try -Action $a -User $who.UserName -Password $password -RunLevel Highest -Force | Out-Null
  Start-ScheduledTask try
  for ($i = 0; $i -lt 90 -and -not (Test-Path C:\try\done.txt); $i++) { Start-Sleep 1 }
  if (Test-Path C:\try\out.txt) { Get-Content C:\try\out.txt -Raw }
}
Invoke-AsOwner "& '$vbox' --version; & '$vbox' createvm --name 'Church App Server' --ostype Ubuntu_64 --basefolder C:\VMs --register; & '$vbox' modifyvm 'Church App Server' --memory 256 --vram 16 --nic1 none; & '$vbox' startvm 'Church App Server' --type headless; & '$vbox' list runningvms"

Write-Host '--- Install, with an app address that never answers'
& $watch -Install -Credential $who -Url http://127.0.0.1:9/ -Address 192.0.2.1
if (-not (Get-Process VBoxHeadless -ErrorAction SilentlyContinue)) {
  # GitHub's Windows machines may not be able to run a VM inside themselves. real-linux.sh tries the restart.
  Get-ChildItem 'C:\VMs\Church App Server\Logs\VBox.log' | Select-String 'NEM|HM:|WHv' | Select-Object -Last 25 | ForEach-Object Line
  $seen = Get-Content C:\VMs\watch\status.txt -Raw
  & $watch -Remove
  if ($seen -notmatch 'The VM is off') { throw "It couldn't see the VM: $seen" }
  Write-Host '::warning::VirtualBox could not run a VM here. Checked only: setting it up, its background task, and seeing the VM from the other account.'
  exit 0
}
$before = Get-Process VBoxHeadless | Select-Object -First 1 -ExpandProperty Id
Write-Host "VM process before: $before"

Write-Host '--- As if it had been down for 11 minutes'
$now = [int64]((Get-Date).ToUniversalTime() - [datetime]'1970-01-01').TotalSeconds
@{ failing = $now - 700; fails = 5; checked = $now; address = '192.0.2.1'; looked = $now; restarts = @(); told = '' } | ConvertTo-Json | Set-Content C:\VMs\watch\state.json
Start-ScheduledTask 'Church app server watch'
for ($i = 0; $i -lt 100 -and -not ((Get-Content C:\VMs\watch\log.txt -ErrorAction SilentlyContinue) -match 'started again|would NOT'); $i++) { Start-Sleep 3 }
Start-Sleep 20
Get-Content C:\VMs\watch\log.txt, C:\VMs\watch\status.txt
Get-ChildItem C:\VMs\watch -Recurse -File | Format-Table Length, FullName -AutoSize | Out-String -Width 200
Get-Content C:\VMs\watch\*\notes.txt

$after = Get-Process VBoxHeadless -IncludeUserName | Select-Object -First 1
$after | Format-Table Id, UserName, SessionId, StartTime
$running = Invoke-AsOwner "& '$vbox' list runningvms"
$wrong = @()
if (-not (Select-String 'FROZEN' C:\VMs\watch\log.txt -Quiet)) { $wrong += 'it was not taken for frozen' }
if (-not (Select-String 'started again' C:\VMs\watch\log.txt -Quiet)) { $wrong += 'it was not started again' }
if (-not $after -or $after.Id -eq $before) { $wrong += 'the VM process is the old one, or missing' }
if ($running -notmatch 'Church App Server') { $wrong += 'the VM is not running' }
foreach ($f in 'screen.png', 'VBox.log', 'vm.txt', 'notes.txt', 'windows-events.txt') { if (-not (Get-ChildItem C:\VMs\watch -Recurse -Filter $f | Where-Object Length)) { $wrong += "no $f" } }

& $watch -Remove
if (Get-ScheduledTask 'Church app server watch' -ErrorAction SilentlyContinue) { $wrong += 'the task is still there' }
if ($wrong) { throw ($wrong -join '; ') }
Write-Host 'All good.'
