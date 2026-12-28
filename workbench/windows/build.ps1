#Requires -Version 5.1
# SPDX-License-Identifier: GPL-3.0-only
[CmdletBinding()]
param(
    [switch]$Demo = $true,
    [switch]$Offline,
    [ValidateNotNullOrEmpty()][string]$SdkPackage
)
$ErrorActionPreference = 'Stop'
if (!$Demo) { throw 'This source tree builds only the open-source Beta edition.' }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'The .NET Framework 4.8 x64 C# compiler is required. See docs/windows.md.'
}
$null = Get-Command node -CommandType Application -ErrorAction Stop
$root = Split-Path (Split-Path $PSScriptRoot)
$webBuild = Join-Path $root 'workbench\build.cjs'
$program = [IO.File]::ReadAllText((Join-Path $root 'workbench\windows\Program.cs'))
if ($program -notmatch 'const string Version\s*=\s*"(\d+\.\d+\.\d+-(?:preview|beta)\.\d+)"') {
    throw 'Invalid prerelease version.'
}
$version = $Matches[1]
$webVersion = & node -p "require(process.argv[1]).version" (Join-Path $root 'workbench\preview-path.cjs')
if ($LASTEXITCODE -ne 0 -or $webVersion -ne $version) { throw 'HTML and desktop versions differ.' }
$manifest = [xml][IO.File]::ReadAllText((Join-Path $PSScriptRoot 'app.manifest'))
$fileVersion = $manifest.assembly.assemblyIdentity.version
if ($fileVersion -notmatch '^\d+\.\d+\.\d+\.\d+$' -or ([version]$fileVersion).ToString(3) -ne $version.Split('-')[0]) {
    throw 'Unexpected numeric Windows version.'
}

# Pin the SDK and verify the archive before using any of its files.
$sdk = '1.0.3179.45'
$hash = '70BD381C5D67F97A6A80294001CDE125AB5B24B6D36098AD901D8E15EFD752D0'
if (!$program.Contains("WebView2-$sdk")) { throw 'WebView2 loader and SDK versions differ.' }
function Assert-WebViewPackage([string]$File) {
    if ((Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash -ne $hash) {
        throw "Unexpected SHA-256 for Microsoft.Web.WebView2 $sdk. Verify the package in docs/windows.md: $File"
    }
}
$obj = Join-Path $PSScriptRoot 'obj'
$package = Join-Path $obj "webview2.$sdk.nupkg"
if ($PSBoundParameters.ContainsKey('SdkPackage')) {
    if (!(Test-Path -LiteralPath $SdkPackage -PathType Leaf)) { throw "SDK package not found: $SdkPackage" }
    $package = (Resolve-Path -LiteralPath $SdkPackage).ProviderPath
}
if (Test-Path -LiteralPath $package -PathType Leaf) {
    Assert-WebViewPackage $package
} else {
    if ($Offline) { throw "Offline build needs $package or -SdkPackage. See docs/windows.md." }
    [void](New-Item -ItemType Directory -Path $obj -Force)
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$sdk/microsoft.web.webview2.$sdk.nupkg"
    $download = Join-Path $obj ([Guid]::NewGuid().ToString('N') + '.partial')
    try {
        Invoke-WebRequest -Uri $url -OutFile $download -UseBasicParsing
        Assert-WebViewPackage $download
        Move-Item -LiteralPath $download -Destination $package
    } finally {
        if (Test-Path -LiteralPath $download -PathType Leaf) { Remove-Item -LiteralPath $download }
    }
}
[void](New-Item -ItemType Directory -Path $obj -Force)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($package)
$files = @('lib/net462/Microsoft.Web.WebView2.Core.dll', 'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
           'runtimes/win-x64/native/WebView2Loader.dll', 'LICENSE.txt', 'NOTICE.txt')
try {
    foreach ($path in $files) {
        $entry = $archive.GetEntry($path)
        if (!$entry) { throw "Missing WebView2 SDK file: $path" }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $obj $entry.Name), $true)
    }
} finally { $archive.Dispose() }

$target = Join-Path $root "Motor Master v$version\beta"
& node $webBuild
if ($LASTEXITCODE -ne 0) { throw 'HTML build failed.' }
$html = Join-Path $target 'Motor Master.html'
if (!(Test-Path -LiteralPath $html -PathType Leaf)) {
    throw "HTML not found in $target"
}
if (![IO.File]::ReadAllText($html).Contains("const version='$version'")) {
    throw "Unexpected HTML version in $target"
}
$exe = Join-Path $target 'Motor Master.exe'
$options = @('/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    "/out:$exe", "/win32icon:$PSScriptRoot\motor.ico", "/win32manifest:$PSScriptRoot\app.manifest",
    '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
    "/reference:$obj\Microsoft.Web.WebView2.Core.dll", "/reference:$obj\Microsoft.Web.WebView2.WinForms.dll",
    "/resource:$target\Motor Master.html,index.html")
foreach ($theme in @('yellow', 'navy', 'ice', 'red')) {
    $icon = if ($theme -eq 'yellow') { 'motor.ico' } else { "motor-$theme.ico" }
    $options += "/resource:$PSScriptRoot\$icon,motor-$theme.ico"
}
foreach ($path in $files) {
    $name = [IO.Path]::GetFileName($path)
    $options += "/resource:$obj\$name,$name"
}
& $compiler @options "$PSScriptRoot\Program.cs" "$PSScriptRoot\MotorWindow.cs"
if ($LASTEXITCODE -ne 0) { throw 'Windows build failed.' }
$expected = $version
$info = (Get-Item -LiteralPath $exe).VersionInfo
if ($info.ProductVersion -ne $expected -or $info.FileVersion -ne $fileVersion -or
    [Reflection.AssemblyName]::GetAssemblyName($exe).Version.ToString() -ne $fileVersion) {
    throw "Unexpected Windows version in $exe"
}
Get-FileHash -LiteralPath $exe -Algorithm SHA256 | Format-List
