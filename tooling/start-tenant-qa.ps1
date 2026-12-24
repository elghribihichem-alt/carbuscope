param([Parameter(Mandatory=$true)][string]$Database,[int]$Port=3001)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$resolved=(Resolve-Path -LiteralPath $Database).Path
$qaRoot=[IO.Path]::GetFullPath((Join-Path $projectRoot 'local-recovery'))+[IO.Path]::DirectorySeparatorChar
if(!$resolved.StartsWith($qaRoot,[StringComparison]::OrdinalIgnoreCase)){throw 'Une copie dans local-recovery est requise.'}
$env:DATABASE_URL='file:'+$resolved.Replace('\','/')
& (Join-Path $PSScriptRoot 'windows.ps1') dev -Port $Port
exit $LASTEXITCODE
