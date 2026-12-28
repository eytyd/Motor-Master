# 本机私有材料库 / Private materials

在 **参数与资料 → 材料库** 打开四个入口。开源标准库、实验研究库及国产商业牌号索引来自软件内置文件。只有「用户私有库」会按需打开导入数据库。

## 从文件导入

请分别核实跨软件使用、拟合、公开系数和重建曲线的权限。商业软件预置数据还需核实是否允许开发或验证类似软件。私有库只提供存储隔离，不扩大使用许可。

1. 先确认有权在本软件中使用所选记录。请使用自己的测试资料或取得授权的文本文件。只选需要的材料，保留原始文件和来源凭证。
2. 打开「用户私有库」，选择「导入 .mdb / .amat」。预览会列出可用记录、数据类型与解析提示。可全不选，再勾选需要的条目。
3. 点击「保存到本机」才会写入。相同来源和名称的重复项会跳过，不会替换原数据。重命名、删除、清空仅作用于此私有库。要保留新旧两版，可先给旧版改名，再导入新版。
4. 按材料名称或来源搜索，核对字段、单位及曲线。多温度曲线可切换显示。完整的磁钢或单值钢材记录会显示配对选项。当前有永磁方案时，用它的输入试算。没有时使用工业伺服示例。试算单独生成候选，列表首项可能与原方案的槽极或绕组不同。

## 格式与限制

- Motor-CAD 的普通文本 `.mdb` 使用 INI 结构。读取可识别的静态磁钢、B–H、铁损表和物性字段。[格式说明](https://ansyshelp.ansys.com/public/Views/Secured/MotorCAD/v252/en/Motor-CAD_UG/MotorCAD/topics/solids_database_file_format.html)
- Maxwell 的文本 `.amat` 支持常见分段格式和 Coordinate、Points 两种 B–H 写法。读入的温度及材料字段以预览和详情为准。遇到无单位的曲线轴，按提示核对 H 的 A/m 和 B 的 T。导入器不执行表达式、变量或脚本，不调用商业软件。[Maxwell 材料导出说明](https://ansyshelp.ansys.com/public/Views/Secured/Electronics/v242/en/Subsystems/Maxwell/Content/ExportingMaterialstoaLibrary.htm)
- 每个文件最多 16 MiB、4,096 条材料。不支持 Access 二进制数据库、Granta、加密数据或其他专用库。无法识别的字段不保证保留。请勿将原文件交由本软件覆盖或替换。
- 试算只接受从原点严格递增的单值钢材 B–H 数据，磁钢须有 20 °C 剩磁、剩磁温度系数和回复相对磁导率。缺少字段、静态回线、多温度曲线、退磁曲线和单独的损耗系数仅供查阅。不自动补全参数或假定牌号等价。
- 试算使用 B–H 模型，默认不读取原项目的分项损耗。若选择使用配对钢材的有效铁损表，使用齿部峰值法，摩擦与风阻项取零。试算保留原输入的附加损耗，需核实其是否已包含铁损。结果仅供初选。

## 本机存储

软件将所选材料的规范化记录保存至当前配置的 IndexedDB，数据库名为 `motor-master.private-materials.v1`。不保存原文件副本或路径，不扫描本机软件目录，不上传，不自动写入项目、报告、草稿、材料包或源码。私有库没有公开导出按钮。操作系统账户和设备访问权限仍然重要，数据库没有额外的应用层加密。

Windows 桌面程序使用当前用户的 WebView2 配置。独立 HTML 使用打开它的浏览器存储，两者不共享数据库。更换配置、移动 HTML、使用隐私窗口、清理站点数据或浏览器回收空间都可能导致无法访问原记录。保留原文件。删除单条或清空仅移除应用内记录，不会删除原始文件。

永磁方案编辑器原有的手动输入及组合 JSON 仍然属于项目数据，保存项目或导出时会随项目写出。需要隔离的数据只在「用户私有库」中使用。软件支持导入不代表获得外部材料的转换或再分发权。

## English

Open **Material library → Private • local**, choose an authorised Motor-CAD INI .mdb or Maxwell text .amat, review the warnings, select records and save locally. Files are limited to 16 MiB and 4,096 records. Protected data, Access files, executable formulas and Granta are unsupported. Original files are never modified. Duplicate names within a source are skipped. Rename an old record before importing a new version alongside it.

A trial uses a copy of the current PM inputs or the servo example. It regenerates candidates and shows the first result without updating the project. A selected loss table uses the tooth peak method and zero friction and windage. Check the retained additional loss to avoid counting iron loss twice.

Selected records stay in IndexedDB for this app or browser profile. They are not uploaded or included in project exports, reports or packages. Browser and desktop profiles are separate. Storage is not encrypted by this app. Keep original files because clearing site data removes local records. Values pasted into the separate PM editor and imported pair JSON files remain part of exportable project data.
