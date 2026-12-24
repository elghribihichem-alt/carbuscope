param([int]$Port = 3002)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$qaConnection = Get-Content -LiteralPath 'local-recovery/postgresql-restore-current.json' -Raw | ConvertFrom-Json
if ($qaConnection.database -notmatch '^black_baril_restore_[a-z0-9_]+$') { throw 'Base de recette distincte requise.' }
$env:DATABASE_URL = $qaConnection.appUrl
$env:DIRECT_DATABASE_URL = $qaConnection.ownerUrl
& (Join-Path $PSScriptRoot 'windows.ps1') dev -Port $Port
exit $LASTEXITCODE
