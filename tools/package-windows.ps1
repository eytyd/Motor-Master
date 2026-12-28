#Requires -Version 5.1
# SPDX-License-Identifier: GPL-3.0-only
# Package only the files verified by tools/verify.cjs. No publishing steps.
[CmdletBinding()]
param([switch]$Offline, [string]$SdkPackage)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot
$buildArgs=@{Offline=$Offline}
if($SdkPackage){$buildArgs.SdkPackage=(Resolve-Path -LiteralPath $SdkPackage).ProviderPath}
& (Join-Path $repo 'workbench\windows\build.ps1') @buildArgs
& (Join-Path $PSScriptRoot 'package-source.ps1')
& node (Join-Path $repo 'workbench\release\examples.cjs') --windows
if($LASTEXITCODE){throw 'Example generation failed'}
& node (Join-Path $repo 'tools\verify.cjs') --windows
if($LASTEXITCODE){throw 'Package verification failed'}
& (Join-Path $PSScriptRoot 'package-materials.ps1')
$version=(Get-Content -LiteralPath (Join-Path $repo 'package.json') -Raw -Encoding UTF8|ConvertFrom-Json).version
$folder=Join-Path $repo "Motor Master v$version\beta"
$out=Join-Path $repo 'dist'
[void](New-Item -ItemType Directory -Path $out -Force)
$target=Join-Path $out "Motor-Master-$version-Windows-x64.zip"
$manifest=Get-Content -LiteralPath (Join-Path $folder 'SHA256SUMS.txt') -Encoding UTF8
$utf8=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$tmp=Join-Path $out ([guid]::NewGuid().ToString('N')+'.tmp')
$zip=[IO.Compression.ZipFile]::Open($tmp,[IO.Compression.ZipArchiveMode]::Create,$utf8)
try {
  foreach($name in @('SHA256SUMS.txt')+@($manifest|ForEach-Object {$_.Substring(66)})){
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $folder $name),$name,[IO.Compression.CompressionLevel]::Optimal)
  }
} finally { $zip.Dispose() }
Move-Item -LiteralPath $tmp -Destination $target -Force
$sha=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$target.sha256",$sha+'  '+[IO.Path]::GetFileName($target)+[Environment]::NewLine,$utf8)
Write-Output "$target  $sha"
