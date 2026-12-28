$ErrorActionPreference='Stop'
$root=Join-Path $PSScriptRoot '..\..\.tools\local-ai'
$exe=Join-Path $root 'bin\llama-server.exe'
$weights='verified-Qwen3VL-2B-Instruct-Q4_K_M.gguf'
$vision='verified-mmproj-Qwen3VL-2B-Instruct-F16.gguf'
foreach($file in @($weights,$vision)){
 if(-not (Test-Path -LiteralPath (Join-Path $root $file))){throw 'Run setup-ai.ps1 first'}
}
Push-Location $root
try {
 & $exe -m $weights --mmproj $vision --alias Qwen3-VL-2B-Instruct-Q4_K_M --host 127.0.0.1 --port 18089 -ngl 99 -c 4096 -np 1 -b 256 -ub 128 --threads 4 --no-webui --log-disable
 if($LASTEXITCODE -ne 0){throw 'Local model stopped unexpectedly'}
} finally {Pop-Location}
