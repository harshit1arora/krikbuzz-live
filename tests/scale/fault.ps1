param([Parameter(Mandatory)][ValidateSet('leader','redis','provider')][string]$Fault)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot/../.."
function Invoke-LabCompose {
 docker compose -p kb-phase13-lab -f compose.yaml -f compose.scale.yaml @args
 if ($LASTEXITCODE) { throw "Lab command failed" }
}
function Read-LabDatabase([string]$Query) {
 Invoke-LabCompose exec -T db psql -U krikbuzz -Atc $Query
}
$config = Invoke-LabCompose config --format json | ConvertFrom-Json
if ($config.name -ne 'kb-phase13-lab' -or !$config.networks.default.internal) { throw 'Isolation required' }
$null = Read-LabDatabase 'select count(*) from lab_commits'
$leaderQuery = "select client_addr from pg_locks l join pg_stat_activity a on a.pid=l.pid where locktype='advisory' and granted and objsubid=1 and classid::bigint=((hashtextextended('demo',5)>>32)&4294967295) and objid::bigint=(hashtextextended('demo',5)&4294967295)"
$target = $null
$id = $null
try {
 if ($Fault -eq 'provider') {
 $env:LAB_PROVIDER = 'http://127.0.0.1:11434'
 Invoke-LabCompose up -d --no-deps worker
 }
 $id = (Invoke-LabCompose run -d --no-deps load tests/scale/run.mjs 40 45 observe | Select-Object -Last 1)
 if ($id -notmatch '^[a-f0-9]{64}$') {throw 'Missing runner ID'}
 for ($i=0; $i -lt 20; $i++){
 Start-Sleep -Seconds 1
 if ((docker logs $id) -match '^ready') {break}
 }
 if ($i -eq 20) {throw 'Clients unavailable'}
 Start-Sleep -Seconds 7
 if ($Fault -eq 'leader'){
 $ip = Read-LabDatabase $leaderQuery
 foreach ($service in 'api','api2'){
 if ((Invoke-LabCompose exec -T $service hostname -i).Trim() -eq $ip){$target=$service}
 }
 if (!$target) {throw 'Unknown leader'}
 Write-Output "Leader $target $ip"
 Read-LabDatabase "select extract(epoch from clock_timestamp())*1000,max(seq) from lab_commits where match_id='demo'"
 Invoke-LabCompose kill -s SIGKILL $target
 } elseif ($Fault -eq 'redis'){
 $target='redis'
 Invoke-LabCompose stop -t 2 redis
 Start-Sleep -Seconds 14
 Invoke-LabCompose start redis
 $target=$null
 }
 $status = docker wait $id
 if ($LASTEXITCODE) {throw "Observer unavailable"}
 docker logs $id
 if ($Fault -eq 'leader'){Read-LabDatabase $leaderQuery}
 if ($Fault -eq 'provider'){Read-LabDatabase "select count(*),count(commentary) from (select commentary from balls where match_id='demo' order by seq desc limit 15) recent"}
} finally {
 if ($target){Invoke-LabCompose start $target}
 if ($Fault -eq 'provider'){
 Remove-Item Env:LAB_PROVIDER
 Invoke-LabCompose up -d --no-deps worker
 }
 if ($id -match '^[a-f0-9]{64}$'){docker rm $id}
}
exit [int]$status
