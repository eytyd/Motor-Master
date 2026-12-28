#Requires -Version 5.1
# SPDX-License-Identifier: GPL-3.0-only
# Build the offline browser bundle. The corresponding source ZIP is a separate asset.
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot
$version=(Get-Content -LiteralPath (Join-Path $repo 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+-beta\.\d+$') { throw 'Invalid Beta version' }
& node (Join-Path $repo 'workbench\build.cjs')
if ($LASTEXITCODE) { throw 'Web build failed' }
& node (Join-Path $repo 'workbench\release\examples.cjs')
if ($LASTEXITCODE) { throw 'Example generation failed' }
& node (Join-Path $PSScriptRoot 'verify.cjs')
if ($LASTEXITCODE) { throw 'Web package verification failed' }

# The output folder can also contain files from a previous Windows build.
# Only the non-Windows manifest verified above defines this archive.
$folder=Join-Path $repo "Motor Master v$version\beta"
$manifest=Get-Content -LiteralPath (Join-Path $folder 'SHA256SUMS.txt') -Encoding UTF8
$names=@('SHA256SUMS.txt')+@($manifest | ForEach-Object { $_.Substring(66) })
$out=Join-Path $repo 'dist'
[void](New-Item -ItemType Directory -Path $out -Force)
$target=Join-Path $out "Motor-Master-$version-Web.zip"
$utf8=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$tmp=Join-Path $out ([guid]::NewGuid().ToString('N')+'.tmp')
$zip=[IO.Compression.ZipFile]::Open($tmp,[IO.Compression.ZipArchiveMode]::Create,$utf8)
try {
    foreach ($name in $names) {
        $entry=$zip.CreateEntry($name,[IO.Compression.CompressionLevel]::Optimal)
        $entry.LastWriteTime=[DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)
        $inputFile=[IO.File]::OpenRead((Join-Path $folder $name))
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
