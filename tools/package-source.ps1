#Requires -Version 5.1
# SPDX-License-Identifier: GPL-3.0-only
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot
& node (Join-Path $PSScriptRoot 'source-files.cjs')
if($LASTEXITCODE){throw 'Source list verification failed'}
$version=(Get-Content -LiteralPath (Join-Path $repo 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if($version -notmatch '^\d+\.\d+\.\d+-beta\.\d+$'){throw 'Invalid Beta version'}
$out=Join-Path $repo 'dist'
[void](New-Item -ItemType Directory -Path $out -Force)
$target=Join-Path $out "Motor-Master-$version-source.zip"
$utf8=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$tmp=Join-Path $out ([guid]::NewGuid().ToString('N')+'.tmp')
$zip=[IO.Compression.ZipFile]::Open($tmp,[IO.Compression.ZipArchiveMode]::Create,$utf8)
try {
  foreach($name in Get-Content -LiteralPath (Join-Path $PSScriptRoot 'source-files.txt') -Encoding UTF8){
    $file=Join-Path $repo $name
    $entry=$zip.CreateEntry("Motor-Master/$name",[IO.Compression.CompressionLevel]::Optimal)
    # Avoid embedding workstation timestamps in the source distribution.
    $entry.LastWriteTime=[DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)
    $inputFile=[IO.File]::OpenRead($file)
    try {
      $outputFile=$entry.Open()
      try { $inputFile.CopyTo($outputFile) } finally { $outputFile.Dispose() }
    } finally { $inputFile.Dispose() }
  }
} finally { $zip.Dispose() }
Move-Item -LiteralPath $tmp -Destination $target -Force
$sha=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$target.sha256",$sha+'  '+[IO.Path]::GetFileName($target)+[Environment]::NewLine,$utf8)
Write-Output "$target  $sha"
