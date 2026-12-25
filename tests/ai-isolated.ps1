param([switch]$Demo,[int]$Seconds=120,[switch]$Mixed,[ValidateSet('Idle','BelowNormal')][string]$Priority='BelowNormal')
$ErrorActionPreference='Stop'
$manifest=Get-Content -Raw "$HOME/.ollama/models/manifests/registry.ollama.ai/library/qwen2.5/0.5b-instruct" | ConvertFrom-Json
$blob=($manifest.layers | Where-Object mediaType -eq 'application/vnd.ollama.image.model').digest.Replace(':','-')
if($blob -notmatch '^sha256-[a-f0-9]{64}$'){throw 'Unknown model digest'}
$runner=Get-CimInstance Win32_Process -Filter "name='llama-server.exe'" | Where-Object {$_.CommandLine -like "*$blob*"}
if(@($runner).Count -ne 1){throw 'Warm up the Qwen model in Ollama first'}
$p=Get-Process -Id $runner.ProcessId
$old=$p.PriorityClass
$mask=$p.ProcessorAffinity
$core=1L
while($core -le ($mask.ToInt64() -shr 1)){$core=$core -shl 1}
if($core -le 1 -or $mask.ToInt64() -le 0){throw 'Expected a multicore Windows host'}
try {
 $p.ProcessorAffinity=$core
 $p.PriorityClass=$Priority
 "Running Qwen at $Priority priority on mask $core"
 if ($Demo) {
   Read-Host 'Demo scheduling active. Press Enter to restore the original settings' | Out-Null
 } else {
   & "$PSScriptRoot/ai-load.ps1" -Seconds $Seconds -Mixed:$Mixed
 }
} finally {
 if(!$p.HasExited){$p.ProcessorAffinity=$mask;$p.PriorityClass=$old}
}
