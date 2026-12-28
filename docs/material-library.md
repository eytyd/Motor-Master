# Motor Master 开放材料库 1.2 / Material library

独立材料包包含 53 条 GPL-3.0-only 工程估算、17 条 Modelica 4.0.0 开源模型记录与 40 条 CC BY 4.0 实验记录，随附离线生成源码、单位、模型边界及各自许可。可用于方案比较与敏感性分析。**包内没有厂家实测表，也没有来自用户本机的材料。**

## 四个入口

入口清单保存在 sections.json。open 按估算和 Modelica 分组，research 指向独立的实验记录，domestic 仅含厂商、牌号和资料地址，local 只标记私有内容不随包收录。110 条公开材料不含 38 个国产牌号索引。

国产商业牌号库可按宝钢、首钢、大地熊、正海磁材或牌号筛选。35W300 等检索词可匹配多家厂商，不能视作等效。可以预览、保存授权申请草稿或跳转至私有库检索，软件不会访问厂商网站、自动发信或将厂商索引作为求解参数。

## 实验研究库

公开材料包的 experiments/index.json 列出四个实验数据集的记录、数据文件、单位和出处。软件提供 27 张 UFSC 多频比铁损表、81 条经核查的实测磁滞回线及其他参考数据。仅 UFSC 的 .mm-loss.csv 用于 50 至 100 Hz 多频铁损，不同频率的可用磁密上限不同，插值限于重叠范围。不跨样片拼接。试片数量不代表新增商品牌号数量。

详细范围和处理过程见 docs/experiments.md、docs/hefmag.md 和 docs/other-experiments.md。共享数据时附 third-party/ 下相应的署名、许可与改动声明。体积功率密度 W/m³、比损耗 W/kg、每周期能量 J/kg 及 J/m³ 分列，不能互换。

## 开源标准库

- 在「开源标准库 → Modelica」检索 Modelica 标准库 4.0.0 的材料记录。5 个电工钢磁化模型取 50 Hz 拟合值，M330-50A 采样止于 1.78 T，另外 4 个止于 2.08 T。7 个通用永磁示例采用线性退磁近似，不能验证高温退磁拐点。5 份静态磁滞表只查看双支数据。M330-50A 具有两种不同用途的记录。
- 在可配对记录中选择另一侧的钢材或磁钢。可以导出组合或在已打开的永磁方案中预览。公开库共 18 种单值钢曲线、47 个磁钢选项。可组成 846 对，是否符合工况由实际计算决定。切换材料后请检查旧的铁损数据是否仍适用。
- modelica.json 独立保存模型记录。其 bh 和 loop 的两列分别为 H（A/m）、B（T）。modelica/steel 及 modelica/loops 的 CSV 使用相反的 B、H 列序，与应用内的 B–H 导入约定一致。loop 包含升降两支，不作为单值钢曲线导入。请保留 third-party/modelica-notices.txt 中的 BSD-3-Clause 许可及声明。
- 仅完整应用提供「用户私有库」功能。独立材料包从内置模型重新生成，不含私有库文件或导入记录。

## 如何试用

1. 在「参数与资料 → 材料库 → 开源标准库 → 工程估算」中搜索 35W270 和 N42SH。右侧磁钢列显示 20 ℃ 下的剩磁中心值，左侧钢材列显示 50 Hz、磁极化强度 J 为 1.5 T 的损耗锚点。相似牌号别名只用于搜索。
2. 打开过永磁方案后，可选择「在当前永磁方案中预览」。也可以先打开「新电机设计 → 查看示例 → 工业伺服」，再进入「材料与磁路」导入 `pairs/N42SH_35W270.mm-material.json`。预览或关闭对话框不更改项目。
3. 按需对比两种磁钢的剩磁温度曲线、两种电工钢的 B-H 曲线和同频铁损。磁钢有低、中心、高三种假设。温区用于计算温度系数，不能作为允许的最高使用温度。
4. 选择同步钢材密度与铁损后「应用并重算」。若想使用自己的实测铁损表，请不要覆盖它。也可在「损耗与效率」中单独导入 `steel/35W270.mm-loss.csv`，填写密度和来源。更换材料后请再次检查工作点、铁损范围和驱动限制。
5. 需要保留工作温度、机械损耗、绕组与工况时，导出整个项目。材料组合 JSON 只保存磁钢参数、来源、温区和磁化曲线。铁损另存为 CSV。

## 收录内容

| 类别 | 候选 | 数据性质 |
| --- | --- | --- |
| 无取向电工钢 | 35W230、35W250、35W270、35W300，50W350、50W400、50W470、50W600、50W800、50W1300 | 仅采用厚度与损耗等级的标识含义，B-H 与损耗由 MM-NOES-1 生成 |
| 无厂牌薄片假设 | MM-020、MM-015、MM-010 | 厚度分别为 0.20、0.15、0.10 mm，不能按同厚度直接替代实物 |
| 钕铁硼 | 36 个 N、M、H、SH、UH 系列选项 | MM-Br-1 线性回复模型。同能级后缀只改变模型温区 |
| 钐钴、铁氧体 | SmCo5、Sm2Co17、Y30、Y35 | 材料族的假设值，不含抗退磁能力计算 |

13 种钢材共有 598 个 B-H 节点、205 条分频曲线及 4,206 个铁损节点，均含原点。40 个磁钢选项对应 12 个中心剩磁值。模型有意保留不同温区，名称不能证明某个牌号的供货情况。若比对结果相同，请先核对温度与能级。

50W、35W 和薄片三组模型的表格频率分别为 10–1,000 Hz、10–1,500 Hz 和 10–3,000 Hz。**高于 400 Hz 仅供敏感性比较**。各频率的可用磁密上限不同，超出表格范围不外推。使用实际材料数据前请自行核实适用频率、温度、叠压和加工条件。不要依据估算库单独决定材料采购、定型或温升裕量。

## 包内文件与复现

- `catalog.json` 为含单位、假设、版本、来源和许可的工程估算快照，`magnets.csv` 是便于筛选的磁钢汇总。这两个文件都不是单个材料组合的导入格式。
- `steel/*.bh.csv` 按 B（T）、H（A/m）排列。对应的 `*.mm-loss.csv` 依次为频率（Hz）、磁密峰值（T）与比损耗（W/kg）。独立 CSV 不含元数据，分发时请保留配套说明和许可。
- `pairs/` 提供四套示例组合。模型推导及适用范围详见 `docs/steel-model.md` 和 `docs/magnet-model.md`。
- 在独立材料包根目录，用 Node.js 24 执行 `node workbench/material-pack.cjs --verify`，即可不联网重新计算并逐文件核对。执行 `node workbench/material-pack.cjs --build` 可在 `dist/Materials` 再生成完整材料包内容。

本包的自编工程估算模型、估算数据、源码和说明采用 GPL-3.0-only，全文见根目录 LICENSE。公开资料仅作命名、单位和方法依据，原文及厂商表格未随包复制。场解使用的四条参考曲线另有许可说明，其中 M350-50A 与本包同取自 Modelica。用户导入的材料及其使用权限由用户管理。

## English

This library contains 40 experimental records under CC BY 4.0, GPL-3.0-only engineering estimates and 17 Modelica 4.0.0 records under BSD-3-Clause. Modelica JSON uses H, B axes (A/m, T), while its CSV uses B, H. Keep third-party/modelica-notices.txt with the data. Static loops are for inspection only. It includes 10 W-class steel scenarios, three hypothetical thin strips, and 40 magnet options with 12 distinct central remanence values. No vendor catalogues or personal records are bundled. See LICENSE and the two model notes under `docs/`.

Use the Material library tab to browse pairs. In a PM design import a JSON file from `pairs/`, check the magnet temperature and optionally enable the matching steel loss table before applying. Loss CSV files are separate. Above 400 Hz use the estimates for sensitivity studies only. Verify measurements, operating limits and demagnetization separately. The suffix does not predict coercivity. With Node.js 24, run `node workbench/material-pack.cjs --verify` from the extracted library to check the regenerated files offline.
