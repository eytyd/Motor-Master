# 测试与交付校验

推荐 Node.js 24。网页构建、示例生成和计算回归只使用 Node 内置模块，不依赖本地资料库。所有命令在仓库根目录执行。

## 网页和计算

```sh
node workbench/build.cjs
node workbench/release/examples.cjs
node tools/verify.cjs
node tools/test.cjs smoke
node tools/test.cjs all
```

快速组是完整计算组的子集。完整组会启动至多四个 Node 进程，运行独立计算、设计数据带入、区间估算、绕组、槽满率、材料、磁场与损耗等测试。部分有限元测试需要数分钟。浏览器和桌面自检独立运行。

示例生成器写入版本文件夹下的 `beta` 目录，生成七套项目、图纸、计算书、离线使用手册和 SHA-256 清单。手册由 docs/user-guide.md 及其引用的截图生成，验收时与原始文件逐项比对。验收脚本核对构建版本、清单文件、示例结构、非有限值和外部资料边界。清单不包含其自身。

## 界面

界面测试额外使用 Playwright 和本机 Edge。可选安装命令为 `npm install --no-save --package-lock=false playwright@1.62.1`。已有 Playwright 时，也可以将环境变量 `PLAYWRIGHT_MODULE` 指向其模块目录。运行下列命令前先生成网页与示例。

```sh
node tools/test.cjs ui
```

十组测试在离线浏览器上下文中运行，覆盖四类机型、禁用项、七个内置示例、无外部资料模式、旧稿与单值校验、表贴式复核、材料库配对预览、曲线对比、文件交换与两类交流场解。测试脚本默认读取当前版本 `beta` 目录，逐个导入并核对七个项目文件。将 `MM_PM_PACKAGE` 设为解压后的测试包目录，可对该目录执行同样检查。目录中应有 `Motor Master.html` 和 `示例项目` 文件夹。

## 材料库

- `node workbench/test-material-shelf.cjs` 核查 846 组公开配对、静态回线隔离和独立试算。`node workbench/test-material-import.cjs` 使用自建样例核对两类格式。`node tools/modelica-source.cjs` 在离线环境中核对上游模型快照。
- `node tools/check-modelica-matrix.cjs` 在 20 ℃ 下对伺服和外转子分别试算 35 组 Modelica 配对。可行性与功能测试通过率分别统计。
- 界面组中的 test-material-shelf-ui.cjs 在临时配置中导入自建材料，核查重复项、重命名、私有试算、刷新、清空、移动端和项目导出隔离。
- `node workbench/test-material-library.cjs` 核对所有 520 组配对的 1,560 种剩磁情景、四套交换示例、CSV 往返、两个内埋式项目铁损表和速度曲线。
- `node tools/check-material-matrix.cjs` 独立运行 13 × 40 组材料在工业伺服与航模外转子两个预设上的 B-H 计算。磁钢取中心值，温度 60 ℃，同步工程估算铁损，摩擦和风阻输入取零。记录能生成候选和被约束排除的数量。耗时随机器性能而异。
- 在独立材料包根目录运行 `node workbench/material-pack.cjs --verify`，核对按公式重新生成的内容。

## Windows x64

按 [Windows 指南](windows.md)准备 WebView2 SDK 和运行时。运行以下命令会重新构建桌面程序、验证其内嵌页面、附上声明和示例，然后按清单生成本地 ZIP 和校验值。不会创建 GitHub Release。

```powershell
.\tools\package-windows.ps1
node tools/verify.cjs --windows
```

已下载 SDK 时可使用 `-Offline -SdkPackage <本地 nupkg 路径>`。进入 [桌面自检](windows.md#桌面自检) 按说明运行 EXE 自检。构建与桌面自检分开，以便在无桌面会话的环境中核对文件。

检查 `dist/Motor-Master-1.1.0-beta.7-Windows-x64.zip` 时，请核对包内的 `LICENSE`、`NOTICE.md`、第三方声明和 `Source/Motor-Master-1.1.0-beta.7-source.zip`。可将源码解压到独立目录，从该目录按上文重新运行构建、示例生成和校验，确认随包源码足以生成对应版本。更多细节见 [Windows 打包说明](windows.md#本地打包与对应源码)。

## 验收口径

测试脚本通过表示既定案例和软件行为符合断言。测试数量不等于独立样机数量。尚须将设计与目标电机的实测工况、材料和制造公差逐项核对。持续集成配置只做构建和检查，未配置推送、部署或发布任务。

## Beta 6 实测材料核查

运行 `npm run test:experiments` 检查四个数据来源、实验数据包与独立试算。在离线界面组中，test-experiment-library-ui.cjs 和 test-research-loss-ui.cjs 另检查实测回线、单位、导出、插值范围、编辑归属和移动布局。常规构建不下载原始数据。

check-experiment-matrix.cjs 分别按三相 FOC 和六步换相计算。组合采用 100 W、48 V、24 槽 8 极、直径上限 125 mm，槽深 12 mm、槽宽 4 mm。MSL M350-50A 与 PlasticNdFeB 仅供提供单独的磁化模型，损耗依次使用 27 组 UFSC 试片。每组测 50、75 和 100 Hz。另以 125 Hz 检验求解器是否拒绝超频。组合用于软件接口核查，不表示试片与 M350-50A 等价。无候选时核对筛选原因，不能把筛选通过率当作软件测试通过率。

复核原始文件的方法见[UFSC 数据说明](experiments.md)、[HEFMAG 硅钢](hefmag.md)和[受压与带材试验](other-experiments.md)。
