<#
Watches the church app server (a VirtualBox VM) from the Windows computer it runs on. If the VM stops
answering, this saves what it can for finding out why, then restarts the VM. docs/SELF_HOSTING.md, step 8.

  Set it up (PowerShell as Administrator):  powershell -ExecutionPolicy Bypass -File server-watch.ps1 -Install
  Take it off again:                        powershell -ExecutionPolicy Bypass -File server-watch.ps1 -Remove

Task Scheduler then runs it every 2 minutes, as the Windows account that owns the VM. It restarts the VM only
when all of these are true, and have been for 10 minutes:
  - the app doesn't answer through its web address;
  - the internet, and Cloudflare, can be reached from this computer (otherwise a restart wouldn't help);
  - the server doesn't answer on the church network either (if it does, Ubuntu is alive: its own health
    check, church-app-check, restarts whatever has stopped, and the weekly backup is left to finish).
A VM someone has shut down is left off. At most 3 restarts in 24 hours, 30 minutes apart.

Windows PowerShell 5.1, ASCII only (5.1 misreads anything else without a byte order mark).
#>
param(
  [switch]$Install,
  [switch]$Remove,
  [string]$VM = 'Church App Server',
  [string]$Account = 'ChurchAppAdmin',
  [string]$Url = 'https://app.gracecovenant-church.com/auth/v1/health',
  [string[]]$Internet = @('https://www.cloudflare.com/cdn-cgi/trace'),
  [string]$Address = '192.168.4.39',
  [int]$Port = 22,
  [string]$Folder = 'C:\VMs\watch',
  [string]$VBoxManage = '',
  [Management.Automation.PSCredential]$Credential,
  [int]$AfterMinutes = 10,
  [int]$ShutdownSeconds = 150
)
$ErrorActionPreference = 'Stop'
$TaskName = 'Church app server watch'
$Program = "$env:ProgramFiles\GraceCovenant"
if (-not $VBoxManage) {
  $base = if ($env:VBOX_MSI_INSTALL_PATH) { $env:VBOX_MSI_INSTALL_PATH } else { 'C:\Program Files\Oracle\VirtualBox\' }
  $VBoxManage = Join-Path $base 'VBoxManage.exe'
}

# ---- Setting up and taking off ------------------------------------------------------------------------

function Assert-Admin {
  $me = New-Object Security.Principal.WindowsPrincipal ([Security.Principal.WindowsIdentity]::GetCurrent())
  if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Open PowerShell with "Run as administrator", then run this again.'
  }
}

if ($Remove) {
  Assert-Admin
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Remove-Item (Join-Path $Program 'server-watch.ps1') -ErrorAction SilentlyContinue
  Write-Host "The watch is off. What it saved is still in $Folder."
  return
}

if ($Install) {
  Assert-Admin
  if (-not (Test-Path $VBoxManage)) { throw "VirtualBox isn't at $VBoxManage." }
  # Program Files, because the task runs as an administrator: anyone who can sign in can change files in C:\VMs.
  New-Item -ItemType Directory -Force $Program, $Folder | Out-Null
  $script = Join-Path $Program 'server-watch.ps1'
  if ($PSCommandPath -ne $script) { Copy-Item $PSCommandPath $script -Force }
  $who = if ($Credential) { $Credential } else { Get-Credential -UserName "$env:COMPUTERNAME\$Account" -Message "The Windows password for $Account (the account the server runs under)" }
  if (-not $who) { throw 'No password was given, so nothing was set up.' }

  $run = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`" -VM `"$VM`" -Address $Address -Folder `"$Folder`" -Url $Url -VBoxManage `"$VBoxManage`""
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $run
  $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 2)
  $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -Force `
    -User $who.UserName -Password $who.GetNetworkCredential().Password `
    -Description 'Restarts the church app server if it stops answering. See docs/SELF_HOSTING.md.' | Out-Null

  # One run now, as that account, to prove it can see the server.
  $status = Join-Path $Folder 'status.txt'
  Remove-Item $status -ErrorAction SilentlyContinue
  Start-ScheduledTask -TaskName $TaskName
  for ($i = 0; $i -lt 60 -and -not (Test-Path $status); $i++) { Start-Sleep 2 }
  Write-Host ''
  if (Test-Path $status) { Get-Content $status } else { Write-Host "The first check didn't finish. Look in Task Scheduler for `"$TaskName`"." }
  return
}

# ---- One check ----------------------------------------------------------------------------------------

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
New-Item -ItemType Directory -Force $Folder | Out-Null
$stateFile = Join-Path $Folder 'state.json'
$log = Join-Path $Folder 'log.txt'
$epoch = New-Object DateTime 1970, 1, 1, 0, 0, 0, ([DateTimeKind]::Utc)
function Get-Seconds { [int64]((Get-Date).ToUniversalTime() - $epoch).TotalSeconds }
function Write-Log([string]$text) { Add-Content -Path $log -Value ('{0:yyyy-MM-dd HH:mm:ss}  {1}' -f (Get-Date), $text) -Encoding ASCII }

# VBoxManage, given up on after a while: when VirtualBox itself is stuck, it never answers.
function Invoke-VBox([string[]]$words, [int]$seconds = 30) {
  $p = New-Object Diagnostics.Process
  $p.StartInfo.FileName = $VBoxManage
  $p.StartInfo.Arguments = ($words | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' '
  $p.StartInfo.UseShellExecute = $false
  $p.StartInfo.CreateNoWindow = $true
  $p.StartInfo.RedirectStandardOutput = $true
  $p.StartInfo.RedirectStandardError = $true
  $result = @{ ok = $false; text = '' }
  try {
    [void]$p.Start()
    $out = $p.StandardOutput.ReadToEndAsync()
    $err = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit($seconds * 1000)) {
      try { $p.Kill() } catch { }
      $result.text = "no answer from VirtualBox in $seconds seconds"
      return $result
    }
    # What it starts can hold these open after it has finished, so they get a limit too.
    if ($out.Wait(3000)) { $result.text = $out.Result }
    if ($p.ExitCode -ne 0 -and $err.Wait(3000)) { $result.text += $err.Result }
    $result.ok = $p.ExitCode -eq 0
  } catch { $result.text = "$($_.Exception.Message)" }
  return $result
}

function Get-VMInfo { (Invoke-VBox @('showvminfo', $VM, '--machinereadable')).text }
function Get-VMState {
  if ((Get-VMInfo) -match '(?m)^VMState="([^"]+)"') { return $Matches[1] }
  return 'unknown'
}
function Wait-VMOff([int]$seconds) {
  $until = (Get-Date).AddSeconds($seconds)
  do {
    if (@('poweroff', 'aborted') -contains (Get-VMState)) { return $true }
    Start-Sleep 3
  } while ((Get-Date) -lt $until)
  return $false
}

# The status a web address answers with; 0 when nothing answers. Cloudflare answers 530 for a server it can't reach.
function Get-WebStatus([string]$address) {
  try { return [int](Invoke-WebRequest -Uri $address -UseBasicParsing -TimeoutSec 15).StatusCode }
  catch {
    $r = $null
    try { $r = $_.Exception.Response } catch { }
    if ($r) { return [int]$r.StatusCode }
    return 0
  }
}
function Test-App { $s = Get-WebStatus $Url; return ($s -gt 0 -and $s -lt 500) }

# Ubuntu's SSH greeting. A ping or an open port isn't enough: a server that's out of memory can still manage those.
function Test-Server([string]$ip) {
  $c = New-Object Net.Sockets.TcpClient
  try {
    if (-not $c.ConnectAsync($ip, $Port).Wait(4000)) { return $false }
    $s = $c.GetStream(); $s.ReadTimeout = 8000
    $b = New-Object byte[] 4
    return ($s.Read($b, 0, 4) -eq 4 -and [Text.Encoding]::ASCII.GetString($b) -eq 'SSH-')
  } catch { return $false } finally { $c.Close() }
}

# Where the server is on the church network: the router can give it a new address, so look by its network card too.
function Find-Server($addresses) {
  foreach ($ip in $addresses) { if ($ip -and (Test-Server $ip)) { return $ip } }
  if ((Get-VMInfo) -match '(?m)^macaddress1="([0-9A-Fa-f]{12})"' -and (Get-Command Get-NetNeighbor -ErrorAction SilentlyContinue)) {
    $mac = ($Matches[1].ToUpper() -replace '(..)(?!$)', '$1-')
    $near = @(Get-NetNeighbor -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.LinkLayerAddress -eq $mac } | ForEach-Object { $_.IPAddress })
    foreach ($ip in $near) { if (Test-Server $ip) { return $ip } }
  }
  return ''
}

$now = Get-Seconds
$state = @{ failing = 0; fails = 0; checked = 0; address = ''; looked = 0; restarts = @(); told = '' }
if (Test-Path $stateFile) {
  try {
    $old = Get-Content $stateFile -Raw | ConvertFrom-Json
    foreach ($k in @('failing', 'fails', 'checked', 'looked')) { $state[$k] = [int64]$old.$k }
    $state.address = [string]$old.address; $state.told = [string]$old.told
    $state.restarts = @($old.restarts | Where-Object { $_ } | ForEach-Object { [int64]$_ })
  } catch { Write-Log 'The saved state could not be read, so this starts afresh.' }
}
$state.restarts = @($state.restarts | Where-Object { $_ -gt $now - 86400 })
# After a gap (the computer was off or asleep) the count starts again: everything needs a moment to come up.
if ($state.checked -lt $now - 600) { $state.failing = 0; $state.fails = 0 }

function Save-State { $state.checked = Get-Seconds; $state | ConvertTo-Json | Set-Content $stateFile -Encoding ASCII }
function Write-Status([string]$text) {
  Save-State
  Set-Content (Join-Path $Folder 'status.txt') -Encoding ASCII -Value ('Last check: {0:yyyy-MM-dd HH:mm:ss}' -f (Get-Date)), $text
}
# The same news goes in the log once, not every 2 minutes.
function Write-News([string]$key, [string]$text) { if ($state.told -ne $key) { Write-Log $text; $state.told = $key } }

# Everything that helps to see why it stopped. Nothing here may stop the restart.
function Save-Evidence([string]$vmState) {
  $to = Join-Path $Folder ('{0:yyyy-MM-dd_HHmmss}' -f (Get-Date))
  New-Item -ItemType Directory -Force $to | Out-Null
  $shot = Invoke-VBox @('controlvm', $VM, 'screenshotpng', (Join-Path $to 'screen.png'))
  $info = Get-VMInfo
  Set-Content (Join-Path $to 'vm.txt') $info
  $notes = @("The VM said: $vmState", "Picture of its screen: $(if ($shot.ok) { 'screen.png' } else { $shot.text.Trim() })")
  $notes += "Answers a ping at $($state.address): $(try { Test-Connection $state.address -Count 2 -Quiet -ErrorAction Stop } catch { 'could not try' })"
  try {
    $os = Get-CimInstance Win32_OperatingSystem
    $notes += 'Windows memory free: {0:n1} of {1:n1} GB' -f ($os.FreePhysicalMemory / 1MB), ($os.TotalVisibleMemorySize / 1MB)
    $notes += "Windows started: $($os.LastBootUpTime)"
    foreach ($d in Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3') { $notes += 'Drive {0} free: {1:n0} of {2:n0} GB' -f $d.DeviceID, ($d.FreeSpace / 1GB), ($d.Size / 1GB) }
    $notes += (Get-NetAdapter | Format-Table Name, InterfaceDescription, Status, LinkSpeed | Out-String -Width 200)
    $notes += (Get-Process | Where-Object { $_.Name -like 'VBox*' -or $_.Name -like 'VirtualBox*' } | Format-Table Name, Id, SessionId, StartTime, CPU, WorkingSet64 | Out-String -Width 200)
  } catch { $notes += "Windows details: $($_.Exception.Message)" }
  Set-Content (Join-Path $to 'notes.txt') $notes
  try {
    Get-WinEvent -FilterHashtable @{ LogName = 'System'; StartTime = (Get-Date).AddHours(-3) } -MaxEvents 300 |
      ForEach-Object { '{0:yyyy-MM-dd HH:mm:ss}  {1}  {2}  {3}' -f $_.TimeCreated, $_.Id, $_.ProviderName, (("$($_.Message)" -split "`n")[0]) } |
      Set-Content (Join-Path $to 'windows-events.txt')
  } catch { }
  if ($info -match '(?m)^LogFldr="([^"]+)"') {
    Copy-Item (Join-Path ($Matches[1] -replace '\\\\', '\') 'VBox.log') $to -ErrorAction SilentlyContinue
  }
  # Keep the last 20.
  Get-ChildItem $Folder -Directory | Where-Object { $_.Name -match '^\d{4}-\d\d-\d\d_\d{6}$' } | Sort-Object Name -Descending |
    Select-Object -Skip 20 | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
  return $to
}

function Restart-VM([string]$vmState) {
  if ($vmState -eq 'paused') {
    # VirtualBox pauses a VM by itself when the computer's drive is full.
    if ((Invoke-VBox @('controlvm', $VM, 'resume')).ok) { Start-Sleep 5; if ((Get-VMState) -eq 'running') { Write-Log 'The VM was paused, so it was resumed. Is the drive full? See notes.txt.'; return } }
  }
  if ($vmState -ne 'aborted') {
    # The power button first: Ubuntu shuts down properly if it can, which is kinder to the database, and it
    # also says something. If this works, Ubuntu was alive and only its network had gone.
    [void](Invoke-VBox @('controlvm', $VM, 'acpipowerbutton'))
    if (Wait-VMOff $ShutdownSeconds) { Write-Log 'Ubuntu shut down when asked. It was ALIVE, so its network connection is what failed.' }
    else {
      Write-Log 'Ubuntu did not react to the power button. It was FROZEN. Switching the VM off.'
      [void](Invoke-VBox @('controlvm', $VM, 'poweroff') 60)
      if (-not (Wait-VMOff 30)) {
        $id = if ((Get-VMInfo) -match '(?m)^UUID="([^"]+)"') { $Matches[1] } else { $VM }
        Write-Log 'VirtualBox could not switch it off, so its process is being ended.'
        Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
          Where-Object { @('VBoxHeadless.exe', 'VirtualBoxVM.exe') -contains $_.Name -and "$($_.CommandLine)" -match ([regex]::Escape($id) + '|' + [regex]::Escape($VM)) } |
          ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
        [void](Wait-VMOff 30)
      }
    }
  }
  for ($i = 1; $i -le 3; $i++) {
    Start-Sleep 5
    $r = Invoke-VBox @('startvm', $VM, '--type', 'headless') 90
    if ((Get-VMState) -eq 'running') { Write-Log 'The VM was started again. The app should be back in about 3 minutes.'; return }
  }
  Write-Log "The VM would NOT start again: $($r.text.Trim())"
}

if (Test-App) {
  if ($state.fails -ge 2) { Write-Log ('The app answers again, {0} minutes after it was first seen down.' -f [math]::Round(($now - $state.failing) / 60)) }
  $state.failing = 0; $state.fails = 0
  # Once an hour, check where the server is, so that an address change isn't taken for a freeze later.
  if (-not $state.address -or $state.looked -lt $now - 3600) {
    $state.address = Find-Server @($state.address, $Address)
    $state.looked = $now
  }
  $vmState = Get-VMState
  $text = "The app answers. VM: $vmState. On the church network: $(if ($state.address) { $state.address } else { 'not found' })."
  if ($vmState -eq 'unknown') {
    $text += "`r`nPROBLEM: this account can't see the VM `"$VM`", so it can't restart it."
    Write-News 'blind' "This account can't see the VM `"$VM`", so it can't restart it. $((Invoke-VBox @('showvminfo', $VM, '--machinereadable')).text.Trim())"
  } elseif (-not $state.address) {
    $text += "`r`nNOTE: the server doesn't answer at $Address. The watch still works, but waits an hour instead of $AfterMinutes minutes. Run -Install again with -Address and the right address."
    Write-News 'lost' "The server doesn't answer at $Address on the church network."
  } else { Write-News 'up' "The app answers, and the server is at $($state.address)." }
  Write-Status $text
  return
}

if (-not ($Internet | Where-Object { $s = Get-WebStatus $_; $s -gt 0 -and $s -lt 500 })) {
  $state.failing = 0; $state.fails = 0
  Write-News 'offline' "This computer can't reach the internet, so the app is down for everyone outside. Restarting the server wouldn't help."
  Write-Status "No internet."
  return
}

if (-not $state.fails) { $state.failing = $now }
$state.fails++
$down = [math]::Round(($now - $state.failing) / 60)
$vmState = Get-VMState
if ($state.fails -eq 2) { Write-Log "The app doesn't answer. VM: $vmState." }

if (@('poweroff', 'saved') -contains $vmState) {
  Write-News 'off' "The VM has been shut down ($vmState), so it's left off. Start it with: Restart-Service VBoxAutostartSvc*"
  Write-Status "The VM is off."
  return
}
if (Find-Server @($state.address, $Address)) {
  Write-News 'inside' 'The server answers on the church network, so Ubuntu is alive. Left to its own health check.'
  Write-Status "The app has been down $down minutes, but the server itself answers."
  return
}

# Never seen on the church network: this can't tell a freeze from, say, a long backup, so it gives it an hour.
$wait = if ($state.address) { $AfterMinutes } else { 60 }
if ($down -lt $wait -or $state.fails -lt 3) { Write-Status "The app and the server haven't answered for $down minutes. VM: $vmState."; return }

$last = if ($state.restarts.Count) { ($state.restarts | Measure-Object -Maximum).Maximum } else { 0 }
if ($state.restarts.Count -ge 3) {
  Write-News 'enough' 'Restarted 3 times in 24 hours and it is down again. Someone needs to look at it; the watch will not restart it for now.'
  Write-Status "Down $down minutes. Already restarted 3 times in 24 hours."
  return
}
if ($last -gt $now - 1800) { Write-Status "Down $down minutes. Waiting: it was restarted less than 30 minutes ago."; return }

Write-Log "NOT ANSWERING for $down minutes. VM: $vmState. Saving what can be seen, then restarting it."
try { Write-Log "Saved in $(Save-Evidence $vmState)" } catch { Write-Log "Couldn't save everything: $($_.Exception.Message)" }
$state.restarts = @($state.restarts) + $now
Save-State
Restart-VM $vmState
$state.failing = 0; $state.fails = 0; $state.told = 'restarted'
Write-Status 'The VM was restarted. See log.txt.'
