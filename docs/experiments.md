# 电工钢实测数据与计算边界

## 试用方法

打开「参数与资料 → 材料库 → 实验研究库」。选择 UFSC，按方向和应力找样片。可在「比铁损」「实测回线」「幅值轨迹」之间切换，展开表格可查看原始顺序的数据。比铁损页可输入频率与峰值磁密，显示实测值或插值。50 Hz 和 100 Hz 使用各自的测量范围，中间频率仅使用相邻两条曲线的共同范围，越界不计算。

在永磁方案中，打开「损耗与效率」，选择「多频铁损数据表」和实测样片，预览条件后载入，再检查并应用。载入会带入密度、比铁损及来源，磁体、原有磁化曲线、附加损耗与机械损耗需要分别核对。材料库的铁损 CSV 仅含三列。直接导入 CSV 时须自行填入密度与出处。不得把同一部分铁损同时计入合并附加损耗和分项模型。

举例，8 极电机以 1,125 r/min 运行，基波频率是 75 Hz。若齿、轭峰值磁密均在所选试片的两频率共有范围内，可以按对数插值估算比铁损。以 3,000 r/min 运行时为 200 Hz，超出该库范围。高转速工况应取得匹配的试验表。单片试验不能代表冲片、叠压、旋转磁通、谐波及局部温度综合作用下的整机损耗。

## 数据与复核

[UFSC / GRUCAD 数据集 v1](https://doi.org/10.17632/hgzgpcvjxk.1) 由 Silva 等人发布，采用 CC BY 4.0。[配套论文](https://doi.org/10.3389/fenrg.2025.1693237)记录了装置、样片和损耗定义。采用论文表 1 的报告值。TD 的几何尺寸、质量及截面积反算与报告密度存在差异，本版沿用报告密度，并以实测环积分交叉检查。以下为样片条件，不能据此认定等价的国内牌号。

| 取样 | 与轧制方向夹角 | 报告厚度 mm | 报告密度 kg/m³ |
| --- | ---: | ---: | ---: |
| RD | 0° | 0.53 | 7,845 |
| DD | 45° | 0.51 | 8,135 |
| TD | 90° | 0.52 | 8,046 |

每个方向包含无载、压缩和拉伸各 5、10、15、20 MPa 共 9 个工况。UFSC 记录中压为负、拉为正。另一个 Dias 压缩试验采用压力量值，符号见对应说明。项目没有对三个方向取平均，也未把它们作为 27 个商业钢材牌号。

1. 下载作者归档，按公开元数据逐个核对 2,157 份 CSV 的 SHA-256，包含 2,076 条回线和 81 张损耗表。实测每周期点数分别为 1 Hz 的 10,000 点、50 Hz 的 2,000 点和 100 Hz 的 1,000 点。
2. 对每条回线在原始顺序下闭合，按梯形法积分 H dB，取绝对值得到每周期单位体积能量。除以报告密度后，与同方向、应力、频率和最接近峰值的原表 J/kg 比较。磁场强度单位 A/m，磁密单位 T。仅损耗表的 J/kg 乘频率得到 W/kg，不再除密度。
3. 本版筛查要求文件名和目录频率相符，文件名标注磁密与表格差不超过 0.002 T。50/100 Hz 的 B 半峰峰值与表列峰值差不超过 0.002 T，1 Hz 参考回线限 0.01 T。闭环积分所算能量与表值的相对差限 5%。这些是本版的数据筛选阈值，不代表仪器准确度或电机预测误差。
4. 50 Hz 排除 3 条低场积分偏差过大记录，保留 683 点。100 Hz 排除 9 条文件名频率不符及 1 条无对应磁密的回线，保留 588 点。不人为填补缺行。两频共 1,271 个铁损节点，逐点积分相对差中位数约 0.153%，最大 4.779%。求解器复核各频率的单调性、频率间交叉、CSV 往返和边界。查询未测磁密时使用相邻有效节点插值。
5. 1 Hz 存在更多低场偏差及个别损耗表排序、匹配问题。该频率仅保留零应力、核对合格的代表回线，不用于跨频率铁损插值。

## 曲线与导出

每组保留 50 和 100 Hz 下最接近 1 T 的合格回线。零应力另保留这两个频率下最接近 0.5 T 和最高磁密的回线，以及 1 Hz 下接近 0.5 T、1 T 及最高磁密的回线。合计 75 条完整回线、189,000 个原始点。界面和 CSV 都保留测点顺序。

幅值轨迹来自 50、100 Hz 的全部合格回线。每条回线分别计算 (max H − min H)/2 和 (max B − min B)/2。峰值不一定同相。幅值轨迹与动态磁滞回线均不可直接当作静态、单值磁化规律。它们不进入永磁和交流有限元磁化曲线选择器。既有 Modelica 单值拟合和工程估算继续单独提供。

公开材料包 experiments/index.json 提供各记录的出处、单位与相对路径。ufsc 子目录的 .mm-loss.csv 为 Hz、Bpeak T、W/kg 三列。amplitudes.csv 另列表中 Bp、实测半峰峰值、环面积与相对差。cycles 中每行包含采样序号、H 和 B。使用及再分发请保留 [UFSC 许可和改动说明](../third-party/ufsc-notices.txt)。其他试验见 [HEFMAG 硅钢](hefmag.md) 和 [受压钢片及软磁带材](other-experiments.md)。

## 复现

正常构建、测试及材料包复核完全离线。完整源码中运行 `node workbench/test-experimental-materials.cjs` 可核验已内置记录，运行 `node tools/check-experiment-matrix.cjs` 可核验电机设计适配。若需从原始文件重算，可自行从数据集 v1 页面下载整包，使用 Python 3.10 以上标准库运行 `python tools/ufsc-source.py <归档.zip>`，脚本先核对由原站逐文件校验值构成的总摘要，再重新计算。只有显式添加 `--write` 才会覆盖生成模块。

## English

Open standards includes separate experimental samples. The UFSC maps cover 50 and 100 Hz. Use the overlapping measured flux range between frequencies. Power in W/kg is energy per cycle multiplied by frequency. No extrapolation is performed. In a PM design load a measured loss table in the loss editor and verify the separate magnetic law, density and mechanical losses. Dynamic loops and peak loci are for inspection. They cannot represent a single-valued static magnetisation curve. See the attribution files before sharing the CSV tables.
