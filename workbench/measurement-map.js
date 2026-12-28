// SPDX-License-Identifier: GPL-3.0-only
/* 测量途径及公式可达图。与 interval.js 的 solve 同步，独立运行时不依赖数值求解器。 */
(function install(root) {
  'use strict';

  // 难度表示通常可行的获取途径，不能当作误差或置信度。
  const items = Object.create(null);
  function add(level, rows) {
    for (const [id,how,note] of rows) {
      if (items[id]) throw new Error('测量字段重复 ' + id);
      items[id] = {level,how,note};
    }
  }

  add(1, [
    ['MODEL','抄录铭牌完整型号','保留规格、绕组及版本后缀，区分系列名。'],
    ['MAKER','核对铭牌与原厂资料','记录实际制造商。'],
    ['FRAME','查铭牌或安装图机座号','注明标准系列及长度后缀，不能只填轴中心高。'],
    ['STRUCT','查总装图或产品结构说明','区分内转子、外转子、轴向及直线结构。'],
    ['CONN','查接线图及实际接线记录','核对当前电压档和星形、三角形等接法。'],
    ['M','查铭牌相数或电机绕组图','以电机绕组为准，驱动器输入相数与引线数均不可替代。'],
    ['POLES','查铭牌或原厂磁极表','取磁极总数，多速机按使用档位，勿用转子齿数。'],
    ['PP','查电机参数表所列极对数','确认单位为对，区分磁极总数。'],
    ['PN','查铭牌额定输出功率','取电机轴端额定值，kW 换为 W，区分峰值和电输入。'],
    ['NN','查铭牌额定转速','取额定负载下电机轴速，区分同步速及减速机输出。'],
    ['TN','查原厂额定转矩表','取同一额定转速下轴转矩，区分峰值和静止保持转矩。'],
    ['UN','查铭牌电压栏','按接法选同一档，交流取端口有效值，区分母线。'],
    ['INOM','查铭牌额定电流','与额定电压及接法同档，交流取线电流有效值。'],
    ['FN','查额定频率或基频栏','取对应额定点的电机端电气基波，区分载波。'],
    ['ETAN','查铭牌或效率表的额定点','以电机端至轴端为界，百分数转小数，能效等级不能替代。'],
    ['PFN','查额定点功率因数','按小数录入，谐波明显时须核对总功率因数。'],
    ['DUTY','查铭牌工作制','保留持续时间及负载持续率。'],
    ['IPCODE','查铭牌防护等级','核对安装状态和防护部位。'],
    ['ICCODE','查铭牌冷却方式','确认外部风机或冷却回路配置。'],
    ['IECODE','查能效标识及标准版本','保留等级代号，不直接当效率。'],
    ['INSUL','查绝缘等级标识','与温升限值和实测温度分开。'],
    ['BEARING','查维修手册轴承表','分驱动端与非驱动端记录。'],
    ['RATIO','查减速器铭牌','取电机转速除以负载转速。'],
    ['J','查原厂转子惯量表','核对抱闸、编码器配置及 kg·m² 单位。'],
    ['JLOAD','查负载惯量资料','先取负载轴侧原值，区分已折算值。'],
    ['JTR','查传动部件惯量表','仅取已折算至电机轴的传动惯量。'],
    ['ALPHA20','查已确认材料的温度系数表','取以 20 ℃ 为基准的电阻温度系数。'],
    ['DC_EXC','查直流机铭牌及电路图','区分永磁、串励、并励与他励。'],
    ['DC_KT','查原厂电枢转矩常数','核对励磁、温度和电枢电流定义。'],
    ['DC_KN','查原厂转速常数','按 r/min/V，核对励磁及参考电压。'],
    ['KV','查无刷电机的 Kv 标称值','按 r/min/V 录入。核对空载测定条件和参考电压。用理想互易关系估算转矩前，还要核对电压、电流和换相定义。'],
    ['BV_RATED','查无刷系统的额定母线电压','按厂家资料中的额定供电条件录入。电池串数需配合单节标称电压换算。'],
    ['BIR_KIND','查额定电流的测量端口','核对该额定点标注的是直流母线电流、相电流还是与 Kt 定义一致的电机电流。最大电流的端口另行确认。'],
    ['BV_MAX','查无刷系统的最高允许母线电压','按系统规格上限录入。电池满充电压与设备允许上限需分别核对。'],
    ['BIMAX','查厂家标注的最大电流','保留数据表原值，另核测量端口、峰值或有效值和适用时限。'],
    ['BPMAX','查厂家标注的最大功率','按厂家标注记录，核对输入或轴端输出、适用时限和散热条件。'],
    ['BI_KIND','核对最大电流的测量端口','区分直流母线和电机绕组。仅在确认与 Kt 的定义一致时选对应电机电流，口径不清可保留未确认。'],
    ['BP_KIND','核对最大功率的定义','区分直流母线输入功率和机械轴端功率。厂家未注明时保留未确认。'],
    ['BI_SEC','查最大电流的允许持续时间','按该电流值对应的秒数填写。核对散热和冷却间隔，未注明时留空。'],
    ['BP_SEC','查最大功率的允许持续时间','仅填写最大功率对应的秒数，不沿用电流时限。未注明时留空。'],
    ['KT','查原厂转矩常数 Kt','按 N·m/A 录入。核对导通方式、电流峰值或有效值口径，勿直接套用 Kv 的倒数。'],
    ['SY_KELL','查原厂反电势常数 Ke','取开路线间基波有效值，按 V/(kr/min)。核对接法和电压定义，不能直接用厂家 Kv 的倒数替代。'],
    ['SY_KTR','查伺服转矩常数表','按线电流有效值，核对转矩定义和温度。'],
    ['SY_T0','查伺服连续静止转矩','注明安装散热条件，区分短时峰值。'],
    ['SY_I0','查连续静止电流表','取持续静止转矩所对应的电流。'],
    ['SY_BITS','查编码器单圈分辨率','以单圈位数记录，排除多圈计数位。'],
    ['SY_ROTOR','查原厂转子剖面说明','区分表贴、内嵌和内置等磁钢布置。'],
    ['ST_TYPE','查步进电机系列手册','区分混合式、永磁式和反应式。'],
    ['ST_ANGLE','查铭牌基本步距角','取整步机械角，区分微步分辨率。'],
    ['ST_HOLD','查步进电机保持转矩表','核对通电相数、相电流和温度。'],
    ['ST_MICRO','查驱动器细分配置','记每整步对应微步数，核对电子齿轮。'],
    ['LN_CONT','查直线电机连续推力表','核对冷却、温升与速度工况。'],
    ['LN_PEAK','查直线电机短时峰值推力','需同时记录峰值持续时间及占空比。'],
    ['LN_KF','查直线电机推力常数','核对相电流或线电流及峰值或有效值口径。'],
    ['IM_SINGLE_TYPE','查单相机接线图或资料','区分起动支路及运行电容配置。'],
    ['IM_CSTART','查起动电容标注或物料表','取起动支路电容值，区分运行电容。'],
    ['IM_CRUN','查运行电容标注或物料表','取持续运行支路的容量。']
  ]);
  add(2, [
    ['DOUT','查外形图或量机身外径','标明是否包含散热筋，不能代替铁心外径。'],
    ['LBODY','查外形图机身长度','统一两端基准面，排除轴伸。'],
    ['LALL','核对外形图总长','注明是否包括抱闸、编码器和轴伸。'],
    ['DSHAFT','核对轴伸配合段直径','区分阶梯轴、键槽与配合圆柱段。'],
    ['LSHAFT','核对轴肩到轴端长度','以有效轴伸为准。'],
    ['HAX','查安装图或量轴中心高','从底脚安装面到轴线，限有基准底脚机型。'],
    ['MASS','查整机称重记录或铭牌质量','明确是否含减速器、制动器和附件。'],
    ['N','读取编码器反馈或非接触转速记录','取同一工况的电机轴实测值。按功率估算转矩上界时须用正的带载转速，不能代入指令、额定或空载转速。'],
    ['NLOAD','读取负载侧转速反馈','取传动后负载轴的实际转速。'],
    ['LN_V','读取直线编码器的实测速度','取动子相对速度，区分指令和同步速度。'],
    ['LN_MASS','查移动部件质量清单','计入动子、随动机构和负载，排除固定部件。'],
    ['LN_STROKE','查行程图或外部行程标记','取可用工作行程，区分机械总长。']
  ]);
  add(3, [
    ['F','查驱动器反馈或频谱记录','取电机端实际电气基波，排除开关频率及机械轴频。'],
    ['UL','读取电机端电压仪表记录','交流端线电压有效值，变频输出需适用仪表。'],
    ['IL','读取电机输入线电流记录','取同一稳态有效值，区分绕组支路及母线电流。'],
    ['UP','查绕组相电压检测记录','取单相绕组两端的有效值，须明确接法。'],
    ['IP','查绕组相电流记录','取每相绕组有效值，核对并联支路。'],
    ['UDC','读取直流母线电压记录','取指定供电端同一工况值，注意纹波。'],
    ['IDC','读取直流母线电流记录','取同一供电端平均值，排除其他负载。'],
    ['IKT','读取同一工况的电机电流记录','按所用常数对应的电流口径核对相电流、线电流、峰值或有效值，不能直接代入母线电流。'],
    ['N0','查空载试验转速记录','注明实际供电电压及驱动条件。由转速常数与参考电压求得的理想值只能作参考。'],
    ['U0','查空载试验的母线电压记录','取测量空载电流和转速时的直流供电端电压，勿套用额定或满充电压。'],
    ['I0','查空载试验电流记录','核对与空载电压相同的端口和工况。'],
    ['AC_U0','查交流空载试验电压记录','取空载试验时电机端有效值。三相取线间电压，单相取端电压。'],
    ['DC_U0','查空载时的电枢端电压记录','与空载电枢电流同时读取，区分母线电压和额定电压。'],
    ['LN_ACC','查运动控制器的加速度记录','取对应速度与负载时刻的实际正向加速度，留意单位为 m/s²。'],
    ['DC_UA','读取电枢端电压记录','取电枢端稳态直流量，区分独立励磁端。'],
    ['DC_IA','读取电枢回路电流记录','取电枢电流，存在并励支路时区分总电流。'],
    ['DC_IF','读取励磁回路反馈','取所选工况的励磁电流。'],
    ['DC_UF','查励磁绕组端电压记录','核对励磁绕组边界。'],
    ['SY_IF','读取同步机励磁电流反馈','取主转子励磁绕组电流，区分励磁机输入。'],
    ['RLL','查端间直流电阻记录','标明端子对、接线及绕组温度。'],
    ['RPH','查绕组每相电阻检测记录','同一接法及工作温度，区分端间电阻。'],
    ['LPH','查单相绕组的电感检测记录','核对每相定义、接法、测试频率、电流及转子或动子位置，区分线间电感。'],
    ['R20','查 20 ℃ 绕组相电阻记录','核对参考温度为 20 ℃ 及每相定义。'],
    ['ST_FREQ','读取驱动脉冲计数记录','取有效指令脉冲频率，区分开关载波。'],
    ['SR_ON','查开关磁阻驱动参数记录','注明机械角参考位置及角度方向。'],
    ['SR_OFF','查开关磁阻关断角记录','与开通角采用同一机械角基准。']
  ]);
  add(4, [
    ['EMF_LL','查开路反电势试验报告','取同一试验转速下线间电压的基波有效值，单位 V。排除峰值、相电压和直流母线电压。'],
    ['EMF_N','查反电势试验转速记录','取测量开路线间反电势时的机械转速，单位 r/min。不能沿用额定、工作点或理想空载转速。'],
    ['PIN_N','查额定点功率试验报告','取电机端总有功，区分轴功率和驱动器输入。'],
    ['SAPP_N','查额定点视在功率记录','限同一交流端口，核对相数及 VA 单位。'],
    ['T','查测功台转矩传感器记录','取同一工况电机轴实测转矩，排除传动后转矩。'],
    ['TEM','查电磁转矩辨识记录','取同一电流工况下的电磁转矩，轴端转矩还受机械损耗影响。'],
    ['AX_SIG','查盘面切向应力计算资料','按有效环带的平均切向应力记录，确认各工作面是否可采用相同假设。'],
    ['POUT','查测功台机械输出记录','同一时段的电机轴功率，区分电输入。'],
    ['PIN','查电机端功率分析仪记录','取电机总有功，核对相数、带宽和励磁边界。'],
    ['PF','查电机端功率分析仪记录','取总功率因数，波形失真时区分基波位移因数。'],
    ['SAPP','查功率分析仪视在功率','按同一电机交流端口，平衡三相取总值。'],
    ['ETA','查同工况电机效率试验','取电机轴输出与电机输入有功之比，填小数。'],
    ['PLOSS','查电机损耗试验报告','取同工况电机内部总损耗，排除驱动器。'],
    ['PDC','读取直流功率分析记录','有纹波时取瞬时功率的时间平均。'],
    ['P0DC','查空载时直流供电端的功率记录','对应空载母线电压和电流，包含驱动器消耗，勿当作轴功率。'],
    ['AC_S0','查交流空载试验视在功率记录','取电机端总视在功率，单位 VA。三相估算假设平衡，不能以有功功率替代。'],
    ['DC_P0','查空载时的电枢输入功率记录','取同一空载点的电枢端直流输入功率，独立励磁功率另计。'],
    ['KV0','查空载试验的转速与电压比值','取同一试验点实测空载转速与母线电压的比值，不能以标称 Kv 替代。'],
    ['TAUE','查单相等效电路的电气时间常数','按同一相绕组的 L/R 模型核对，区分电气、机械和热时间常数。'],
    ['ETADRV','查驱动器效率试验记录','按母线至电机端同一工况，填小数。'],
    ['ETASYS','查系统效率试验报告','取同一工作点的直流输入至机械输出端总效率，含驱动器损耗。核对辅助负载和比例单位。'],
    ['DC_PA','查电枢端功率测试数据','只含电枢输入，独立励磁另计。'],
    ['IM_F2','查转子频谱辨识报告','取运行点正向基波转子电频率，区分谱线边带。'],
    ['IM_F2_N','查额定点转子频谱报告','限额定工况的正向基波转子电频率。'],
    ['IM_S','查运行点转差测试报告','按正向基波、小数记录，区分额定值。'],
    ['IM_SN_RATED','查额定点转差测试报告','取额定负载转差率，百分比转小数。'],
    ['EMF','查开路反电势测试报告','取指定转速下的线间基波有效值。'],
    ['BFREQ','查开路反电势频谱报告','取指定转速对应的电气基波。'],
    ['SY_LD','查直轴电感辨识报告','注明工作电流、饱和与增量或割线口径。'],
    ['SY_LQ','查交轴电感辨识报告','与直轴电感使用同一电流点和定义。'],
    ['TEMP','查绕组平均温度试验记录','注明测温方式，机壳温度不能替代。'],
    ['RISE','查稳态温升报告','注明绕组位置、环境温度及冷却。'],
    ['TAUTH','查温升或冷却曲线辨识结果','限记录中的冷却条件及热模型。'],
    ['RTH','查稳态热试验报告','明确发热源及参考温度位置。'],
    ['TLOAD','查负载端转矩测试报告','取传动后输出轴同一工况值。'],
    ['ETAG','查传动效率测试曲线','核对速比、方向、负载和转速。'],
    ['LN_FORCE','查直线测力台记录','取指定运动点切向推力，区分法向磁吸力。'],
    ['LN_POWER','查直线运动机械功率记录','按同一时刻推力与速度的乘积核对，区分驱动器输入功率。'],
    ['LN_LOAD','查外部等效阻力记录','沿运动方向折算工艺负载和摩擦等阻力，不重复计入加速惯性力。']
  ]);
  add(5, [
    ['DS','查定子冲片图或测绘报告','取定子铁心外径，区分机壳及冷却套。'],
    ['DI','查定子孔径测绘记录','内转子取齿顶内圆直径，注明公差。'],
    ['DR','查转子工作外圆测绘记录','径向内转子取气隙侧外径，注明护套。'],
    ['DRI','查外转子工作内圆测绘记录','取面向定子的转子工作内径，按装配后的磁体或保护层表面测量。'],
    ['GAP','查装配气隙检测报告','取单边径向机械间隙，注明偏心及测点范围。'],
    ['DAVG','查气隙中线圆直径','核对同一截面的气隙中径。由原有直径换算的数值不能作为独立测量。'],
    ['LSTACK','查铁心叠装图或测绘记录','取铁心叠压总长，注明通风道。'],
    ['LFE','查原厂电磁设计计算单','取考虑端部及通风道修正的有效长度，区分实体叠长。'],
    ['Q','查定子冲片图或槽数记录','计完整圆周定子槽，区分转子槽和磁极。'],
    ['IM_Q2','查转子冲片图或槽数记录','计转子槽，需核对槽和笼条的对应关系。'],
    ['X_IM_BARS','查笼型转子图纸或测绘记录','计独立笼条，区分双笼等结构。'],
    ['SLOTPITCH','查定子冲片槽距尺寸','取定子内圆相邻槽中心弧长，区分弦长。'],
    ['POLEPITCH','查电磁设计极距尺寸','取定子内圆一个磁极的弧长，区分磁钢宽度。'],
    ['BOPEN','查冲片槽口尺寸','取气隙侧槽口切向宽度。'],
    ['BTMIN','查冲片齿形尺寸','取齿身最小有效宽度。'],
    ['HSLOT','查冲片槽深标注','确认槽口与槽底的基准。'],
    ['HY','查定子冲片轭部尺寸','取槽底至铁心外缘的背铁厚度。'],
    ['ASLOT','查槽形截面积图','核对槽绝缘、槽楔占用及面积定义。'],
    ['FEGRADE','查冲片材料追溯单','取电工钢完整牌号，不能凭外观判定。'],
    ['TLAM','查冲片厚度检测记录','明确单片厚度是否含涂层。'],
    ['WTYPE','查绕组展开图','核对集中、分布、同心或叠绕等形式。'],
    ['LAYERS','查绕组槽内排布图','按每槽有效线圈边的层数，区分导线堆叠层数。'],
    ['PITCH','查绕组展开图的线圈跨距','以槽距计，非等跨时保留各跨距。'],
    ['COILS','查全机绕组线圈清单','计全绕组完整线圈，区分线圈边及每相数量。'],
    ['BRANCH','查每相绕组连接图','按每相独立并联支路，区分每匝并绕股数。'],
    ['NC','查线圈绕制工艺记录','取单只线圈匝数，非等匝须逐组区分。'],
    ['NT','查每相每支路串联匝数表','取一条串联路径的匝数，排除并联重复计数。'],
    ['KW','查原厂绕组系数计算单','取含分布、短距的基波幅值，不计斜槽。'],
    ['NWIRE','查绕线工艺卡','取每匝并绕股数，区分相并联支路。'],
    ['DWIRE','查裸导体线规或测绘报告','单股圆裸线直径，不含漆膜。'],
    ['DINS','查绝缘线材规格','单股含漆膜外径，区分裸线。'],
    ['MLT','查平均匝长工艺记录','包括两有效边及两端部，按 m 记录。'],
    ['MAT','查绕组材料追溯记录','确认导体材质与牌号。'],
    ['SY_HM','查磁钢图纸及充磁方向','取充磁方向厚度，区分径向投影。'],
    ['SY_ARC','查磁极结构图','取单极磁钢机械包角，分段结构注明定义。'],
    ['SY_ALPHA','查磁钢极弧系数设计值','取几何极弧系数，区分有效极弧。'],
    ['SY_GRADE','查磁钢批次材质单','保留温度等级及完整牌号。'],
    ['SY_BAR','查磁阻转子冲片图','按每极磁障层数计。'],
    ['AX_G','查盘式机轴向气隙记录','每个气隙面单独记录单侧间隙。'],
    ['AX_RO','查轴向磁通电机的有效外半径','取工作气隙面有效环带的外半径，不能用机壳外径代替。'],
    ['AX_RI','查轴向磁通电机的有效内半径','与外半径采用同一有效环带和基准，内半径应小于外半径。'],
    ['ST_ZR','查步进转子齿盘图','取单个齿盘齿数，区分多盘总齿数。'],
    ['SR_NS','查开关磁阻定子冲片图','取定子凸极数，区分相数。'],
    ['SR_NR','查开关磁阻转子冲片图','取转子凸极数，区分磁极对数。'],
    ['DC_SEG','查换向器图纸或测绘报告','计独立换向片，区分电枢槽数。'],
    ['LN_TAU','查直线电机磁极排布图','取单极极距，区分极对长度。'],
    ['LN_GAP','查直线电机装配间隙记录','取工作面法向气隙，注明基准。']
  ]);

  // 公式图在机型与端口条件相同的多次预演间复用。每个方向分别注册。
  const graphs = new Map();
  const hasEmf = kind => kind==='bldc'||kind==='pmsm'||kind==='axial';
  function graph(kind, ac, mKnown, acNoLoad, outer, ratedBus) {
    const key = kind + '/' + ac + '/' + mKnown + '/' + acNoLoad + '/' + outer + '/' + ratedBus;
    if (graphs.has(key)) return graphs.get(key);
    const byParent = new Map();
    function edge(target, deps, permitted) {
      for (const id of deps) {
        if (!byParent.has(id)) byParent.set(id, []);
        byParent.get(id).push({target, other:deps.filter(d=>d!==id),permitted});
      }
    }
    function reversible(group, guards=[]) {
      const ids = group.split(' ');
      for (const id of ids) edge(id, ids.filter(d=>d!==id).concat(guards));
    }
    function product(group) {
      const [value,a,b] = group.split(' ');
      edge(value,[a,b]);
      // A missing number may be positive. An observed range containing zero
      // cannot yet serve as a divisor for an interval measurement.
      const divisor = id => values => {
        const x = values?.[id];
        return x==null || (typeof x==='number' ? x : x.lo)>0;
      };
      edge(a,[value,b],divisor(b));
      edge(b,[value,a],divisor(a));
    }
    // Manufacturer limits are independent specifications. They never stand
    // in for readings on the operating, rated or no-load power paths.
    product('PDC UDC IDC');
    if (kind!=='dc') product('LPH RPH TAUE');
    if (kind==='linear') {
      for (const ids of [
        'LN_FA LN_MASS LN_ACC', 'LN_FORCE LN_KF IKT',
        'LN_POWER LN_FORCE LN_V', 'LN_POWER PDC ETASYS'
      ]) product(ids);
      reversible('LN_FORCE LN_FA LN_LOAD');
      // Steady motion and holding position are valid without a mass or load reading.
      const zero = id => values => values?.[id]===0 || values?.[id]?.hi===0;
      edge('LN_FA',['LN_ACC'],zero('LN_ACC'));
      for (const id of ['LN_V','LN_FORCE']) edge('LN_POWER',[id],zero(id));
      graphs.set(key,byParent);
      return byParent;
    }
    product('PN PIN_N ETAN');
    if (ratedBus) product('PIN_N BV_RATED INOM');
    if (hasEmf(kind)) product('EMF_LL SY_KELL EMF_N');
    for (const ids of [
      'PN NN TN', 'POUT N T', 'W N', 'POUT PIN ETA',
      'PIN POUT PLOSS', 'PIN PDC ETADRV', 'POUT PDC ETASYS',
      'ETASYS ETADRV ETA', 'POUT PN LOADR'
    ]) reversible(ids);
    edge('PLOSS',['PIN','ETA']);
    edge('PLOSS',['POUT','ETA']);
    edge('PIN',['PLOSS','ETA']);
    edge('POUT',['PLOSS','ETA']);
    if (kind==='axial') {
      edge('AX_AREA',['AX_RO','AX_RI']);
      edge('AX_RM',['AX_RO','AX_RI']);
      reversible('TEM AX_SIG',['AX_RO','AX_RI','AX_N']);
    } else if (outer) {
      reversible('DS DRI GAP');
      reversible('DS DRI DAVG');
      reversible('DS GAP DAVG');
      reversible('DRI GAP DAVG');
    } else {
      reversible('DI DR GAP');
      reversible('DI DS SPLIT');
      edge('DAVG',['DI','DR']);
      edge('DAVG',['DI','GAP']);
      edge('DAVG',['DR','GAP']);
    }
    // Kv 与母线电压只产生空载转速候选，不能进入可继续反算的公式图。
    if (kind==='bldc') {
      product('N0 U0 KV0');
      product('P0DC U0 I0');
    }
    if (acNoLoad) product('AC_S0 AC_U0 I0');
    if (kind==='dc') product('DC_P0 DC_U0 I0');
    if (kind==='bldc' || kind==='axial') product('TEM KT IKT');
    if (kind!=='step') reversible('POLES PP');
    if (ac) {
      const guard = mKnown ? ['M'] : [];
      reversible('SAPP_N UN INOM', guard);
      reversible('SAPP UL IL', guard);
      for (const ids of [
        'PIN_N SAPP_N PFN', 'PROD_N ETAN PFN', 'PN SAPP_N PROD_N',
        'PIN SAPP PF', 'PROD ETA PF', 'POUT SAPP PROD'
      ]) reversible(ids);
    }
    if (kind==='dc') {
      reversible('PIN_N UN INOM');
      reversible('DC_PA DC_UA DC_IA');
      product('TEM DC_KT DC_IA');
    }
    if (kind==='step') edge('ST_NCMD',['ST_ANGLE','ST_FREQ','ST_MICRO']);
    const im = kind==='im1' || kind==='im3';
    const syn = ['pmsm','syn','bldc','axial'].includes(kind);
    if (im || syn) {
      for (const [f,ns,n,s,f2] of [
        ['FN','NS_N','NN','IM_SN_RATED','IM_F2_N'],
        ['F','NS','N','IM_S','IM_F2']
      ]) {
        reversible(f+' '+ns+' PP');
        if (syn) reversible(ns+' '+n);
        if (im) {
          reversible(ns+' '+n+' '+s);
          reversible(f2+' '+f+' '+s);
          edge(f2,[f,'PP',n]);
        }
      }
      if (kind!=='axial') {
        const stator = outer ? 'DS' : 'DI';
        reversible(stator+' Q SLOTPITCH');
        reversible(stator+' POLES POLEPITCH');
      }
      reversible('Q QSLOT POLES M');
    }
    graphs.set(key,byParent);
    return byParent;
  }

  const nonMeasurements = new Set(['BIMAX','BPMAX','BI_KIND','BP_KIND','BI_SEC','BP_SEC','BIR_KIND']);
  // 第三参可选，用于确认相数、零加速度和已知零分母等条件。
  // 数值合法性、推导后的零分母、整数极数及区间相交仍以 MMInterval.solve 为准。
  function reach(ids, kind='unknown', values={}, options={}) {
    const known = new Set((ids || []).filter(id=>typeof id==='string' && id.length && !nonMeasurements.has(id)));
    const radial = kind!=='linear' && kind!=='axial';
    const outer = radial && options.rotor==='outer';
    if (!hasEmf(kind)) for (const id of ['EMF_LL','EMF_N','SY_KELL']) known.delete(id);
    if (!radial || outer) for (const id of ['DI','DR','SPLIT']) known.delete(id);
    if (!outer) known.delete('DRI');
    if (!radial) for (const id of ['DS','GAP','DAVG','SLOTPITCH','POLEPITCH']) known.delete(id);
    const mKnown = known.has('M');
    const m = mKnown ? values?.M : null;
    const lo = typeof m==='number' ? m : m?.lo;
    const hi = typeof m==='number' ? m : m?.hi;
    const imPhase = kind==='im3' ? 3 : kind==='im1' ? 1 : 0;
    const ac = imPhase ? m==null || (lo<=imPhase && imPhase<=hi)
      : ['pmsm','syn','axial'].includes(kind) && lo===3 && hi===3;
    // 空载试验按机型约定的端口，显式相数与约定冲突时停用。
    const acNoLoad=imPhase ? ac : ['pmsm','syn','axial'].includes(kind) && (m==null || lo<=3 && hi>=3);
    // A port is a condition on the equations, never a simulated reading.
    const ratedBus=kind==='bldc' && values?.BIR_KIND==='bus';
    const byParent = graph(kind,ac,mKnown,acNoLoad,outer,ratedBus);

    // 每条证据保存原始输入掩码，避免从两条分支重复使用同一读数。
    // 例如给 Pin 与损耗可求 Pout，但单靠这条路径不能再用 Pin 和 Pout 推 η。
    const masks = new Map(), queue = [];
    const large = known.size>30;
    let index = 0;
    function save(id, mask, depth) {
      let proofs = masks.get(id);
      if (!proofs) masks.set(id,proofs=[]);
      if (proofs.length>=8 || depth>10) return;
      for (const p of proofs) if ((p.mask & mask)===p.mask) return;
      const proof = {id,mask,depth};
      proofs.push(proof);
      queue.push(proof);
    }
    for (const id of known) {
      save(id,large ? 1n << BigInt(index) : 1 << index,0);
      index++;
    }
    function combine(rule, i, mask, depth) {
      if (i===rule.other.length) {
        save(rule.target,mask,depth+1);
        return;
      }
      const list = masks.get(rule.other[i]);
      if (!list) return;
      for (const p of list) {
        if (p.mask & mask) continue;
        combine(rule,i+1,mask | p.mask,Math.max(depth,p.depth));
      }
    }
    for (let i=0; i<queue.length; i++) {
      const p=queue[i], rules=byParent.get(p.id);
      if (rules) for (const r of rules) {
        if (!r.permitted || r.permitted(values)) combine(r,0,p.mask,p.depth);
      }
    }
    return Array.from(masks.keys());
  }

  const api = {items,reach};
  root.MMMeasureMap = api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})(globalThis);
