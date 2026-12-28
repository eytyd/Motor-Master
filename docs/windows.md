# Windows x64 桌面版构建

本仓库只构建 Motor Master 1.1.0-beta.7 的开源测试版。从项目根目录运行下面的 PowerShell 命令。脚本会自动执行 `node workbench/build.cjs`，再把生成的 HTML、四套原版 ICO、WebView2 组件及其许可和声明嵌入 EXE。无需准备外部电机数据库、NuGet 客户端或预装的包缓存。

## 构建环境

- Windows x64、Windows PowerShell 5.1 或 PowerShell 7。
- Node.js 22 或 24，命令行可运行 `node --version`。桌面构建无需安装 npm 包。
- .NET Framework 4.8，脚本使用 `%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe`。
- 运行 EXE 和桌面自检时，系统还需安装 Microsoft Edge WebView2 Runtime。构建使用的 WebView2 SDK 包不含浏览器运行时。

## 首次构建

~~~powershell
.\workbench\windows\build.ps1
~~~

首次运行时，脚本从 [NuGet 下载 Microsoft.Web.WebView2 1.0.3179.45](https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3179.45/microsoft.web.webview2.1.0.3179.45.nupkg)。只有 SHA-256 与下方的固定值一致，才会将下载的包存入 `workbench\windows\obj\webview2.1.0.3179.45.nupkg`。后续构建会重新校验缓存。

~~~text
70BD381C5D67F97A6A80294001CDE125AB5B24B6D36098AD901D8E15EFD752D0
~~~

构建成功后，脚本核对产品版本 `1.1.0-beta.7` 和文件版本 `1.1.0.40`，并输出 EXE 的 SHA-256。以下两个文件均可独立打开。

- `Motor Master v1.1.0-beta.7\beta\Motor Master.exe`
- `Motor Master v1.1.0-beta.7\beta\Motor Master.html`

## 离线构建

已有上述缓存时运行以下命令。`-Offline` 会阻止脚本下载 SDK，缺包时会报告错误。

~~~powershell
.\workbench\windows\build.ps1 -Offline
~~~

在没有缓存的电脑上，可先在联网电脑通过上方链接下载原始 `.nupkg` 文件，复制到离线电脑的下载目录。无需解压或改名。核对哈希后，使用 `-SdkPackage` 直接读取文件。若保存在其他位置，修改第一行的路径即可。

~~~powershell
$sdk = Join-Path $HOME 'Downloads\microsoft.web.webview2.1.0.3179.45.nupkg'
Get-FileHash -Algorithm SHA256 -LiteralPath $sdk
.\workbench\windows\build.ps1 -Offline -SdkPackage $sdk
~~~

脚本也会校验手动指定的包。校验失败时请检查版本和下载是否完整，重新获取原包。`-SdkPackage` 不会把包复制进缓存，后续离线构建可重复指定该参数。也可手动将包复制到上述缓存路径，确保文件名为 `webview2.1.0.3179.45.nupkg`。

## 桌面自检

在已登录的 Windows 桌面会话中运行。自检使用临时用户目录，检查演示数据、语言、四种主题图标、机型选择、示例计算、项目保存和导出。

~~~powershell
$exe = '.\Motor Master v1.1.0-beta.7\beta\Motor Master.exe'
$check = Start-Process -FilePath $exe -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru
if ($check.ExitCode -ne 0) { throw "Desktop self-test failed ($($check.ExitCode))" }
Write-Output 'Desktop self-test passed'
~~~

## 本地打包与对应源码

从仓库根目录运行以下命令，生成首个公开测试版的 Windows 本地分发包及 SHA-256 校验值。脚本不会向 GitHub 上传文件。

~~~powershell
.\tools\package-windows.ps1
node tools/verify.cjs --windows
~~~

输出文件为 `dist/Motor-Master-1.1.0-beta.7-Windows-x64.zip`。包内除桌面程序、离线网页、示例项目和图纸外，还包括以下文件。

| 位置 | 内容 |
|---|---|
| `LICENSE` | Motor Master 自有代码适用的 GNU GPL 第 3 版全文，仅此版本 |
| `NOTICE.md`、`third-party/`、`WebView2/` | 图标说明、第三方资料来源和随附声明 |
| `Materials/` | 独立材料库的生成代码、估算表、组合、许可和校验清单 |
| `Source/Motor-Master-1.1.0-beta.7-source.zip` | 与本次构建对应的完整项目源码、资源、测试和构建脚本 |

打包脚本使用 Git 文件列表或本地清单收集源码。新增文件时，请核对源码压缩包中是否包含构建需要的文件及四套图标。解压源码后，在包含 `package.json` 的目录运行上面的构建命令。WebView2 SDK 仍按[离线构建](#离线构建)或首次构建步骤准备。

Motor Master 自有代码采用 [GPL-3.0-only](../LICENSE)，在适用法律允许的范围内不附带任何担保。再分发本包时，请保留完整对应源码、许可证和[相关声明](../NOTICE.md)。若修改后分发，请重新打包修改版的源码和构建脚本。

只生成离线网页版运行 `.\tools\package-web.ps1`，输出 `dist/Motor-Master-1.1.0-beta.7-Web.zip`。两种应用包都附有 `Motor Master 使用手册.html` 和七套示例。两种构建共用 beta 目录，分别打包时建议先生成 Web，再生成 Windows。

只生成材料库运行 `.\tools\package-materials.ps1`，输出 `dist/Motor-Master-1.1.0-beta.7-materials.zip`。

只生成源码包时运行 `.\tools\package-source.ps1`。打包脚本按 `tools/source-files.txt` 收集文件，在 Git 工作区还会核对暂存的路径清单。新增、重命名或删除源文件时，请先检查并暂存预期的文件，再执行 `node tools/source-files.cjs --refresh`，核对并暂存更新后的清单。压缩包读取工作目录的文件内容，打包前请确认没有未暂存的源代码改动。解压后的无 Git 环境使用随附清单。

`workbench\windows\obj`、`dist` 及版本输出目录是本地构建产物。提交源码时保留四个 ICO 资源，排除这些目录、SDK 包和生成的 DLL、EXE。
