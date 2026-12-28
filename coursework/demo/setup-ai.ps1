$ErrorActionPreference='Stop'
$root=Join-Path $PSScriptRoot '..\..\.tools\local-ai'
New-Item -ItemType Directory -Force $root | Out-Null
function Get-VerifiedAsset([string]$url,[string]$name,[string]$sha) {
 $path=Join-Path $root $name
 if(Test-Path -LiteralPath $path) {
  if((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -eq $sha){return}
  throw "Unexpected checksum for $name"
 }
 $partial=$path+'.partial'
 curl.exe --fail --location --retry 4 --continue-at - --output $partial $url
 if($LASTEXITCODE -ne 0){throw 'Download failed. Run setup again to resume.'}
 if((Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ne $sha){throw "Checksum mismatch for $name"}
 Move-Item -LiteralPath $partial -Destination $path
}
Get-VerifiedAsset 'https://github.com/ggml-org/llama.cpp/releases/download/b8500/llama-b8500-bin-win-vulkan-x64.zip' 'llama.zip' '7504827944922c8cb417e7413e8b9dc83780956e002b995632148e2467645229'
if(-not (Test-Path (Join-Path $root 'bin\llama-server.exe'))){
 Expand-Archive -LiteralPath (Join-Path $root 'llama.zip') -DestinationPath (Join-Path $root 'bin')
}
$base='https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/resolve/main/'
Get-VerifiedAsset ($base+'Qwen3VL-2B-Instruct-Q4_K_M.gguf') 'verified-Qwen3VL-2B-Instruct-Q4_K_M.gguf' '089d75c52f4b7ffc56ba998ffc50aae89fcafc755f9e7208aacca281dca6c2ae'
Get-VerifiedAsset ($base+'mmproj-Qwen3VL-2B-Instruct-F16.gguf') 'verified-mmproj-Qwen3VL-2B-Instruct-F16.gguf' 'c3d5afbef5287953acd57b4043d2269456e5761a4eaccb3b71b062996970aea5'
Write-Output 'Model files verified.'
