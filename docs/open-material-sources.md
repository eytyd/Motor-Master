# 电机材料开放数据选源记录

Beta 6 于 2026-12-28 在五份候选数据中选用四份的可验证部分。已收录的数据见[电工钢铁损](experiments.md)、[硅钢回线](hefmag.md)和[压应力与带材](other-experiments.md)。下表保留每份原始数据的范围，其中部分频率、样片和工况不纳入程序。

已采用的 Modelica、Pyleecan 和 Steentjes 等来源见[材料库说明](material-library.md)、[Modelica 声明](../third-party/modelica-notices.txt)和[场解数据声明](../third-party/field-data-notices.txt)。本版自有代码采用 GPL-3.0-only，第三方资料保留各自许可。

## 已核查的实测数据

下表各链接均指向数据集发布页，页面标注的许可为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.zh-hans)。第一项同时提供电机用无取向电工钢的回线和损耗数据。

| 数据集与版本 | 可取用的内容 | 使用边界 |
| --- | --- | --- |
| [巴西 UFSC / GRUCAD 无取向电工钢，v1](https://data.mendeley.com/datasets/hgzgpcvjxk/1) | 单片试验，沿轧制方向、45° 和横向。1、50、100 Hz，峰值磁密 0.05 至 1.5 T，含拉伸及压缩条件下的 B–H 回线和损耗 CSV | 保留方向和应力。原始损耗标注 J/kg，已核对为每周期能量，乘以频率换算为 W/kg。不可外推为高频铁损或直接改标为国产牌号 |
| [HEFMAG / INRIM 硅钢回线样例，v1](https://zenodo.org/records/5910893) | 无取向与取向硅钢的磁滞回线样例，可用于校验回线积分、符号和损耗单位 | 先辨明测量轴及测试条件。回线保留原始采样次序，不能按磁场强度排序后直接用作单值磁化曲线 |
| [Dias 等，未涂层电工钢受压试验，v2](https://data.mendeley.com/datasets/fb6jp8t374/2) | 1.7 T、60 Hz，含不同压力的试验和均值表，可比对损耗、矫顽力和剩磁变化 | 适合检验应力影响，单一磁密与频率无法确定整张多频损耗表 |
| [HEFMAG，非晶与纳米晶带材，v1.0.0](https://zenodo.org/records/8292861) | 钴基非晶与 Finemet 类纳米晶带材的磁损耗、复磁导率测量，项目覆盖直流至 1 GHz | 保留带材厚度、热处理、各向异性与测量方法。适合相应软磁材料研究，不可直接代替叠片硅钢 |
| [北京科技大学，激光粉末床熔融钕铁硼，v3](https://data.mendeley.com/datasets/cpjcn35wpy/3) | 增材制造钕铁硼的组织与表征研究资料 | 原档中的第三方报告未提供本软件需要的常规烧结牌号多温退磁表，本版不收录。 |

CC BY 4.0 允许按条款复制、改编和分发。若选用，应随数据保留作者、数据集名称、版本、来源、许可链接及已提供的声明，注明单位转换、筛选与拟合等改动，检查文件内第三方例外。源码包和二进制包都要能找到这些说明。

## 还需核对数据文件许可的项目

| 项目 | 已查到的依据 | 采用建议 |
| --- | --- | --- |
| [PyAnsys 示例数据仓库](https://github.com/ansys/example-data) | 仓库根目录有 [MIT 许可](https://raw.githubusercontent.com/ansys/example-data/main/LICENSE)。[官方永磁同步电机示例](https://github.com/ansys/pyaedt-examples/blob/main/examples/low_frequency/motor/aedt_motor/pm_synchronous.py)引用 30DH 20 ℃ 和 Arnold N30UH 80 ℃ 两个文件 | 可参考 [30DH 的 H、B 表头](https://raw.githubusercontent.com/ansys/example-data/main/pyaedt/nissan/30DH_20C_smooth.tab)。纳入原表前核实具体版本、厂商资料权利及磁钢使用的矫顽力偏移。此仓库的许可不适用于商业安装库 |
| [FEMM 5](https://github.com/dcm3c/femm-qt) | 主程序采用 MIT，求解器采用 GPL-3.0-or-later。[材料出处](https://femm.info/doku/doku.php?id=provenance)说明部分 B–H 模型使用多家供应商数据拟合 | 适合参考无取向硅钢、钕铁硼与钐钴的拟合方法。另核 matlibs 文件的权利范围。[旧版许可](https://www.femm.info/doku/doku.php?id=License)与新版有别 |
| [帕德博恩大学材料库](https://github.com/upb-lea/materialdatabase) | 仓库标注 GPL-3.0，区分自测值与厂商资料，主要面向 100 kHz 至 3 MHz 的软磁铁氧体 | 可筛选自测记录做高频模型验证，厂家手册与工具导出数据逐项核对 |
| [普林斯顿 MagNet](https://github.com/PrincetonUniversity/magnet) 和 [DTU MagTense](https://github.com/cmt-dtu-energy/MagTense) | 前者的代码仓库采用 MIT，面向电力电子磁芯损耗。后者为 GPL-3.0 微磁学与静磁学计算框架 | 参考测试方法、数值模型时，单独查外部数据下载页及文件许可。两者均不能直接补足国产永磁牌号的退磁曲线 |

## 国产材料仍需补齐的证据

本次未找到同时明确对外再分发权、牌号与测试条件的国产 35W、50W 全套实测表，也未确认有 Ankey N38H、N40H 可公开的分温度退磁数据。后续优先向生产商或试验单位取得可再分发的原始表及授权。只允许内部使用的资料，在许可涵盖本软件及目标用途时才可导入私有库。

入库前至少核对以下条件。

- 电工钢保留牌号、厚度、密度、取样方向、热处理、试验方式、频率、峰值定义以及 B 和磁极化强度 J 的区别。
- 永磁体保留厂家、牌号、工艺、温度、磁化方向及第二象限 B–H 或 J–H 曲线。分别记录 HcB 和 HcJ，标量剩磁与温度系数不足以确定不可逆退磁拐点。
- 数据与声明一起存档，保留版本、来源地址、文件校验值、转换代码和复核记录。原始数据与拟合模型使用不同标识。

## 第二轮复核 · 国产样片与可申请的数据

对照现有实验库和首批调研清单做了去重。下表是补充检索结果。开放论文只覆盖许可明确的正文、表格和图，不自动覆盖作者尚未发布的原始实验文件。核实测量、仿真及外部引用是分开进行的。这里的候选项未作为已验证的求解器材料载入。

### 国内科研和企业合作

| 来源 | 有依据的使用方式 | 还要向作者申请什么 |
| --- | --- | --- |
| [首钢智新、北京理工等，Machines 2026](https://www.mdpi.com/2075-1702/14/5/538) | 3 种硅钢各 2 个磁密对照点。30SW1500 用文中值，30SWH1500、25SWYS900 可根据文中差值计算。图 3 覆盖 50、100、200、400、1000 Hz | 向文章数据可用性声明中的通讯作者索取实测 H、B 和分频损耗原始点，明确改编和再分发权 |
| [高强无取向硅钢，Materials 2024](https://www.mdpi.com/1996-1944/17/9/1936) | 35AHS500 与 35SWYS600 退火前后对照，图 4 至 6 包括温度和加工条件 | 索取试验频率对应的点列、退火条件和授权，避免把文中未标磁密的损耗写成指定磁密值 |
| [河北工业大学等，B35A270 切边，AIP Advances 2021](https://doi.org/10.1063/9.0000098) | 线切割和激光切割试样，图 4 有不同距离的局部铁损，50、200 Hz 与 0.7、1.0、1.3 T。可复核切边效应 | 向通讯作者申请原始空间分布数据和许可。局部测量不能当成整片损耗 |
| [山东大学、正海等，N40H，Materials 2025](https://www.mdpi.com/1996-1944/18/4/736) | 商业基样与晶界扩散改性样分开。图 1、2 含 20、90、140 °C 测试，表 3 的两个温区都从 20 °C 起算 | 优先索取基样逐温度的 J–H 和 B–H、试样尺寸和内场修正。合作署名不证明基样供应商 |
| [山东大学、正海等，Crystals 2023](https://www.mdpi.com/2073-4352/13/10/1516) | 表 1 含原样、Dy 扩散、Tb 扩散，分别在 20、100、150 °C 的 Br、Hcj 和最大磁能积等。适合校验温度趋势 | 申请分温退磁原始数据，不用标量推断拐点 |
| [Magnetochemistry 2025 的扩散试样](https://www.mdpi.com/2312-7481/11/4/32) | 样品 A、B 与改性样，表 2 只有部分样品在 140 °C 下有记录 | 保留试样工艺，申请未发表的多温表 |

上述六篇论文正文标注 CC BY。应保留作者、原文和许可链接、表图编号、版本及修改说明。若使用图像估读，必须标注估读及误差，不能冒充作者提供的原始数据。

### 电工钢测量与拟合校核

| 开放来源 | 推荐用途 | 限制 |
| --- | --- | --- |
| [Dems 等，两种电工钢环样](https://www.mdpi.com/1996-1073/13/8/1960) | 表 1、2，M270-35A、M470-50A，20 对磁化值和 45 个比铁损值，50、350、1000 Hz | 激光切割，大、小环样分开。1000 Hz 覆盖有限，缺值保留为空 |
| [M270-35A 冲剪与激光切割拟合](https://www.mdpi.com/1996-1073/16/6/2831) | 表 1 至 4 的分宽度系数可作为开放拟合实例 | 对照原公式、单位、频段和磁密，不与其他损耗模型的同名参数混用 |
| [HEFMAG 旋转损耗比对](https://zenodo.org/records/8298627) | 三个实验室，0.30 mm 无取向 FeSi，表 II–VI 交变与 XIV–XVII 旋转对照 | 横轴为磁极化 J，旋转与交变不混表 |
| [HEFMAG 单片试验 SST](https://zenodo.org/records/10031737) | 50、100 Hz 单片试验，可与已有爱泼斯坦试验比较 | 仪器与试样条件分组 |
| [取向电工钢受压试验](https://data.mendeley.com/datasets/knt342b4fx/1) | XLSX 原表，6 种压力 × 5 档磁密，均值与偏差。试验频率见[配套论文](https://doi.org/10.1016/j.jmmm.2020.166566) | 60 Hz 取向钢，区别于已有的受压数据集 |
| [谢菲尔德大学增材铁芯试验](https://doi.org/10.15131/shef.data.21740525.v1) | 表 1、2 是 Fe–6.5%Si 原态和热处理环样的 12 条回线。表 3 的 B、C 列为试验损耗 | D、E 列涉及第三方商业模型，另行核权。不同试样归一化口径需核实 |
| [软磁复合材料温度试验](https://www.mdpi.com/1996-1073/14/15/4400) | 三种材料 1 T、20 和 125 °C、50/400/500 Hz，18 条测量 | 单一磁密仅可作参考，不构成完整的损耗表 |

### 原厂查阅与书面申请

| 原厂 | 资料 | 申请渠道 |
| --- | --- | --- |
| 宝钢 | [电磁性能](https://esales.baosteel.com/baosteel_products/eleSteel/cn/products/products_04_2.jsp) · [B35A300 曲线](https://esales.baosteel.com/portal/eleSteel/cn/download/B35A300.pdf) | [产品发展部](https://esales.baosteel.com/baosteel_products/eleSteel/cn/contactus/contactus_03.jsp) |
| 首钢 | [无取向钢手册](https://www.shougang.com.cn/u/cms/www/202412/2024122702.pdf#page=7) | [手册第 17 页](https://www.shougang.com.cn/u/cms/www/202412/2024122702.pdf#page=17) |
| 大地熊 | [性能表](https://www.earth-panda.com/index.php/product/parameter/27.html) · [多温退磁图](https://www.earth-panda.com/index.php/product/curve/27.html) | [产品服务](https://www.earth-panda.com/index.php/service.html) |
| 正海磁材 | [磁性能与温度系数](https://www.zhmag.com/product/properties.html) | [营销网络](https://www.zhmag.com/network.html) |
| 金力永磁 | [牌号规格](https://www.jlmag.com.cn/about.php?cid=19) · [性能曲线](https://www.jlmag.com.cn/irtc/about.php?cid=20) | [产品销售](https://www.jlmag.com.cn/wap-irtc/about.php?cid=35) |

当前应用选列前四家共 38 条牌号索引，未收录原厂表。供应商公开查阅、允许内部拟合、允许公开曲线和允许公开模型系数属于不同用途，尚未收到书面许可。草稿仅在本地生成。

### 其他软件的数据能否用于拟合

从数学上，多频损耗数据可以按样品和励磁条件拟合。参考 [Motor-CAD 的铁损计算说明](https://ansyshelp.ansys.com/public/Views/Secured/MotorCAD/v252/en/Motor-CAD_UG/MotorCAD/topics/ironlosscalculationmethods.html) 和 [Maxwell 的 B–P 拟合说明](https://ansyshelp.ansys.com/public/views/secured/electronics/v261/en/subsystems/maxwell/content/maxwell/CalculatingPropertiesforCoreLossBPCurve.htm)。曲线与系数的使用权应分开确认。

- 对独立自测或有明确许可的数据，保留原始来源、许可、测量条件、拟合公式、温度和频率范围、留出误差与变换记录。
- 对供应商仅授权内部使用的数据，先确认允许跨软件处理、拟合及目标用途。只在允许范围内本机使用，不把参数写入共享项目。可导入文件并不表示已经获得使用权。
- 对商业软件预置表，不能仅凭可以导出、改名、只发布系数或免费开源来判断。查[实际订单对应的条款和产品代码](https://ansys.synopsys.com/legal/agtc)。例如 [2025 年 4 月许可](https://ansys.synopsys.com/content/dam/legal/license-terms-april-2025.pdf) 第 1(d)、2(c) 条涵盖创建类似或竞争产品的限制，[2026 年 10 月许可](https://ansys.synopsys.com/content/dam/legal/ansys-license-terms-2026.pdf) 第 1(g)、2(c)–(f) 条进一步涉及衍生信息及改进或验证。未取得适用许可前不将此类数据用于本项目的开发、拟合、验证或再分发。
