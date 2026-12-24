param([switch]$RestoreCheck, [switch]$TemporaryLocalInstance)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$node = (Get-Command node.exe -CommandType Application -TotalCount 1).Source
$runner = Join-Path $PSScriptRoot 'run-postgres-operation.ps1'
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

function Register-Operation($name, $operation, $trigger) {
  $arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -File "{0}" -Operation {1} -NodePath "{2}"' -f $runner, $operation, $node
  if ($operation -eq 'restore-check' -and $TemporaryLocalInstance) { $arguments += ' -TemporaryLocalInstance' }
  $action = New-ScheduledTaskAction -Execute (Join-Path $env:WINDIR 'System32/WindowsPowerShell/v1.0/powershell.exe') -Argument $arguments -WorkingDirectory $root
  Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force
}

if ($RestoreCheck) {
  # Requiert les paramètres privés utilisés également par le processus planifié.
  Push-Location -LiteralPath $root
  try {
    if ($TemporaryLocalInstance) {
      & $node --env-file-if-exists=.env --env-file-if-exists=.env.local -e "const u=new URL(process.env.DATABASE_URL);process.exit(['127.0.0.1','localhost','[::1]'].includes(u.hostname) ? 0 : 1)"
      if ($LASTEXITCODE -ne 0) { throw 'Le test temporaire est reserve a une base source locale.' }
    } else {
      & $node --env-file-if-exists=.env --env-file-if-exists=.env.local -e "process.exit(process.env.BLACK_BARIL_RESTORE_DATABASE_URL ? 0 : 1)"
      if ($LASTEXITCODE -ne 0) { throw 'Configurer BLACK_BARIL_RESTORE_DATABASE_URL sur une instance PostgreSQL de recette avant de planifier.' }
    }
  } finally { Pop-Location }
  Register-Operation 'BLACK BARIL - Test restauration PostgreSQL' 'restore-check' (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At ([DateTime]::Today.AddHours(4).AddMinutes(30)))
} else {
  Register-Operation 'BLACK BARIL - Sauvegarde PostgreSQL' 'backup' (New-ScheduledTaskTrigger -Daily -At ([DateTime]::Today.AddHours(2).AddMinutes(30)))
}
