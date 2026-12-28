**[⬇ 下载 Windows x64 版（ZIP）](https://github.com/eytyd/Motor-Master/releases/download/v1.1.0-beta.7/Motor-Master-1.1.0-beta.7-Windows-x64.zip)**　·　**[⬇ 下载离线网页版（ZIP）](https://github.com/eytyd/Motor-Master/releases/download/v1.1.0-beta.7/Motor-Master-1.1.0-beta.7-Web.zip)**

# Motor Master · 电机设计工作台

**1.1.0-beta.7 · 首个公开测试版**　[English](README.md)　[图文手册](docs/user-guide.md)　[快速入门](docs/quick-start.md)　[测试说明](docs/testing.md)　[版本记录](CHANGELOG.md)

大家好，我是 eytyd。我正在尝试开发一款轻量级的开源电机设计与评估软件。我给它取名叫 MotorMaster，这个名字我自己很喜欢。我还为它设计了四款不同配色的标志。没错，标志上的那台电机，就是我亲手设计并制作的第一台电机。它是独一无二的。

说回这款软件。我在 ChatGPT 的帮助下完成了它的设计和开发。我的初衷是给工程师、老师和学生提供一款轻量、免费的电机设计软件，里面还集成了不少做电机时常用的计算器。我最想实现的功能之一，就是当你看到一台电机时，软件能根据你收集到的信息，尽可能准确地还原出它的设计参数。不过，这个功能我还没做出来，哈哈哈。

目前，这款软件还在开发中，很多类型的电机还没涵盖，计算方法和精度也都有提升的空间。不过大家可以放心试试，它应该还不至于让你的电机飞上天。接下来，我会继续完善这款软件。当然，后续的支持和帮助也少不了我。大家有任何问题，都可以随时给我留言。

除此之外，我还有两个心愿。第一个是建一个电机数据库，把已经生产出来的各类电机的资料尽可能多地收录进去，供大家参考。第二个是做一个电机行业专属的智能体。很难想象，这会给我们这些做电机的人带来多大的便利。总之，任重道远，我会继续在这些方向上探索。谢谢大家的支持！

上面这些都是我的心里话。接下来你看到的内容，很可能就是 GPT 生成的了。哈哈哈，祝大家用得开心！

欢迎大家给这款软件提建议，也希望能得到大家的支持。如果你手头有与材料库或电机数据库相关的开源资源，欢迎分享给我。我和所有使用这款软件的人都会非常感谢你！


Motor Master 用于离线电机初选、绕组设计和截面对比。可从轴端工作点和供电条件出发，比较候选结构，再带回手动表单复核。支持中英文界面、单文件 HTML 和 Windows x64 桌面应用。

![工业伺服示例的截面、绕组参数与候选方案](docs/images/servo.png)

## 开始使用

在本仓库的 [Releases](https://github.com/eytyd/Motor-Master/releases) 中查找 **v1.1.0-beta.7**。如果下载包尚未发布，可以先[从源码构建](#直接构建)。在附件中选择所需文件。首次使用建议从工业伺服或航模外转子示例开始。

| 想做什么 | 选择哪个文件 |
| --- | --- |
| 运行 Windows 桌面版 | 解压 `Motor-Master-1.1.0-beta.7-Windows-x64.zip`，运行 `Motor Master.exe`。需要 .NET Framework 4.8 和 WebView2 Runtime。程序未进行数字签名 |
| 直接用浏览器试算 | 解压 `Motor-Master-1.1.0-beta.7-Web.zip`，用 Edge 或 Chrome 打开 `Motor Master.html`，无需服务器或 Node.js |
| 学习操作 | 阅读[详细图文使用手册](docs/user-guide.md)或[快速入门](docs/quick-start.md)。两个应用包均含离线图文手册和七套示例 |
| 获取对应源码或独立材料包 | 选择文件名以 `-source.zip` 或 `-materials.zip` 结尾的附件。校验摘要见 `SHA256SUMS.txt` |

第一次启动可在顶部语言列表切换至中文。依次选择「新电机设计 → 查看示例 → 工业伺服」。核对第一方案的 **18 槽 16 极、3.183 N·m、400 Hz**。完成试算后用「导出」保存项目文件。导入另一份项目会替换当前草稿。

## 从一个工作点开始

在「新电机设计」选择机型并填写参数，点击生成按钮，核对弹窗数据后打开方案。首轮测试重点是 **永磁同步和无刷直流**，尤其是工况换算、绕组、截面筛选及项目往返。

| 机型 | 转子位置 | 建议先试 |
|---|---|---|
| 永磁同步电机 PMSM | 内、外转子 | 工业伺服、无框力矩、一字形内埋、V 形内埋 |
| 无刷直流电机 BLDC | 内、外转子 | 航模外转子，核对电压、电流和转速 |
| 三相鼠笼异步电机 | 内转子 | 基频、极数、转差和工作点 |
| 同步磁阻电机 SynRM | 内转子 | 磁障、绕组约束和磁场计算 |

「填入示例」填写当前表单。「查看示例」直接打开方案并保留手动输入。灰色机型仍在开发，旧项目参数可查看和导出。「现有电机预估」保留独立机型选择。

[查看设计表单](docs/images/design.png)　·　[查看七个示例](docs/images/examples.png)

## 开源测试版的范围

- 本构建显示「Beta 测试版」。保留设计、预估、22 个计算器、绕组与选线、项目文件以及计算书功能。外部样本、目录拟合、厂商材料表和原始对照资料未随附。
- 支持工程估算及自定义材料。交流场解可选择估算曲线，默认使用 Modelica M350-50A 拟合。依赖原厂表的内埋式永磁多频铁损及相应扩展图谱不可用。详见[模型与数据边界](docs/models.md)。
- 示例用于学习操作和比较方案。效率、温升、退磁和机械强度等需按真实材料和样机独立验证。导入项目文件会替换当前草稿，请先导出备份。
- 应用可离线使用。项目采用 `MotorMaster/20` JSON。桌面构建需 WebView2 SDK，网页构建不需要它。

## 材料库

「材料库」提供四个入口。内置 110 条公开记录，包含材料模型、试样和测试工况。私有库仅在本机按需打开。

| 入口 | 内容 | 用法 |
| --- | --- | --- |
| 开源标准库 | 53 条工程估算、17 条 Modelica 记录 | 区分模型来源，支持材料组合和预览 |
| 实验研究库 | 40 条试样与工况记录 | 实测铁损、动态回线和幅值轨迹 |
| 国产商业牌号库 | 4 家企业的 38 个索引，不计入公开材料总数 | 查原厂资料，按牌号保存授权申请草稿，尚未收录原厂性能表 |
| 用户私有库 | 用户选择的普通 Motor-CAD .mdb 与 Maxwell .amat | 预览、部分导入、搜索、更名、删除与独立试算。不进入项目、计算书及公开材料包 |

**实测数据试用**　在「实验研究库」选择 UFSC RD · 0 MPa，切换实测回线或查询 50 Hz 下的比铁损。永磁方案中打开「损耗与效率」，选择多频表及实验室实测入口，可载入核准的样片数据。仅限 50 至 100 Hz 的实测域。动态回线不作为静态磁化输入。

[27 组样片与 1,271 个比损耗节点](docs/experiments.md) · [HEFMAG 硅钢回线](docs/hefmag.md) · [受压钢片与带材](docs/other-experiments.md)

[私有库操作与存储](docs/private-materials.md) · [开放实测数据选源](docs/open-material-sources.md) · [Modelica 许可](third-party/modelica-notices.txt)

从「参数与资料 → 材料库」选择磁钢和电工钢，或打开永磁方案的「材料与磁路」查看曲线。试试 **N42SH + 35W270**。先预览，再决定是否同步铁损并重算。默认示例继续使用原来的快速模型。

![35W270 和 50W470 的磁化曲线及 400 Hz 铁损对比](docs/images/steel-comparison.png)

- 10 个国产 W 系列等级和 3 个薄片假设，含 B-H 曲线及多频铁损表。
- 40 个磁钢选项，涵盖钕铁硼、钐钴和铁氧体。相同能级可能共用中心剩磁值。
- 支持组合 JSON、B-H 与铁损 CSV、本机保存，以及异步和同步磁阻场解选材。
- 工程估算页的材料均为**可复算的工程估算**。高于 400 Hz 的表值仅用于敏感性比较。无供应商实测或批次保证。

[材料库总览](docs/images/steel-library.png) · [导入与复现](docs/material-library.md) · [电工钢模型](docs/steel-model.md) · [磁钢模型](docs/magnet-model.md)

## 直接构建

从源码目录运行以下命令。推荐 Node.js 24。网页构建和计算测试不需要安装 npm 依赖，无需外部数据库。

```sh
node workbench/build.cjs
node workbench/release/examples.cjs
node tools/verify.cjs
node tools/test.cjs smoke
```

用 Edge 或 Chrome 打开 `Motor Master v1.1.0-beta.7/beta/Motor Master.html`。同级目录含离线使用手册、七个示例项目、截面 SVG、计算书和校验清单。在 Windows 上执行 [package-web.ps1](tools/package-web.ps1) 可单独打包网页版。桌面版请看 [Windows 构建和自检](docs/windows.md)。用 npm 时也可以运行 `npm run build`、`npm run verify` 和 `npm test`。

## 目录

| 路径 | 内容 |
|---|---|
| [workbench](workbench/) | 页面、计算引擎、磁场求解、材料接口、双语资源、测试 |
| [workbench/windows](workbench/windows/) | 桌面宿主、构建脚本及四套图标 |
| [tools](tools/) | 本地测试、交付校验与 Windows 打包 |
| [docs](docs/) | 快速入门、数据边界、测试方法、截图 |
| [.github](.github/) | 问题模板和只读持续集成检查，无发布步骤 |

## 许可与对应源码

Motor Master 自有代码采用 GNU 通用公共许可证第 3 版（仅此版本，`GPL-3.0-only`）。你可以依照[根目录 LICENSE](LICENSE) 使用、修改和再分发代码。在适用法律允许的范围内，软件按现状提供，不附带任何担保。四套 SVG 标志与派生 ICO 随应用提供，图标说明、第三方资料来源及声明见 [NOTICE.md](NOTICE.md)。

[Windows 打包脚本](tools/package-windows.ps1)在本地生成 `Motor-Master-1.1.0-beta.7-Windows-x64.zip`。包内包含 `LICENSE`、`NOTICE.md` 及与本次构建对应的完整源码 `Source/Motor-Master-1.1.0-beta.7-source.zip`。转发此包时请一并保留源码与声明。若修改程序并分发构建结果，请按许可证标明修改内容和日期，并提供与修改版对应的完整源码及构建脚本。

使用 `node workbench/material-pack.cjs --build` 可单独生成 `dist/Materials`。Windows 上运行 `.\tools\package-materials.ps1` 可生成带生成源码、许可、校验清单及可导入数据的独立 ZIP。Windows 测试包也附有同一份 `Materials/`。

## 如何反馈

本轮重点测试 PMSM 和 BLDC 的工作点换算、绕组布置和项目往返。请按[反馈与贡献指南](CONTRIBUTING.md)提供最小复现步骤、合成输入、单位、预期值和实际结果。安全与隐私问题请按 [SECURITY.md](SECURITY.md) 私下反馈。
