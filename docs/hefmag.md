# HEFMAG 硅钢回线与体积损耗

本库收录两块 FeSi 试片在 50 Hz 下的六组实测回线，用于查看动态磁滞和对照体积损耗。NO 为无取向硅钢，GO 为取向硅钢。原始文件没有标明商业牌号，不能据此认定某个国产牌号等效。

## 来源与适用范围

Massimo Pasquale（INRIM），[EMPIR 19ENG06 HEFMAG hysteresis loops NO and GO dataset example](https://doi.org/10.5281/zenodo.5910893)，Zenodo，第 1 版，2022-01-27。[原始记录和数据包](https://zenodo.org/records/5910893)采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。测量与换算数据继续使用同一许可。再分发时保留作者、出处、许可链接及变换说明，见 [归属声明](../third-party/hefmag-notices.txt)。

随附 PDF 说明测试按 IEC 60404-2 进行，使用 700 匝爱泼斯坦方圈。无取向试片厚度为 0.2 mm。取向试片在图 2 内标作 0.3 mm，图注却写 0.2 mm，程序留空。图 1 的说明还列出更低的极化幅值，但 NO.dat 中只有三组数据。程序仅使用实际提供的数据。

两块试片均未给出密度。这里保留 W/m³，不能当作 W/kg 输入电机铁损模型。50 Hz 动态回线包含该工况下的综合磁损信息，无法仅据此分离各项损耗，也无法推算高频 PWM 工况。每个场强在一个周期中可能对应多个磁密，故不输入单值磁化曲线求解器。

## 变换与校验

- 每个文件用单独一行双破折号分隔三个周期，每周期 4,000 点。原始两列依次为磁场强度 H（A/m）和磁极化强度 J（T）。程序保留采集顺序、精度和所有点，仅规范文件换行。
- 按 `B = J + μ₀H` 换算磁通密度，取 `μ₀ ≈ 4π × 10⁻⁷ H/m`。原始 `loopJ` 与派生 `loop` 都以 H 为首列。峰值取各列绝对值的最大值，标签中的极化幅值取近似值。
- 沿采样顺序计算闭合线积分 `w = ∮ H dJ`，每段用两端 H 的平均值乘以 J 的变化量，包含最后一点至第一点。六个原始周期积分方向一致。由于闭合回路上 `∮ H dH = 0`，换算后应满足 `∮ H dB = ∮ H dJ`。
- 单位体积周期损耗 `w` 的单位为 J/m³，体积功率损耗 `Pᵥ = 50w` 的单位为 W/m³。测试独立使用多边形面积公式复核 H–J 和 H–B 两种回线，并与直接读取原始文件进行高精度求和的结果对照。没有外推、平滑、降采样或自动补入材料参数。

| 文件及组号 | 峰值 J（T） | 峰值 B（T） | 周期损耗（J/m³） | 50 Hz 体积损耗（W/m³） |
|---|---:|---:|---:|---:|
| NO 1 | 0.500689 | 0.500763 | 45.999 | 2,299.93 |
| NO 2 | 0.999117 | 0.999254 | 144.722 | 7,236.10 |
| NO 3 | 1.509224 | 1.511166 | 345.472 | 17,273.59 |
| GO 1 | 1.499782 | 1.499805 | 114.556 | 5,727.79 |
| GO 2 | 1.700114 | 1.700166 | 152.100 | 7,604.99 |
| GO 3 | 1.800803 | 1.800951 | 188.445 | 9,422.26 |

表中小数位供计算复核，不代表仪器测量不确定度。不同试片的实际峰值和取向不同，不能只凭近似幅值直接比较牌号优劣。

## 离线复现

日常构建读取内置数据。以下两项校验在项目根目录离线运行。

```sh
node tools/hefmag-source.cjs
node workbench/test-hefmag-data.cjs
```

如需复核上游原件，可从上述 Zenodo 记录取回第 1 版 ZIP。发布页列出的 MD5 为 `2ae32cfbcf0841e4a320d0adaf4e6355`，本次核对的 SHA-256 为 `062b143310370de0d2edd54f8188a4d45d9e5928cb0f7781a27893e3f6211862`。将其解压至独立目录，无需加入 Git 仓库。工具逐一核对 NO.dat、GO.dat 和说明 PDF 的 SHA-256。`--write` 仅用于用已校验的源文件重建模块数据区与归属声明。

```sh
node tools/hefmag-source.cjs --check path/to/extracted-data
node tools/hefmag-source.cjs --write path/to/extracted-data
```

## English summary

Six measured 50 Hz cycles from two FeSi specimens are available for inspection. Each has 4,000 original H–J pairs. Motor Master converts J to B point by point, computes the energy per cycle from the closed line integral, and reports power per unit volume at the measured frequency. The records do not provide density or a single-valued magnetisation law. The GO thickness is left unspecified because the source figure and its caption disagree. The data remain under CC BY 4.0 with the [attribution and adaptation notice](../third-party/hefmag-notices.txt).
