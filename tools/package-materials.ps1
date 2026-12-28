#Requires -Version 5.1
# SPDX-License-Identifier: GPL-3.0-only
[CmdletBinding()]
param()
# Produce a portable library using the same allowlist as the desktop bundle.
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot
& node (Join-Path $repo 'workbench\material-pack.cjs') --build
if($LASTEXITCODE){throw 'Material generation failed'}
$version=(Get-Content -LiteralPath (Join-Path $repo 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if($version -notmatch '^\d+\.\d+\.\d+-beta\.\d+$'){throw 'Invalid Beta version'}
$out=Join-Path $repo 'dist'
[void](New-Item -ItemType Directory -Path $out -Force)
$target=Join-Path $out "Motor-Master-$version-materials.zip"
$utf8=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$tmp=Join-Path $out ([guid]::NewGuid().ToString('N')+'.tmp')
$zip=[IO.Compression.ZipFile]::Open($tmp,[IO.Compression.ZipArchiveMode]::Create,$utf8)
try {
  $root=Join-Path $out 'Materials'
  $manifest=Get-Content -LiteralPath (Join-Path $root 'SHA256SUMS.txt') -Encoding UTF8
  foreach($name in @('SHA256SUMS.txt')+@($manifest | ForEach-Object {$_.Substring(66)})){
    if ($name -notmatch '^[a-zA-Z0-9_.-]+(/[a-zA-Z0-9_.-]+)*$' -or $name.Contains('..')) {throw 'Invalid material file path'}
    $file=Join-Path $root $name
    $entry=$zip.CreateEntry("Materials/$name",[IO.Compression.CompressionLevel]::Optimal)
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
