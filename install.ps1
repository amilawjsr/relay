$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (![Environment]::Is64BitOperatingSystem) { throw 'Relay requires Windows x64' }
function Install-Tool($Name, $Package) {
    if (!(Get-Command $Name -ErrorAction SilentlyContinue)) {
        winget install --id $Package --exact --source winget --accept-package-agreements --accept-source-agreements
        if ($LASTEXITCODE -ne 0) { throw "Could not install $Package" }
        $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') + ';' + $env:Path
    }
}
Install-Tool node OpenJS.NodeJS.LTS
Install-Tool git Git.Git
Install-Tool gh GitHub.cli
if ([int]((node -v).TrimStart('v').Split('.')[0]) -lt 22) { throw 'Update Node to 22 or later with winget upgrade OpenJS.NodeJS.LTS' }
$data = Join-Path $env:LOCALAPPDATA Relay
if ($env:RELAY_DATA) { $data=$env:RELAY_DATA }
New-Item -ItemType Directory -Force -Path $data | Out-Null
function Receive-File($Url, $File, $Digest) {
    if ((Test-Path $File) -and (Get-FileHash $File).Hash -eq $Digest) { return }
    curl.exe -fLsS --retry 3 $Url -o "$File.part"
    if ($LASTEXITCODE -ne 0 -or (Get-FileHash "$File.part").Hash -ne $Digest) { throw "Download or checksum failed for $File" }
    Move-Item -Force "$File.part" $File
}
Receive-File 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip' "$data\whisper.zip" 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b'
Expand-Archive "$data\whisper.zip" -DestinationPath $data -Force
Receive-File 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin' "$data\turbo.bin" '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2'
$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Relay.lnk'))
$link.TargetPath=(Get-Command node).Source
$link.Arguments='"' + (Join-Path $PSScriptRoot launch.mjs) + '"'
$link.WorkingDirectory=$PSScriptRoot
$link.Save()
node launch.mjs
exit $LASTEXITCODE
