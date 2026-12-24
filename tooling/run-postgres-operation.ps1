param(
  [Parameter(Mandatory)][ValidateSet('backup', 'restore-check')][string]$Operation,
  [Parameter(Mandatory)][string]$NodePath,
  [switch]$TemporaryLocalInstance
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $projectRoot
try {
  if ($TemporaryLocalInstance) {
    if ($Operation -ne 'restore-check') { throw 'Operation non prise en charge.' }
    & (Join-Path $PSScriptRoot 'run-local-postgres-restore.ps1') -NodePath $NodePath
    exit $LASTEXITCODE
  }
  $logDir = Join-Path $projectRoot 'db/backups'
  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
  $log = Join-Path $logDir ('task-' + $Operation + '.log')
  $errors = Join-Path $logDir ('task-' + $Operation + '.stderr.log')
  $arguments = @('--env-file-if-exists=.env', '--env-file-if-exists=.env.local', 'tooling/postgres-operations.mjs', $Operation)
  $child = Start-Process -FilePath $NodePath -ArgumentList $arguments -WorkingDirectory $projectRoot -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput $log -RedirectStandardError $errors
  exit $child.ExitCode
} finally {
  Pop-Location
}
