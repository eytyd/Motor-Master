# 磁钢工程估算库 · MM-Br-1

在缺少自有试验数据时，可按常用名称选择磁钢，比较剩磁变化对反电势、相电流和铜损的影响。磁钢参数由 [pm-magnet-db.js](../workbench/pm-magnet-db.js) 离线生成。每个选项都标为工程估算。**选项名称不能证明某家产品的性能、耐温或退磁裕量。**

## 40 个选项，12 个中心剩磁值

| 材料 | 选择名称 | 磁能积试算值 | 剩磁温度系数 α（%/℃） | 模型温区（℃） |
| --- | --- | --- | ---: | --- |
| 钕铁硼 | N35、N38、N40、N42、N45、N48、N50、N52 | 取数字部分，单位 MGOe | −0.11 | 20～80 |
| 钕铁硼 M、H | 上述 8 个名称各加 M 或 H | 同能级共用 | −0.11 | M 20～90，H 20～100 |
| 钕铁硼 SH、UH | 上述前 6 个名称各加 SH 或 UH | 同能级共用 | −0.11 | SH 20～110，UH 20～120 |
| 钐钴 | SmCo5、Sm2Co17 | 分别假设 20、28 MGOe | −0.04 | 20～120 |
| 永磁铁氧体 | Y30、Y35 | 分别假设 30、35 kJ/m³ | −0.20 | 20～100 |

这些名称便于检索国内常用材料。可参阅[英洛华的钕铁硼简称](https://www.innuovo-mag.com/product/13995.htm)、[杭州永磁的钐钴材料分类](https://www.china-hpmg.com/product01.html)和[上海磁建的铁氧体简称](https://www.cj-magnet.com/cn/pro-121.html)了解市场上的命名习惯。选项未绑定厂商、产地、国家标准合格证或批次。钐钴化学式不能唯一确定磁能积。Y 系列的数字仅用来设置模拟工况。

钕铁硼后缀通常与矫顽力分级有关。当前线性模型没有矫顽力输入，后缀仅改变程序允许的温度区间。例如 N42 和 N42SH 在 60 ℃ 采用相同的磁性参数。**不可用两个选项的计算差值判断抗退磁能力。** 表中温区由本项目选定，用于限制线性近似，超出范围会停止该项计算。实际材料可能在区间内就发生不可逆退磁。铁氧体还需独立检查低温工况。

## 如何复算

1. 取表中的磁能积试算值 `W`，统一换算为 J/m³。按 [NIST 的磁学单位换算](https://www.nist.gov/system/files/documents/pml/electromagnetics/magnetics/magnetic_units.pdf)，计算中采用 `1 MGOe ≈ 100000/(4π) J/m³`，以及 `1 kJ/m³ = 1000 J/m³`。
2. 对第二象限采用直线近似 `B = Br + μ₀ μᵣ H`，令 `−BH` 取最大值，得到 `Br20 = √(4 μ₀ μᵣ W)`。本项目取 `μ₀ ≈ 4π × 10⁻⁷ H/m`，各材料统一假定相对回复磁导率 `μᵣ = 1.05`。直线假设和磁能积的关系见 [Measuring the Magnetic Properties of Permanent Magnets，第 5 页](https://www.arnoldmagnetics.com/wp-content/uploads/2021/11/White-Paper-Measurement-07.23.2021MS2a4.pdf#page=5)。
3. 将中心剩磁四舍五入到 0.001 T，再将中心值的 3% 四舍五入到 0.001 T，作为上下扰动量。低、中、高三种情景仅用于敏感性分析，不能当作供货公差、上下限或统计置信区间。
4. 在允许温区内应用 `Br(T) = Br20 × [1 + α × (T − 20) / 100]`。使用磁钢温度，绕组温度另填。表中 α 是本项目采用的材料族常数。关于可逆温度系数与矫顽力温度系数的区别，参阅 [Arnold 技术说明 TN 0303](https://www.arnoldmagnetics.com/wp-content/uploads/2017/10/TN_0303_rev_150715.pdf)。

以 N42SH 为例，42 MGOe 约为 334.2 kJ/m³。中心剩磁为 1.328 T，两个扰动值为 1.288 T、1.368 T。80 ℃ 时中心情景的计算剩磁约为 1.240 T。多位小数便于复查算法，不能据此推断材料的测量精度。

## 带入方案与再分发

选择磁钢并载入后，原有铁心 B-H 曲线仍然保留。要让温度修正参与计算，请使用铁心 B-H 曲线模式。快速初算直接采用用户给定的工作温度下剩磁。导出材料组合时会记录选项、情景、版本、温区及数值，项目另存工作温度。定型前应以实际磁钢的退磁曲线、工作点和样品试验复核。

本项目的模型、生成代码、生成的工程估算和自编说明按 [GPL-3.0-only](../LICENSE) 分发。外部链接只用于说明名称、单位和物理原理。仓库未收入供应商磁钢表格、退磁曲线、产品文档或其他材料软件的数据库。用户导入的资料仍按原有授权处理，分享组合或电机项目之前应核实其中各项数据的再分发权限。

在仓库根目录运行 `node workbench/test-pm-cn-magnets.cjs`，可核对 120 种情景、模型温区、来源识别、材料 JSON 往返以及两种永磁驱动模式。

## English summary

MM-Br-1 offers 40 named estimates with 12 distinct central remanence values. The linear recoil model uses the assumed energy product and a relative recoil permeability of 1.05. Low and high scenarios shift the central Br by approximately 3% for sensitivity checks. At a given NdFeB energy level, suffixes only restrict the temperature interval of the calculation. Verify coercivity, knee points, actual temperature limits and irreversible demagnetization independently. The original model and generated estimates use GPL-3.0-only. Check separate redistribution rights for any user-imported data.
