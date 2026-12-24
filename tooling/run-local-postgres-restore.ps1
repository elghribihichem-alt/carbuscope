param([Parameter(Mandatory)][string]$NodePath)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $root
$pgTools = & $NodePath --env-file-if-exists=.env --env-file-if-exists=.env.local -e "const u=new URL(process.env.DATABASE_URL);if(!['127.0.0.1','localhost','[::1]'].includes(u.hostname)||!process.env.PG_BIN_DIR)process.exit(1);process.stdout.write(process.env.PG_BIN_DIR)"
if ($LASTEXITCODE -ne 0 -or !$pgTools) { throw 'Test local : une source PostgreSQL locale et PG_BIN_DIR sont requis.' }
$localAppData = [Environment]::GetFolderPath('LocalApplicationData')
$work = Join-Path $localAppData ('black-baril-restore-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
$data = Join-Path $work 'pgdata'
$passwordFile = Join-Path $work 'bootstrap.txt'
$password = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$previous = $env:BLACK_BARIL_RESTORE_DATABASE_URL
$started = $false
$code = 1
try {
  # Instance jetable liee au poste, avec authentification par mot de passe ephemere.
  $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $port = $listener.LocalEndpoint.Port
  $listener.Stop()
  [IO.File]::WriteAllText($passwordFile, $password)
  & (Join-Path $pgTools 'initdb.exe') -D $data -U bb_restore_fixture --auth=scram-sha-256 --pwfile=$passwordFile --encoding=UTF8 --no-locale | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Initialisation PostgreSQL de recette impossible.' }
  Remove-Item -LiteralPath $passwordFile
  Add-Content -LiteralPath (Join-Path $data 'postgresql.conf') -Value @("listen_addresses = '127.0.0.1'", "port = $port", 'shared_buffers = 32MB')
  $serverLog = Join-Path $work 'server.log'
  $process = Start-Process -FilePath (Join-Path $pgTools 'pg_ctl.exe') -ArgumentList @('-D', ('"' + $data + '"'), '-l', ('"' + $serverLog + '"'), '-w', '-t', '30', 'start') -WindowStyle Hidden -PassThru
  $process.WaitForExit()
  if ($process.ExitCode -ne 0) { throw 'Demarrage PostgreSQL de recette impossible.' }
  $started = $true
  $env:BLACK_BARIL_RESTORE_DATABASE_URL = 'postgresql://bb_restore_fixture:{0}@127.0.0.1:{1}/postgres' -f $password, $port
  & (Join-Path $PSScriptRoot 'run-postgres-operation.ps1') -Operation 'restore-check' -NodePath $NodePath
  $code = $LASTEXITCODE
} catch {
  Write-Error -ErrorAction Continue $_
} finally {
  $env:BLACK_BARIL_RESTORE_DATABASE_URL = $previous
  if ($started -or (Test-Path -LiteralPath (Join-Path $data 'postmaster.pid'))) {
    & (Join-Path $pgTools 'pg_ctl.exe') -D $data -m fast -w -t 15 stop | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Arret PostgreSQL de recette impossible. Le dossier de travail a ete conserve.' }
  }
  $item = Get-Item -LiteralPath $work
  $links = @(Get-ChildItem -LiteralPath $work -Force -Recurse -Attributes ReparsePoint)
  if ($item.FullName -ne $work -or $item.Parent.FullName -ne $localAppData -or $links.Count -ne 0 -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Dossier de recette inattendu. Nettoyage interrompu.'
  }
  Remove-Item -LiteralPath $item.FullName -Recurse -Force
}
exit $code
