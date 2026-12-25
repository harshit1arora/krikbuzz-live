param([int]$Seconds = 120,[switch]$Mixed)
$ErrorActionPreference = 'Stop'
$test=Get-Content -Raw tests/load.mjs
if ($Mixed) {
 if ($Seconds -lt 90) {throw 'Use at least 90 seconds for mixed testing'}
 $probe = & node_modules/.bin/esbuild.cmd tests/ai-probe.mjs --bundle --platform=node --format=esm --external:pg --charset=ascii
 if ($LASTEXITCODE){throw 'Probe build failed'}
 $test = ($probe -join "`n") + "`n" + $test + "`nawait mixedProbe"
}
$report = $test | docker compose exec -T -e BASE_URL=http://web api node --input-type=module - 50 $Seconds --balanced
$exit = $LASTEXITCODE
$report
$window = ($report | Where-Object {$_ -match '^\{"duration"'}) | ConvertFrom-Json
if (!$window.balls) {throw 'Missing test report'}
Start-Sleep -Seconds 12
$rows = docker compose logs --no-log-prefix --tail 500 worker | ForEach-Object { if ($_ -match '"feature":') { $_ | ConvertFrom-Json } } | Where-Object { $_.seq -ge $window.first -and $_.seq -le $window.last -and $_.model -eq $true }
$count = @($rows | Where-Object feature -eq 'commentary' | Select-Object -ExpandProperty seq -Unique).Count
$recaps = @($rows | Where-Object feature -eq 'summary').Count
$stored = docker compose exec -T db psql -U krikbuzz -Atc "select count(*) from balls where match_id='demo' and seq between $($window.first) and $($window.last) and length(commentary)>0"
"Model commentary $count / $($window.balls), saved $stored, model recaps $recaps"
if ($exit -or $count -ne $window.balls -or [int]$stored -ne $window.balls) {throw 'Delivery or model coverage failed'}
