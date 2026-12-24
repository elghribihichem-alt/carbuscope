param(
    [ValidateSet('install', 'setup:local', 'dev', 'typecheck', 'lint', 'build', 'start', 'db:generate', 'db:status')]
    [string]$Command = 'dev',
    [ValidateRange(1, 65535)]
    [int]$Port = 3001
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot

# Prefer the project-local tools when present; otherwise use the installed tools.
$toolFolders = @(
    'local-tools\node\node-v22.23.3-win-x64',
    'local-tools\bun-baseline\bun-windows-x64-baseline',
    'local-tools\git\cmd'
)
$availableFolders = @($toolFolders | ForEach-Object {
    $folder = Join-Path $projectRoot $_
    if (Test-Path -LiteralPath $folder) { $folder }
})
if ($availableFolders.Count -gt 0) {
    $env:PATH = ($availableFolders -join ';') + ';' + $env:PATH
}
$env:BUN_INSTALL_CACHE_DIR = Join-Path $projectRoot 'local-tools\bun-cache'
$env:npm_config_cache = Join-Path $projectRoot 'local-tools\npm-cache'

if (!(Get-Command node -ErrorAction SilentlyContinue) -or ($Command -eq 'install' -and !(Get-Command bun -ErrorAction SilentlyContinue))) {
    throw 'Node.js est requis ; Bun est également nécessaire pour installer les dépendances.'
}

if ($Command -eq 'install') {
    & bun install --frozen-lockfile
} elseif ($Command -eq 'dev') {
    & node tooling/run-local.mjs dev --port $Port
} else {
    & node tooling/run-local.mjs $Command
}
exit $LASTEXITCODE
