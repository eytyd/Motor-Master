# Motor Master 入门 / Quick start

**1.1.0-beta.7 · 首个公开测试版**　界面显示「Beta 测试版」。本构建包含四类电机设计流程，未装载外部资料库和厂商材料目录。

两个应用压缩包的根目录均有 **Motor Master 使用手册.html**，可以离线搜索操作步骤、查看截图与对照算例。仓库读者也可以阅读[详细使用手册](user-guide.md)。

## 第一次运行

直接用 Edge 或 Chrome 打开构建好的 **Motor Master.html**。Windows x64 测试包也可以解压后运行 **Motor Master.exe**，需要 .NET Framework 4.8 和 WebView2 Runtime。初始语言为英文，在顶部选择中文。应用本地运行。首次构建 Windows 版可能需要下载 SDK。

1. 选「新电机设计」→「查看示例」→「工业伺服」。观察截面和候选表，记录当前母线电压、功率、转速、外径以及所选方案。试改电压后查看候选变化。
2. 点「返回设计参数」或按 Esc。「填入示例」会填写当前表单。「查看示例」会直接打开一个方案并保留手动输入。「继续编辑」可重新进入已有方案。
3. 自建永磁同步电机可试填 1,000 W、3,000 r/min、48 V，点「生成永磁方案」并填写 100 mm 最大外径。转矩与功率可择一填写。永磁方案使用直驱工况。无刷直流以带载母线电压为准，六步驱动按理想换相建模。
4. 三相异步和同步磁阻可试填 2,200 W、400 V 线电压、50 Hz、4 极、8 A，选择内转子，核对三相 Y 接等假设。灰色机型和转子结构尚在开发中。旧稿可查看和导出。
5. 对表贴式永磁方案可用「带入手动复核」核对工作点、绕组和槽满率。「带修改回方案」会重新计算。保存项目，再导出 .motor.json 备份。浏览器、桌面版和不同构建的本机存储可能不同。
6. 导入项目会替换当前草稿。切换版本或测试导入前请导出备份。不要向问题报告附上客户数据、实测原件、私人文件路径或未获授权的图纸。

## 试用材料库

在「开源标准库」切换工程估算和 Modelica。在「实验研究库」查看 40 条实测记录。试试 UFSC RD · 0 MPa 的 50 Hz 回线或比铁损查询。需要带入计算时，在永磁方案的「损耗与效率」中选择多频铁损实测表。核对范围、密度和已有磁化曲线，详见[实测数据指南](experiments.md)。在「开源标准库 → Modelica」选中 M350-50A 后配对磁钢，即可导出公开组合或在当前永磁方案中预览。静态磁滞回线单独查看。

在「国产商业牌号库」可查找厂商资料、生成本地申请草稿，不含原厂参数。选择「用户私有库」导入已获使用授权的 .mdb 或 .amat 文本文件。确认后，记录仅存于本机应用或浏览器。私有试算不更改已打开的项目，也不会进入公开导出。详见[私有库指南](private-materials.md)。

在「参数与资料 → 材料库」搜索 N42SH 和 35W270。打开过永磁方案后可直接预览，也可在「材料与磁路」内选择和对比。默认不会覆盖已有铁损设置。勾选同步铁损再应用时，请核对已有损耗，避免重复计算。Windows 包的 `Materials/pairs/` 内附四套可导入组合。详见[材料库指南](material-library.md)。

「工程估算」中的数据均为估算。材料牌号供检索，不代表实测。铁损超过 400 Hz 时仅作敏感性对比。

## 如何看待结果

示例用于熟悉操作、比较候选和检查计算流程。磁化曲线、铁损、散热、温升、退磁和结构强度需要按实际材料与工况独立核对。交流有限元默认使用 Modelica M350-50A 拟合曲线，结果可能与采用厂商曲线的本地完整版不同。遇到不收敛、超出模型范围或无候选时，先核对单位与约束，保留原始输入和错误信息。不要据此直接安排制造或通电试验。

## 许可与源码

Motor Master 自有代码采用 [GPL-3.0-only](../LICENSE)。在适用法律允许的范围内，软件不附带任何担保。图标与第三方资料说明见 [NOTICE.md](../NOTICE.md)。Windows 测试包中的 `Source/Motor-Master-1.1.0-beta.7-source.zip` 包含对应的完整源码和构建脚本。反馈时请提供版本、机型、输入单位、复现步骤和预期结果。

## English

Open **Motor Master.html** in Edge or Chrome, or run the extracted Windows x64 app with .NET Framework 4.8 and WebView2 Runtime. Choose **New motor design → Browse examples → Industrial servo**. Change the bus voltage and compare candidates. Use **Back to inputs** or Esc to return. **Fill example** populates the form. **Browse examples** opens a design while keeping your form inputs.

Start a PMSM design with 1,000 W, 3,000 rpm, a 48 V DC bus and a 100 mm maximum diameter. For BLDC, use the loaded bus voltage. The six-step drive assumes ideal commutation. For cage induction and synchronous reluctance, try 2,200 W, 400 V line voltage, 50 Hz, four poles and 8 A, with an inner rotor. Check the winding assumptions. Unavailable types are grayed out. Export a .motor.json backup before importing another project.

Use the Material library tab to browse 13 steel and 40 magnet scenarios. Open standards also has 17 Modelica records. Research data contains 40 experimental records. Chinese grades is a supplier reference index. Verified UFSC loss maps are limited to the measured 50 to 100 Hz range. The private library accepts authorised .mdb and .amat text data locally and runs separate PM trials. The build excludes vendor tables and private records. The AC field solver defaults to a Modelica M350-50A fit. Check results independently against actual materials, thermal and mechanical limits and measurements. Do not use these estimates as manufacturing or commissioning approval.

Motor Master's own code uses [GPL-3.0-only](../LICENSE). The software comes without warranty to the extent permitted by applicable law. See [NOTICE.md](../NOTICE.md) for icon and third-party information. The Windows package includes the complete corresponding source and build scripts in `Source/Motor-Master-1.1.0-beta.7-source.zip`. Include the version, motor type, units, steps and expected result when reporting a problem.
