# 权利与资料说明 / Notices

## Motor Master · GPL-3.0-only

原作者及贡献者保留各自的著作权。除另有标注的内容外，本项目的自有程序代码、构建脚本、测试、自编文档和示例采用 GNU 通用公共许可证第 3 版（仅限第 3 版，SPDX 标识为 `GPL-3.0-only`）。你可以依据[许可证全文](LICENSE)使用、修改和再分发。软件按原样提供，在适用法律允许的范围内不提供任何担保，包括适销性和特定用途适用性的担保。

Copyright remains with the respective authors and contributors. Except where separately identified, Motor Master's original source code, build scripts, tests, original documentation and examples are free software under the GNU General Public License, version 3 only (SPDX `GPL-3.0-only`). You may redistribute and modify them under the terms in [LICENSE](LICENSE). The program is provided WITHOUT ANY WARRANTY, including the implied warranties of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE, to the extent permitted by applicable law.

## 对应源码 / Corresponding source

Windows 包内的 `Source/` 目录包含与程序对应的完整项目源码、构建脚本和说明。转发软件时请保留许可与第三方声明。分发修改过的二进制文件时，请按 GPL 第 3 版第 5、6 条标明变更和日期，并提供与该版本对应的源码。项目的具体版本见 package.json。

The Windows bundle includes the matching source archive and build instructions under `Source/`. Keep the license and relevant notices when redistributing. For modified distributions, document the changes and dates and supply corresponding source as required by sections 5 and 6 of GPLv3.

## 标志 / Marks

四套 SVG 标志和对应 ICO 经项目方确认可随软件再分发。此声明未另行授予将这些标志用作其他产品品牌的权利。

The project owner confirmed redistribution of the four SVG marks and matching ICO resources with this software. No separate permission to use the marks as branding for other products is granted here.

## 实验数据 / Experimental datasets · CC BY 4.0

实测数据按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 单独提供。分发时请保留作者、来源、许可、改动说明及适用声明，单独共享 CSV 时也请附相应说明。原作者或机构没有为本软件背书。未附原论文图表、原始软件或商业材料数据库。

Keep author credits, source, licence and changes with data redistributions. No endorsement is implied. Attribution and conversion details for the four included sources are available below.

- [UFSC / GRUCAD](third-party/ufsc-notices.txt)
- [HEFMAG 硅钢 / FeSi](third-party/hefmag-notices.txt)
- [Dias 等 / Compression](third-party/stress-notices.txt)
- [HEFMAG 带材 / Ribbons](third-party/ribbon-notices.txt)

## Modelica Standard Library 4.0.0 · BSD-3-Clause

开源标准库中的 17 条记录来自 Modelica Standard Library 4.0.0。版权、使用条件、免责声明和变换说明见 [Modelica notices](third-party/modelica-notices.txt)。随源码或二进制分发时均须保留相关声明。永磁示例不代表特定供应商牌号。

The Modelica fits, static hysteresis loops and magnet examples retain their BSD-3-Clause notices. See the linked file for copyright, conditions and disclaimers. Retain those notices in source and binary redistributions.

## 开放材料库 / Generated material library

Motor Master 的 MM-NOES-1 和 MM-Br-1 模型、自编生成程序、估算数据及说明按 GPL-3.0-only 提供。模型将常用名称作为检索和估算输入。工程假设与单位换算详见 [电工钢模型](docs/steel-model.md) 和 [磁钢模型](docs/magnet-model.md)。参考链接不构成对外部出版物或厂商资料的再许可。材料包不包含厂商数据表、商标图形、旧版专属拟合及用户导入数据。用户提供的内容不会因导入而被项目自动授权。

The MM-NOES-1 and MM-Br-1 generators, original documentation and generated engineering estimates are distributed under GPL-3.0-only. Public grade labels aid search and model selection. External publications and user imports remain outside this grant. The standalone material pack contains no vendor tables or third-party field curves.

## 第三方曲线

[声明和许可全文](third-party/field-data-notices.txt) 随源码保留，同时内嵌于工作台和计算线程。下列许可只适用于对应第三方内容。

| 来源 | 用途与改动 | 许可 |
|---|---|---|
| [Pyleecan 1.4.1](https://pypi.org/project/pyleecan/1.4.1/) | M235-35A 磁化参考数据，调整列顺序 | Apache-2.0 |
| [Modelica Standard Library 4.0.0](https://github.com/modelica/ModelicaStandardLibrary/tree/v4.0.0) | M350-50A 50 Hz 模型采样，用于磁场计算 | BSD-3-Clause |
| [Steentjes 等，2017](https://doi.org/10.1063/1.4975135) | 利用表 I、II 的拟合参数生成单值磁化曲线 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

线规工具按项目规则生成标称尺寸，所列标准号仅供查找。30 组交流算例为求解器的数值输入，未附对照软件、外部计算结果或商业模型文件。示例采用计算值和合成数据，无实物性能认证。

## Windows

Windows 构建需要 Microsoft Edge WebView2。源码不含 Microsoft SDK 或运行时二进制。Windows 测试包的 `WebView2/` 目录应保留对应 SDK 的 LICENSE.txt 和 NOTICE.txt。第三方组件遵循各自的许可。

This source tree excludes the Microsoft SDK binaries, external reference databases and manufacturer material catalogs. The Windows bundle includes the WebView2 SDK notices. Preserve the applicable third-party notices when preparing a distribution.
