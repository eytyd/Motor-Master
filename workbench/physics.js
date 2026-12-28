// SPDX-License-Identifier: GPL-3.0-only
/* 量纲与输入采用工作台字段字典。额定点、运行点、候选值与物理上界分别处理。 */
(function install(root) {
  'use strict';

  const fields = {};
  const symbol = {};
  function declare(group, lines) {
    for (const line of lines.trim().split('\n')) {
      const [id, label, unit, sym, hint] = line.trim().split('|');
      fields[id] = { label, unit, group, hint: hint || label };
      symbol[id] = sym || id;
    }
  }
  declare('额定参数', `
PN|额定轴功率|W|Pₙ|铭牌机械输出，千瓦乘 1000。不要填电源输入功率
NN|额定转速|r/min|nₙ|与额定功率同一行的电机轴速，减速箱前
TN|额定轴转矩|N·m|Tₙ|同一额定点的轴端转矩，不含峰值和堵转值
UN|额定电压|V|Uₙ|三相填电机线电压，单相或直流填额定端电压
INOM|额定电流|A|Iₙ|与额定电压、接法匹配的线电流或直流端电流
FN|额定频率|Hz|fₙ|电机端基波频率，勿用开关频率或驱动器输入频率
ETAN|额定效率|1|ηₙ|输入 0 到 1 的小数，例如 92% 填 0.92
PFN|额定功率因数|1|PFₙ|额定工况总功率因数，例如 0.86
PIN_N|额定输入有功功率|W|Pᵢₙ,ₙ|同一额定点的全部电机电输入
SAPP_N|额定视在功率|VA|Sₙ|单相或平衡三相电源
PROD_N|额定效率与功率因数乘积|1|ηₙPFₙ|单一供电端，单凭乘积无法分别确定两项
NS_N|额定频率同步转速|r/min|nₛ,ₙ|由电机端额定基波和磁极数确定
IM_SN_RATED|额定转差率|1|sₙ|异步机额定点，正向电动时取 0 到 1
IM_F2_N|额定转子频率|Hz|f₂,ₙ|额定点正向基波转子频率
`);
  declare('结构参数', `
POLES|磁极总数|极|2p|总极数，常规旋转电机取正偶数
PP|磁极对数|对|p|两极为一对。步进电机齿数不能当作极对数
M|相数|相|m|交流绕组相数
DS|定子铁心外径|mm|Dₛₒ|定子冲片外圆直径。外转子机取气隙侧齿顶外径，不含机壳
DI|定子内径|mm|Dₛᵢ|内转子电机的定子孔径
DR|转子外径|mm|Dᵣ|内转子电机气隙侧外径，含护套
DRI|转子气隙侧内径|mm|Dᵣᵢ|外转子机取面向定子的工作内圆，含磁钢和护套，不用转子壳外径
GAP|单边机械气隙|mm|δ|同心径向结构，取气隙两侧工作圆直径差的一半
DAVG|气隙中径|mm|Dₘ|同心径向结构，取气隙两侧工作圆直径的平均值
LSTACK|铁心叠压总长|mm|Lₛₜ|几何长度，含通风道
LFE|有效叠长|mm|Lₑ|磁路有效长度，区别于几何总叠长
SPLIT|定子内外径比|1|λ|内径除以外径，取 0 与 1 之间的小数
Q|定子槽数|槽|Qₛ|定子冲片的总槽数
IM_Q2|转子槽数|槽|Qᵣ|异步机转子总槽数
QSLOT|每极每相槽数|1|q|对称交流绕组，可取分数
SLOTPITCH|定子槽距|mm|τₛ|沿定子气隙侧圆周量取，内转子机取内圆，外转子机取外圆
POLEPITCH|极距|mm|τₚ|沿定子气隙侧圆周量取，内转子机取内圆，外转子机取外圆
HAX|轴中心高|mm|h|底脚安装平面到轴线
DOUT|机身外径|mm|D|明确是否计入散热筋
LBODY|机身长度|mm|L|机身端面间，不含轴伸
DSHAFT|轴伸直径|mm|d|负载侧配合段直径
MASS|整机质量|kg|mₘ|电机本体，不含减速器
`);
  declare('运行工况', `
N|实测轴转速|r/min|n|与输入功率同时测量的电机轴速，静止可填 0
W|机械角速度|rad/s|ω|实际轴角速度
T|运行轴转矩|N·m|T|轴端输出转矩，不是电磁转矩
F|运行基波频率|Hz|f|电机端实际电气基波，勿填 PWM 频率
UL|交流端电压|V|U|三相线间或单相端电压有效值
IL|交流端电流|A|I|三相线电流或单相供电电流有效值
UP|绕组相电压|V|Uₚₕ|单相绕组两端的电压有效值
IP|绕组相电流|A|Iₚₕ|单相绕组的电流有效值
UDC|直流供电电压|V|Udc|直流供电端或驱动器母线电压，按直流稳态计算
IDC|直流供电电流|A|Idc|同一供电端电流，不与电机相电流混配
PDC|直流供电功率|W|Pdc|电源或驱动器直流侧的输入功率
DC_UA|电枢端电压|V|Uₐ|有刷机两刷间稳态电压
DC_IA|电枢电流|A|Iₐ|有刷机电枢支路电流，不含独立励磁
DC_PA|电枢输入功率|W|Pₐ|直流电枢支路输入，不含独立励磁
PF|运行功率因数|1|PF|实测总功率因数，输入小数
ETA|运行效率|1|η|同一运行点机械输出除以电机总输入，输入小数
ETADRV|驱动器效率|1|ηd|电机端有功除以直流输入，不含电机损耗
ETASYS|直流至轴端效率|1|ηsys|驱动器和电机合计效率
PIN|电机输入有功|W|Pᵢₙ|计入所有电机输入，排除驱动器损耗
POUT|运行轴功率|W|Pₒᵤₜ|实测或计算的机械轴端功率
PLOSS|电机总损耗|W|P损|同一工况电机输入减轴端输出
SAPP|运行视在功率|VA|S|单相或平衡三相
PROD|效率与功率因数乘积|1|ηPF|运行轴功率除以电机端视在功率
NS|运行同步转速|r/min|nₛ|由实际电气基波和磁极数决定
IM_S|运行转差率|1|s|正向电动区，3% 填 0.03，堵转填 1
IM_F2|运行转子频率|Hz|f₂|只指正向基波转差频率
POUT_MAX|运行轴功率上界|W|Pₒᵤₜ,max|稳态供能约束，不能当作额定功率
T_MAX|运行轴转矩上界|N·m|Tmax|仅对当前非零转速有效，不能预测堵转转矩
PN_MAX|额定轴功率上界|W|Pₙ,max|理想效率上界，不能作为设计额定值
TN_MAX|额定轴转矩上界|N·m|Tₙ,max|由额定输入和非零额定转速约束
LOADR|轴功率负载率|1|kL|实际轴功率除以同一电机额定轴功率
`);
  declare('机械与传动', `
RATIO|传动比|1|i|输入转速除以输出转速，减速大于 1
ETAG|传动效率|1|ηg|正向传动效率，输入小数
NLOAD|负载侧转速|r/min|nL|减速器输出转速
TLOAD|负载侧转矩|N·m|TL|传动后的负载侧转矩
PLOAD|负载功率|W|PL|传动后的负载侧机械输出
JLOAD|负载惯量|kg·m²|JL|负载轴自身转动惯量
JREF|折算负载惯量|kg·m²|Jref|折算至电机轴
JTR|传动折算惯量|kg·m²|Jg|传动机构自身折算至电机轴的惯量
J|转子惯量|kg·m²|J|转子自身惯量，g·cm² 乘 10⁻⁷
JTOT|总折算惯量|kg·m²|JΣ|转子、传动及负载均折算至电机轴
ACC|角加速度幅值|rad/s²|α|正向加速工况
TACC|加速转矩|N·m|Tacc|净加速转矩，扣除阻力矩
EK|转动动能|J|Eₖ|转子自身旋转动能
MROT|转子质量|kg|mᵣ|与惯量对应的转动部件
RGYR|回转半径|mm|rₖ|均方根半径，用毫米
INS_FREQ|轴转频|Hz|fᵣ|每秒机械转数
`);
  declare('绕组与热', `
IP_WIRE|导体电流|A|Ic|单条支路的电流有效值
ACOND|导体总截面积|mm²|Ac|每匝并绕各股裸线截面积之和
JCU|导体电流密度|A/mm²|j|以裸导体截面积为准
DWIRE|裸线直径|mm|d₀|圆形单股裸线，不含绝缘
NWIRE|并绕股数|股|a|单匝并绕的相同圆线根数
RPH|相电阻|Ω|Rₚₕ|工作温度下单相绕组等效直流电阻
R20|20 ℃ 相电阻|Ω|R₂₀|同一绕组，参考温度 20 ℃
ALPHA20|电阻温度系数|1/℃|α₂₀|20 ℃ 参考温度下的材料系数
TEMP|绕组平均温度|℃|θ|电阻法测得的绕组平均温度
PCU|定子铜耗|W|Pcu|各相合计，仅欧姆损耗
RTH|等效热阻|K/W|Rθ|指定安装和冷却条件
RISE|稳态温升|K|Δθ|温度差，与摄氏温差数值相同
CTH|等效热容|J/K|Cθ|单节点热模型
TAUTH|热时间常数|s|τθ|单节点温升响应时间常数
`);
  const split = s => s.split(' ').filter(Boolean);
  const ratio = new Set(split('ETA ETAN PF PFN PROD_N PROD ETADRV ETASYS ETAG IM_S IM_SN_RATED'));
  const positive = new Set(split('PN UN INOM NN TN FN ETAN PFN PIN_N SAPP_N NS_N NS DI DR DRI DS GAP DAVG SPLIT DOUT LBODY DSHAFT HAX LSTACK LFE MASS ACOND DWIRE ALPHA20 R20 RPH RATIO RTH CTH TAUTH RGYR MROT ETAG SLOTPITCH POLEPITCH QSLOT'));
  const integer = new Set(split('POLES PP Q IM_Q2 M NWIRE'));
  const PI = Math.PI;
  const O = [2*PI/60, '(2π/60)'];
  const sqrt3 = [Math.sqrt(3), '√3'];
  const equal = (x,y,tol) => Math.abs(x-y) <= Math.max(Math.abs(x),Math.abs(y),1e-12)*tol;
  function valid(id, v) {
    if (!Number.isFinite(v)) return '请输入有限数值';
    if (id==='TEMP') return v > -273.15 ? '' : '必须高于绝对零度';
    if (integer.has(id) && (!Number.isSafeInteger(v) || v<1)) return '应是正整数';
    if (id==='POLES' && v%2!==0) return '应为正偶数，请区分总极数和极对数';
    if (id==='SPLIT' && v>=1) return '应小于 1';
    if (ratio.has(id) && (v<0 || v>1)) return '应为 0 至 1 的小数，请检查百分比';
    if (v<0) return '仅支持正向电动工况，不能为负';
    if (!v && positive.has(id)) return '需要大于 0';
    return '';
  }
  const L = id => fields[id].label;
  const S = id => symbol[id];
  const textNum = v => Number(v.toPrecision(6)).toString();
  // Both air-gap surfaces are physical diameters, never aliases for shell sizes.
  // The stator face also sets the circumference used for slot and pole pitch.
  const inner={large:'DI',small:'DR',pitch:'DI',outer:false,exclude:['DRI'],
    note:'同心径向内转子，直径及单边机械气隙均用 mm。',
    error:'内转子结构要求定子内径大于转子外径。'};
  const outer={large:'DRI',small:'DS',pitch:'DS',outer:true,exclude:['DI','DR','SPLIT'],
    note:'同心径向外转子，直径及单边机械气隙均用 mm。转子取气隙侧工作内圆。',
    error:'外转子结构要求转子气隙侧内径大于定子铁心外径。'};
  function radialGeometry(kind,options){
    if(kind==='axial'||kind==='linear')return null;
    return options?.rotor==='outer'?outer:inner;
  }
  function engine(values, allowed, excluded=[]) {
    const v=Object.create(null), blocked=new Set(), issues=new Set(), tips=new Set(), results=[];
    const issue=s=>issues.add(s), tip=s=>tips.add(s);
    for (const [id,val] of Object.entries(values || {})) {
      if (!Object.hasOwn(fields,id) || excluded.includes(id) || (allowed && !allowed.includes(id)) || val==null || val==='') continue;
      const msg=valid(id,val);
      if (msg) { issue(L(id)+'，'+msg+'。'); blocked.add(id); }
      else v[id]=val;
    }
    const has=id=>Object.hasOwn(v,id);
    const offer=(id,value,inputs,formula,note='',kind='公式',tol=1e-6)=>{
      if (blocked.has(id) || !inputs.every(has)) return;
      if(integer.has(id) && Math.abs(Math.round(value)-value)<1e-9) value=Math.round(value);
      const problem=valid(id,value);
      if (problem) { issue(L(id)+'计算结果超出适用范围，'+problem+'。请核对'+inputs.map(L).join('、')+'。');return; }
      if (has(id)) {
        if (kind==='公式' && !equal(v[id],value,tol)) {
          issue(L(id)+'与其余数据不一致。按 '+formula+' 得 '+textNum(value)+' '+fields[id].unit+'，当前为 '+textNum(v[id])+'。');
        }
        return;
      }
      if (kind==='公式') v[id]=value;
      const {label,unit}=fields[id];
      results.push({id,value,label,unit,inputs:[...inputs],formula,kind,...(note?{note}:{})});
    };
    // 根据同一条等式只解一个未知数。多于一个未知因子时不造默认值。
    function rel(out, terms, k=[1,''], note='', tol=1e-6) {
      const ids=split(terms), missing=ids.filter(id=>!has(id));
      if (missing.length>1 || (missing.length && !has(out))) return;
      const target=missing[0] || out;
      const rest=ids.filter(id=>id!==target);
      const product=rest.reduce((p,id)=>p*v[id],k[0]);
      const expr=[k[1],...rest.map(S)].filter(Boolean).join(' × ') || '1';
      if (target===out) offer(out,product,rest,S(out)+' = '+expr,note,'公式',tol);
      else if (product>0 && Number.isFinite(product)) {
        offer(target,v[out]/product,[out,...rest],S(target)+' = '+S(out)+' / ('+expr+')',note);
      } else if (v[out]!==0) issue(L(out)+'不为零，但已知乘数为零或溢出，请检查单位。');
      else tip('零值不能作为反算'+L(target)+'的除数。');
    }
    function sum(out,terms,note='',tol=1e-6){
      const ids=split(terms), m=ids.filter(id=>!has(id));
      if (m.length>1 || (m.length && !has(out))) return;
      const rest=ids.filter(id=>id!==m[0]),total=rest.reduce((t,id)=>t+v[id],0);
      if (!m.length) offer(out,total,rest,S(out)+' = '+rest.map(S).join(' + '),note,'公式',tol);
      else offer(m[0],v[out]-total,[out,...rest],S(m[0])+' = '+S(out)+' − '+rest.map(S).join(' − '),note);
    }
    // 一项变平方的幂积，如 Jref · i²、E = Jω²/2。仅取物理正根。
    function squared(out,x,y,k,kText,note=''){
      const prefix=kText ? kText+' × ' : '';
      if(has(x)&&has(y)) offer(out,k*v[x]*v[y]**2,[x,y],S(out)+' = '+prefix+S(x)+' × '+S(y)+'²',note);
      else if(has(out)&&has(y)&&v[y]>0) offer(x,v[out]/(k*v[y]**2),[out,y],S(x)+' = '+S(out)+' / ('+prefix+S(y)+'²)',note);
      else if(has(out)&&has(x)&&v[x]>0) offer(y,Math.sqrt(v[out]/(k*v[x])),[out,x],S(y)+' = √('+S(out)+' / ('+prefix+S(x)+'))',note);
      else if(v[out]>0 && (v[x]===0||v[y]===0)) issue(L(out)+'为正，其他乘数不可为零。');
    }
    function shaft(rated=false){
      const [p,n,t]=rated?['PN','NN','TN']:['POUT','N','T'];
      rel(p,n+' '+t,O,'轴端机械量必须对应同一转速与负载。',rated?0.02:0.01);
      if (!rated && !has(p) && (v[n]===0 || v[t]===0)) {
        const z=v[n]===0?n:t;
        offer(p,0,[z],'Pₒᵤₜ = 0','零速或零转矩时机械功率为零。');
      }
      if (v[n]===0 && v[p]>0) issue('轴速为零时不能输出正机械功率。');
    }
    function electric(rated,type) {
      const [p,u,i,s,pf]=rated?['PIN_N','UN','INOM','SAPP_N','PFN']:['PIN','UL','IL','SAPP','PF'];
      const note=type===3?'适用于平衡三相，使用电机端线电压、线电流及总功率因数。':'使用单相端电压、电流有效值与总功率因数。';
      if (has('M') && v.M!==type) { issue('输入相数与所选机型不符，已跳过交流端口推算。');return; }
      rel(s,u+' '+i,type===3?sqrt3:undefined,note,0.02);
      rel(p,s+' '+pf,undefined,note+'不计其他独立电源。',0.03);
      const [po,prod,eta]=rated?['PN','PROD_N','ETAN']:['POUT','PROD','ETA'];
      if(v[s]!==0 && !has(p)) {
        rel(po,s+' '+prod,undefined,'同一交流端口、无独立辅助输入。只能确定乘积，无法分开估计两项。',0.03);
        if(has(prod)) rel(prod,eta+' '+pf,undefined,'需另知效率或功率因数中的一项。',0.03);
      }
    }
    function efficiency(rated=false) {
      const [po,pi,e]=rated?['PN','PIN_N','ETAN']:['POUT','PIN','ETA'];
      if (v[pi]===0) {
        if (v[po]>0) issue('输入功率为零，稳态电动时无法输出正功率。');
        if (has(e)) issue('输入功率为零时效率无定义。');
        return;
      }
      rel(po,pi+' '+e,undefined,'按同一电机边界的稳态功率平衡。',0.025);
    }
    function poles(){rel('POLES','PP',[2,'2']);}
    function sync(f,ns){
      if (v[f]===0) {tip('零频时不按旋转基波反求磁极或转差率。');return;}
      if (has(f)&&has('PP')) offer(ns,60*v[f]/v.PP,[f,'PP'],S(ns)+' = 60 × '+S(f)+' / p','采用电机端基波频率。','公式',0.005);
      else if(has(ns)&&has('PP')) offer(f,v[ns]*v.PP/60,[ns,'PP'],S(f)+' = '+S(ns)+' × p / 60');
      else if(has(f)&&has(ns)&&v[ns]>0&&!blocked.has('POLES')) {
        const real=60*v[f]/v[ns], p=Math.round(real);
        if(p>0 && equal(real,p,0.005)) offer('PP',p,[f,ns],'p = 60 × '+S(f)+' / '+S(ns),'同步关系取整，容许 0.5% 读数误差。');
        else issue('同步转速与基波频率无法对应整数极对数，请核对轴速和电机端频率。');
      }
    }
    function slip(ns,n,s,f,f2){
      if (v[ns]>0 && has(n)) {
        if (v[n]>v[ns]) {issue(L(n)+'高于同步转速，请核对频率、极数、转速或是否发电运行。');return;}
        offer(s,1-v[n]/v[ns],[ns,n],S(s)+' = 1 − '+S(n)+' / '+S(ns),'转差率以小数表示。','公式',0.01);
        if (v[ns]===v[n]) tip('轴速等于同步速。异步机带载时请核对转速是否经过取整。');
      } else if(has(ns)&&has(s)) offer(n,v[ns]*(1-v[s]),[ns,s],S(n)+' = '+S(ns)+' × (1 − '+S(s)+')');
      else if(has(n)&&has(s)&&v[s]<1) offer(ns,v[n]/(1-v[s]),[n,s],S(ns)+' = '+S(n)+' / (1 − '+S(s)+')');
      if (v[s]===1 && v[n]>0) issue('转差率为 1 表示静止，与正轴速冲突。');
      if (v[f]!==0) rel(f2,f+' '+s,undefined,'只计正向基波。');
    }
    function geometry({large:a,small:b,note,error,outer:isOuter}=inner){
      if(has(a)&&has(b)){
        if(v[a]<=v[b]){issue(error);return;}
        offer('GAP',(v[a]-v[b])/2,[a,b],'δ = ('+S(a)+' − '+S(b)+') / 2',note,'公式',0.005);
        offer('DAVG',(v[a]+v[b])/2,[a,b],'Dₘ = ('+S(a)+' + '+S(b)+') / 2',note);
      }else if(has(b)&&has('GAP'))offer(a,v[b]+2*v.GAP,[b,'GAP'],S(a)+' = '+S(b)+' + 2δ',note);
      else if(has(a)&&has('GAP'))offer(b,v[a]-2*v.GAP,[a,'GAP'],S(b)+' = '+S(a)+' − 2δ',note);
      else if(isOuter&&has('DAVG')){
        if(has('GAP')){
          if(v.DAVG<=v.GAP){issue('气隙中径必须大于单边气隙。');return;}
          offer(a,v.DAVG+v.GAP,['DAVG','GAP'],S(a)+' = Dₘ + δ',note);
          offer(b,v.DAVG-v.GAP,['DAVG','GAP'],S(b)+' = Dₘ − δ',note);
        }else if(has(a)){
          if(v[a]>=2*v.DAVG){issue('气隙中径必须大于转子气隙侧内径的一半。');return;}
          offer('GAP',v[a]-v.DAVG,[a,'DAVG'],'δ = '+S(a)+' − Dₘ',note);
        }
        else if(has(b))offer('GAP',v.DAVG-v[b],['DAVG',b],'δ = Dₘ − '+S(b),note);
      }
    }
    function temperature(){
      const a=v.ALPHA20, dt=v.TEMP-20;
      if(has('TEMP')&&a>0&&1+a*dt<=0){issue('该温度下线性电阻模型失效。');return;}
      if (has('TEMP')&&a>0&&has('R20')) offer('RPH',v.R20*(1+a*dt),['R20','ALPHA20','TEMP'],'Rₚₕ = R₂₀ × [1 + α₂₀ (θ − 20)]');
      else if(has('TEMP')&&a>0&&has('RPH')) offer('R20',v.RPH/(1+a*dt),['RPH','ALPHA20','TEMP'],'R₂₀ = Rₚₕ / [1 + α₂₀ (θ − 20)]');
      else if(has('RPH')&&has('R20')&&a>0) offer('TEMP',20+(v.RPH/v.R20-1)/a,['RPH','R20','ALPHA20'],'θ = 20 + (Rₚₕ / R₂₀ − 1) / α₂₀');
      else if(has('RPH')&&has('R20')&&has('TEMP')&&dt!==0) offer('ALPHA20',(v.RPH/v.R20-1)/dt,['RPH','R20','TEMP'],'α₂₀ = (Rₚₕ / R₂₀ − 1) / (θ − 20)');
    }
    function loop(fn) {
      for(let i=0;i<30;i++){
        const count=results.length;
        fn();
        if(count===results.length) break;
      }
    }
    function finish(){return {results,issues:[...issues],tips:[...tips]};}
    return {v,has,blocked,issue,tip,offer,rel,sum,squared,shaft,electric,efficiency,poles,sync,slip,geometry,temperature,loop,finish};
  }
  function solve(values,kind='unknown',options={}) {
    const geo=radialGeometry(kind,options);
    const ctx=engine(values,null,geo?.exclude||split('DI DR DRI DS GAP DAVG SPLIT SLOTPITCH POLEPITCH'));
    const {v,has,blocked,offer,issue,tip,rel,shaft,electric,efficiency,poles,sync,slip,geometry,sum}=ctx;
    const im=kind==='im3'||kind==='im1';
    const synchronous=['syn','pmsm','bldc'].includes(kind);
    const phases=kind==='im3'?3:kind==='im1'?1:0;
    const ports=[[true,'FN','NS_N','NN','IM_SN_RATED','IM_F2_N'],[false,'F','NS','N','IM_S','IM_F2']];
    ctx.loop(()=>{
      shaft(true);shaft();
      rel('W','N',O);
      rel('POUT','PN LOADR',undefined,'仅比较同一电机额定和运行轴功率。',0.02);
      if (kind!=='step') poles();
      for(const [rated,f,ns,n,s,f2] of ports) {
        if (phases) electric(rated,phases);
        else if (kind==='dc' && rated) rel('PIN_N','UN INOM',undefined,'限单一稳态直流供电端，若有独立励磁须另计。',0.025);
        else if (['pmsm','syn'].includes(kind) && v.M===3) electric(rated,3);
        efficiency(rated);
        if (im||synchronous) {
          if(synchronous && v[n]>0 && !has(ns)) offer(ns,v[n],[n],S(ns)+' = '+S(n),'稳定同步运行，使用电机轴速。');
          sync(f,ns);
          if (synchronous && has(ns)) offer(n,v[ns],[ns],S(n)+' = '+S(ns),'限同步运行，电机端基波频率须与当前工况对应。','公式',0.005);
          if(im) slip(ns,n,s,f,f2);
        }
      }
      if (kind==='dc') rel('DC_PA','DC_UA DC_IA',undefined,'仅电枢端稳态输入，另励磁支路不在内。');
      rel('PDC','UDC IDC',undefined,'同一端口稳态直流，存在纹波时应取瞬时功率的时间平均。');
      if (v.PDC!==0) {
        rel('PIN','PDC ETADRV',undefined,'限驱动器只向本电机供电且无其他输入。',0.025);
        rel('POUT','PDC ETASYS',undefined,'仅比较同一系统稳态直流输入与机械输出。',0.025);
      }
      rel('ETASYS','ETADRV ETA',undefined,'驱动器与电机串联，功率边界一致。',0.025);
      if (v.PIN>=0&&v.POUT>v.PIN) issue('轴功率高于电机输入功率，请检查单位、工况或外部供能。');
      else sum('PIN','POUT PLOSS','同一稳态电动工况。',0.025);
      if(geo){
        geometry(geo);
        if(!geo.outer){
          if(has('DI')&&has('DS')&&v.DI>=v.DS) issue('定子内径必须小于外径。');
          else rel('DI','DS SPLIT',undefined,'径向内转子，内外径均按铁心尺寸。');
        }
        if(im||synchronous){
          const note=geo.outer?'沿定子齿顶外圆量取。':'沿定子孔圆量取。';
          rel(geo.pitch,'Q SLOTPITCH',[1/PI,'(1/π)'],note);
          rel(geo.pitch,'POLES POLEPITCH',[1/PI,'(1/π)'],note);
        }
      }
    });
    if (im && !has('PP') && !has('POLES') && !blocked.has('POLES') && !blocked.has('PP')) {
      const choices=[];
      for(const [,f,ns,n,s] of ports) {
        if (!(v[f]>0&&v[n]>0) || has(ns) || has(s)) continue;
        const q=60*v[f]/v[n];
        if(q<1){issue('该频率下轴速高于两极同步速，请检查电机侧频率、轴速或发电工况。');continue;}
        if(equal(q,Math.round(q),1e-8)){tip(L(n)+'恰好落在同步速，先确认读数是否为取整值或同步速。');continue;}
        const p=Math.floor(q);
        if(p>=1&&Number.isSafeInteger(2*p)) choices.push({f,ns,n,s,p});
      }
      if(choices.length) {
        const top=choices.reduce((a,b)=>a.p<=b.p?a:b);
        const inputs=choices.flatMap(c=>[c.f,c.n]);
        const note='假设正向电动且选择最小正转差。'+(top.p>1?'更少的极数仍可能成立。':'')+'需查铭牌或绕组确认。';
        offer('POLES',2*top.p,inputs,'2p = 2 × floor(60f/n)'+(choices.length>1?'，各工况取较小值':''),note,'候选');
        for (const {f,ns,n,s} of choices) {
          const speed=60*v[f]/top.p;
          offer(ns,speed,inputs,S(ns)+' = 120 × '+S(f)+' / '+(2*top.p),note,'候选');
          offer(s,1-v[n]/speed,inputs,S(s)+' = 1 − '+S(n)+' / '+textNum(speed),note,'候选');
        }
        tip('确认磁极总数后，可将候选同步转速与转差率改为确定计算值。');
      }
    }
    function bounds(p,t,n,ids,rate) {
      const possible=ids.filter(has);
      if(!possible.length)return;
      const source=possible.reduce((a,b)=>v[a]<=v[b]?a:b);
      const max=v[source];
      if(has(p)&&v[p]>max*1.001) issue(L(p)+'超过'+L(source)+'所允许的稳态上限。');
      if(has(p)||v[n]===0)return;
      const note='仅限稳态、单一路径供能、无外力拖动。按无损耗极限，实际输出通常更低。';
      offer(rate?'PN_MAX':'POUT_MAX',max,[source],S(p)+' ≤ '+S(source),note,'界限');
      if(!has(t)&&v[n]>0) offer(rate?'TN_MAX':'T_MAX',max/(O[0]*v[n]),[source,n],S(t)+' ≤ 60 × '+S(source)+' / (2π × '+S(n)+')',note,'界限');
    }
    bounds('PN','TN','NN',['PIN_N','SAPP_N'],true);
    bounds('POUT','T','N',['PIN','PDC','SAPP',...(kind==='dc'?['DC_PA']:[])],false);
    if(has('PDC') && !has('POUT')) tip('补充直流至轴端效率，或在同一运行点测量轴转矩与转速，可求实际轴功率。');
    if(has('DC_PA')&&!has('PIN')) tip('若确认电枢是唯一输入，可将电枢输入功率填入电机输入有功。');
    if(phases && has('SAPP_N')&&!has('PIN_N')) tip('补充额定功率因数或额定输入有功，可分离功率因数与效率。');
    if(kind==='unknown')tip('确认电机类型与电源端口后再推算电气参数。');
    if(kind==='bldc')tip('无刷直流电机须区分直流母线、相电流和电机端电气基波。');
    if(['syn','pmsm'].includes(kind)&&!has('M'))tip('若电机端为平衡三相，请将相数填为 3 后计算输入功率。');
    if(im&&!has('POLES')&&!(has('NN')&&has('FN'))&&!(has('N')&&has('F')))tip('补充磁极数，或同一工况下的电机端频率与轴速。');
    if(has('PN')&&!has('TN')&&!has('NN'))tip('补充额定转速或额定轴转矩，即可求另一项。');
    if(has('N')&&!has('T')&&!has('POUT')&&!has('PDC'))tip('实测轴速不能直接代替额定转速。补充同一工况的轴转矩或输出功率。');
    if(!Object.keys(v).length)tip('先填可确认的参数，未知量请留空。');
    return ctx.finish();
  }

  const calculators=[];
  const operations=new Map();
  function add(id,title,category,description,names,formula,example,run,note=''){
    calculators.push({id,title,category,description,fields:split(names),formula,example,note});
    operations.set(id,run);
  }
  const mech='机械与传动',elec='电功率',wind='结构与绕组',heat='损耗与热',speed='转速与频率';
  add('shaft','功率、转矩与转速',mech,'输入任意两项，计算同一工况的第三项。','POUT N T','P = 2πnT / 60',{POUT:7500,N:1450},c=>c.shaft());
  add('omega','转速与角速度',speed,'换算每分钟转数、机械角速度和轴转频。','N W INS_FREQ','ω = 2πn / 60，fᵣ = n / 60',{N:1500},c=>{c.rel('W','N',O);c.rel('N','INS_FREQ',[60,'60']);});
  add('sync','同步转速与极数',speed,'输入电机端频率、同步速或极数中的任意两项。','F POLES NS','nₛ = 120f / (2p)',{F:50,POLES:4},c=>{c.poles();c.sync('F','NS');},'异步机带载轴速不能当作同步速。');
  add('slip','异步机转差与转子频率',speed,'计算正向基波的转差率与转子频率。','F POLES NS N IM_S IM_F2','s = 1 − n / nₛ，f₂ = sf',{F:50,POLES:4,N:1450},c=>{c.poles();c.sync('F','NS');c.slip('NS','N','IM_S','F','IM_F2');},'按正向电动运行计算。');
  for (const m of [3,1]) add('ac'+m,m===3?'三相交流功率':'单相交流功率',elec,'换算电压、电流、功率因数、效率与轴功率。','UL IL PF SAPP PIN ETA POUT',(m===3?'S = √3 UI':'S = UI')+'，P = S × PF，Pₒᵤₜ = ηP',{UL:m===3?380:220,IL:5,PF:0.82,ETA:0.88},c=>{c.electric(false,m);c.efficiency();},'三相采用平衡线量，效率与功率因数填小数。');
  add('dc','直流输入与轴端输出',elec,'在直流供电侧与机械轴端之间换算。','UDC IDC PDC ETASYS POUT N T','Pdc = Udc Idc，Pₒᵤₜ = ηsys Pdc',{UDC:24,IDC:2,N:3000,ETASYS:0.8},c=>{c.rel('PDC','UDC IDC');c.rel('POUT','PDC ETASYS');c.shaft();},'系统效率应包含驱动器损耗。');
  add('efficiency','效率与功率损耗',heat,'输入至少两个相互独立的量。','PIN POUT ETA PLOSS','Pₒᵤₜ = η Pᵢₙ，P损 = Pᵢₙ − Pₒᵤₜ',{PIN:1800,POUT:1500},c=>{c.efficiency();c.sum('PIN','POUT PLOSS');if(c.has('ETA')&&c.has('PLOSS')&&!c.has('PIN')&&c.v.ETA<1)c.offer('PIN',c.v.PLOSS/(1-c.v.ETA),['PLOSS','ETA'],'Pᵢₙ = P损 / (1 − η)');});
  for (const star of [true,false]) add(star?'star':'delta',star?'星形接法线相换算':'三角形接法线相换算',elec,'换算平衡三相电压和电流有效值。','UL UP IL IP',star?'U = √3 Uₚₕ，I = Iₚₕ':'U = Uₚₕ，I = √3 Iₚₕ',{UL:380,IL:10},c=>{c.rel('UL','UP',star?sqrt3:undefined);c.rel('IL','IP',star?undefined:sqrt3);},'限平衡三相正弦供电。');
  add('gear','减速器转速与转矩',mech,'在电机侧和负载侧之间折算转速、转矩。','N T RATIO ETAG NLOAD TLOAD','n = i nL，TL = i ηg T',{N:1440,T:10,RATIO:12,ETAG:0.95},c=>{c.rel('N','RATIO NLOAD');c.rel('TLOAD','RATIO ETAG T');},'限电机向负载正向传递功率。');
  add('inertia','折算惯量与总惯量',mech,'按传动比平方折算，再合计电机轴惯量。','RATIO JLOAD JREF J JTR JTOT','Jref = JL / i²，JΣ = J + Jg + Jref',{RATIO:5,JLOAD:0.5,J:0.012,JTR:0.001},c=>{c.squared('JLOAD','JREF','RATIO',1,'');c.sum('JTOT','J JTR JREF');},'传动机构惯量可忽略时明确填 0。');
  add('radius','回转半径与转子惯量',mech,'按转子质量和回转半径求惯量。','MROT RGYR J','J = mᵣ (rₖ / 1000)²',{MROT:2,RGYR:40},c=>c.squared('J','MROT','RGYR',1e-6,'10⁻⁶'),'回转半径用 mm，不等于转子外半径。');
  add('acceleration','加速转矩',mech,'计算驱动总惯量所需的净转矩。','JTOT ACC TACC','Tacc = JΣ α',{JTOT:0.08,ACC:150},c=>c.rel('TACC','JTOT ACC'),'电机总转矩还需计入负载和摩擦。');
  add('energy','转子动能',mech,'由转速与转子惯量换算动能。','J N W EK','Eₖ = Jω² / 2',{J:0.02,N:3000},c=>{c.rel('W','N',O);c.squared('EK','J','W',0.5,'½');});
  add('gap','内转子 · 定转子直径与气隙',wind,'按定子内径与转子外径计算单边气隙及气隙中径。','DI DR GAP','δ = (Dₛᵢ − Dᵣ) / 2',{DI:130,DR:129},c=>c.geometry(inner),inner.note);
  add('gapOuter','外转子 · 定转子直径与气隙',wind,'按转子气隙侧内径与定子外径计算单边气隙及气隙中径。','DS DRI GAP','δ = (Dᵣᵢ − Dₛₒ) / 2',{DS:50,DRI:51},c=>c.geometry(outer),outer.note);
  add('slots','槽距、极距与槽配合',wind,'内转子机按定子内径、相数与槽极数求节距。','DI Q M POLES QSLOT SLOTPITCH POLEPITCH','q = Qₛ / (2p m)，τₛ = πDₛᵢ / Qₛ',{DI:130,Q:36,POLES:4,M:3},c=>{c.rel('Q','QSLOT POLES M');c.rel('DI','Q SLOTPITCH',[1/PI,'(1/π)']);c.rel('DI','POLES POLEPITCH',[1/PI,'(1/π)']);},'适用于定子内圆均匀开槽及对称交流绕组。');
  add('wire','圆线截面与电流密度',wind,'计算裸铜截面和单支路电流密度。','DWIRE NWIRE ACOND IP_WIRE JCU','Ac = π a d₀² / 4，j = Ic / Ac',{DWIRE:0.8,NWIRE:2,IP_WIRE:5},c=>{c.squared('ACOND','NWIRE','DWIRE',PI/4,'(π/4)');c.rel('IP_WIRE','ACOND JCU');},'并绕股数不等于每相并联支路数。');
  add('resistance','绕组电阻与温度',heat,'用同一绕组的电阻变化估算平均温度。','R20 ALPHA20 TEMP RPH','Rₚₕ = R₂₀ [1 + α₂₀ (θ − 20)]',{R20:1.2,ALPHA20:0.00393,TEMP:85},c=>c.temperature(),'示例为铜导体近似系数，实际按材料报告填写。');
  add('copper','定子铜耗',heat,'用各相绕组电流和相电阻计算总损耗。','M IP RPH PCU','Pcu = m Iₚₕ² Rₚₕ',{M:3,IP:5,RPH:0.4},c=>{const {v,has,offer}=c;if(has('M')&&has('RPH')&&has('IP'))offer('PCU',v.M*v.RPH*v.IP**2,['M','IP','RPH'],'Pcu = m Iₚₕ² Rₚₕ');else if(has('M')&&has('RPH')&&has('PCU'))offer('IP',Math.sqrt(v.PCU/v.M/v.RPH),['PCU','M','RPH'],'Iₚₕ = √(Pcu / (m Rₚₕ))');else if(has('PCU')&&v.IP>0&&has('M'))offer('RPH',v.PCU/v.M/v.IP**2,['PCU','M','IP'],'Rₚₕ = Pcu / (m Iₚₕ²)');else if(has('PCU')&&v.IP>0&&has('RPH'))offer('M',v.PCU/v.RPH/v.IP**2,['PCU','RPH','IP'],'m = Pcu / (Rₚₕ Iₚₕ²)');},'限相电阻和相电流相同，忽略附加交流损耗。');
  add('thermal','温升与热时间常数',heat,'单节点模型的稳态温升和响应时间。','PLOSS RTH RISE CTH TAUTH','Δθ = P损 Rθ，τθ = Rθ Cθ',{PLOSS:80,RTH:0.6,CTH:420},c=>{c.rel('RISE','PLOSS RTH');c.rel('TAUTH','RTH CTH');},'同一散热条件及热源位置，不能代替局部热点校核。');
  function calculate(calcId,values) {
    const spec=calculators.find(x=>x.id===calcId);
    if(!spec) return {results:[],issues:['未找到对应的计算器。'],tips:[]};
    const c=engine(values,spec.fields);
    c.loop(()=>operations.get(calcId)(c));
    const out=c.finish();
    if(!out.results.length&&!out.issues.length&&!out.tips.length){
      const missing=spec.fields.filter(id=>!c.has(id));
      out.tips.push(missing.length?'请补充相互独立的已知量。尚缺 '+missing.map(L).join('、')+'。':'已知量在当前公式容差内一致。');
    }
    return out;
  }
  const api={fields,calculators,solve,calculate,radialGeometry};
  root.MWPhysics=api;
  if(typeof module!=='undefined' && module.exports) module.exports=api;
})(globalThis);
