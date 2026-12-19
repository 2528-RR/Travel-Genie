# Local inference and Travel Genie. No cloud API key is needed.
param([string]$Device='', [switch]$Setup, [switch]$Cpu)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if(!$env:DATA_DIR){$env:DATA_DIR="$PSScriptRoot/.local"}
$root=$env:DATA_DIR
New-Item -ItemType Directory -Force -Path $root | Out-Null
$package="$root/llama.zip"
$weights="$root/qwen.gguf"
function Get-VerifiedFile([string]$Uri,[string]$File,[string]$Digest) {
 if(!(Test-Path -LiteralPath $File)){
  if(!$Setup){ throw "First run requires ./Start-Genie.ps1 -Setup. Downloads about 2.53 GB." }
  curl.exe --fail --location --retry 3 --continue-at - --output "$File.part" $Uri
  if($LASTEXITCODE){throw "Download interrupted. Run again to resume."}
  if((Get-FileHash "$File.part").Hash -ne $Digest){throw "Download checksum mismatch. Inspect $File.part"}
  Move-Item -LiteralPath "$File.part" -Destination $File
 }
 if((Get-FileHash $File).Hash -ne $Digest){throw "File checksum mismatch. Inspect $File"}
}
Get-VerifiedFile 'https://github.com/ggml-org/llama.cpp/releases/download/b13494/llama-b13494-bin-win-vulkan-x64.zip' $package '8F818781AD7E71CD4456761A57A8DDE9B070DC4EC925D8AA76FC5BA84985452F'
Get-VerifiedFile 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf' $weights '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597'
if(!(Test-Path "$root/llama/llama-server.exe")){Expand-Archive -LiteralPath $package -DestinationPath "$root/llama" -Force}
if(!(Test-Path "$root/genie.key")){[IO.File]::WriteAllText("$root/genie.key",(node -p "require('crypto').randomBytes(32).toString('hex')"))}
$env:GENIE_DEVICE='1'
$env:GENIE_LOCAL_KEY=[IO.File]::ReadAllText("$root/genie.key")
$env:TZ='Asia/Kolkata'
if(!$Device -and !$Cpu){
 $devices=& "$root/llama/llama-server.exe" --list-devices 2>&1
 $preferred=$devices | Where-Object {$_ -match '(Vulkan\d+):.*(NVIDIA|Radeon)'} | Select-Object -First 1
 if($preferred -match '(Vulkan\d+):'){$Device=$Matches[1]}else{$Cpu=$true}
}
$arguments=@('-m','qwen.gguf','--alias','genie','--host','127.0.0.1','--port','9393','--api-key-file','genie.key','-c','4096','-np','1','--no-webui')
if($Cpu){$arguments+=@('-ngl','0')}else{$arguments+=@('--device',$Device,'-ngl','99')}
$llama=Start-Process -FilePath "$root/llama/llama-server.exe" -WorkingDirectory $root -WindowStyle Hidden -ArgumentList $arguments -RedirectStandardOutput "$root/engine-output.log" -RedirectStandardError "$root/engine.log" -PassThru
try{
 for($i=0;$i -lt 90;$i++){
  if($llama.HasExited){throw "Language model failed to load. Check engine.log or try -Cpu."}
  try{if((Invoke-RestMethod 'http://127.0.0.1:9393/health' -TimeoutSec 2).status -eq 'ok'){break}}catch{Start-Sleep -Seconds 1}
 }
 if($i -ge 90){throw "Model startup timed out."}
 npm start
}finally{
 if(!$llama.HasExited){Stop-Process -Id $llama.Id}
}
