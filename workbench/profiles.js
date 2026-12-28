// SPDX-License-Identifier: GPL-3.0-only
// Shared display metadata and admissible inputs for the estimator.
(function (root) {
  'use strict'
  const limits=root.MMLimits||require('./limits.js')
  const names = {
    unknown:'机型待确认', im3:'三相异步电机', im1:'单相异步电机',
    pmsm:'永磁同步电机', bldc:'无刷直流电机', axial:'轴向磁通电机',
    linear:'直线电机', dc:'有刷直流电机', syn:'其他同步电机', step:'步进电机'
  }
  const topologies = {
    '1s1r':{label:'单定子单转子', stack:'SR', faces:1},
    '2s1r':{label:'双定子单转子', stack:'SRS', faces:2},
    '1s2r':{label:'双转子单定子', stack:'RSR', faces:2}
  }
  const fields = {}
  function group(group, rows) {
    for (const [id,label,unit,hint] of rows) fields[id]={label,unit,hint:hint||label,group}
  }
  group('驱动与电机常数', [
    ['KV','Kv 转速常数','r/min/V','按厂家给出的空载转速常数估计。核对母线电压定义、驱动方式和占空比。'],
    ['BV_RATED','额定电压','V','无刷驱动系统额定母线电压。计算额定输入功率时需使用同一额定点的直流母线电流。'],
    ['U0','空载电压','V','空载运转时驱动器直流母线上的电压，与空载电流和空载转速同时测得。'],
    ['P0DC','空载输入功率','W','空载运转时驱动器直流输入功率，包含驱动器损耗。'],
    ['AC_U0','交流空载电压','V','同一空载试验点的端电压有效值。平衡三相机填线电压。'],
    ['AC_S0','空载视在功率','VA','单相或平衡三相的空载端口视在功率。计算有功功率还需要该点的功率因数。'],
    ['DC_U0','空载电枢电压','V','有刷直流电机空载时的电枢端直流电压。'],
    ['DC_P0','空载电枢功率','W','同一空载工况下的电枢直流输入功率，独立励磁回路另计。'],
    ['KV0','表观空载转速常数','r/min/V','同一空载工况的转速与母线电压之比。受占空比、压降和损耗影响，和厂家 Kv 分开记录。'],
    ['LPH','相电感','H','单相绕组的等效电感。核对频率、电流和转子位置，勿直接代入线间值。'],
    ['TAUE','电气时间常数','s','同一相绕组在线性 RL 模型下的时间常数。相电感除以相电阻。'],
    ['KT','Kt 转矩常数','N·m/A','须与电机电流的相、线、峰值或有效值定义一致。'],
    ['IKT','电机电流','A','与 Kt 或 Kf 的定义一致，不能用母线电流替代。'],
    ['TEM','电磁转矩','N·m','尚未扣除机械损耗，不能直接作为轴转矩。'],
    ['N0','空载转速','r/min','实测值与按 Kv 推算的理想空载转速可能不同。'],
    ['I0','空载电流','A','无刷直流机取空载母线电流，有刷直流机取空载电枢电流，交流机取端口线电流有效值。'],['DC_KN','电枢转速常数','r/min/V'],['DC_KT','电枢转矩常数','N·m/A'],
    ['DC_IF','励磁电流','A'],['DC_UF','励磁电压','V'],
    ['SY_IF','转子励磁电流','A'],['SY_LD','直轴电感','H'],['SY_LQ','交轴电感','H'],
    ['SY_KTR','转矩常数','N·m/A','按线电流有效值定义。'],
    ['IM_CSTART','起动电容','μF'],['IM_CRUN','运行电容','μF'],
    ['ST_ANGLE','整步角','°'],['ST_HOLD','保持转矩','N·m','静止通电工况，不可用作连续运行转矩。'],
    ['ST_MICRO','细分数','倍'],['ST_FREQ','指令脉冲频率','脉冲/s'],['ST_IMAX','设定相电流峰值','A'],
    ['ST_NCMD','指令机械转速','r/min','按驱动脉冲换算，需另核失步。']
  ])
  for(const f of limits.designFields)fields[f.id]=f
  fields.BIR_KIND={label:'额定电流类型',unit:'',group:'额定工作点与型号',
    hint:'核对额定电流所在端口。只有直流母线电流可与额定母线电压相乘。',
    choices:[['bus','直流母线电流'],['motor','与 Kt 配套的电流'],['phase','相电流']]}
  group('开路反电势', [
    ['SY_KELL','反电势常数 Ke','V/(kr/min)','每 1000 r/min 机械转速下的开路线间基波有效值。请核对接法与温度。'],
    ['EMF_LL','开路线间反电势','V','开路试验中测得的线间基波有效值。勿填相电压、峰值或直流母线电压。'],
    ['EMF_N','反电势测试转速','r/min','与开路线间反电势同一次测试的机械转速。']
  ])
  group('轴向磁通电机', [
    ['AX_RO','有效外半径','mm','工作环带的外半径，不含机壳。'],
    ['AX_RI','有效内半径','mm','工作环带内半径，须小于外半径。'],
    ['AX_G','单侧轴向气隙','mm','填写一侧气隙，双面结构不相加。'],
    ['AX_N','工作气隙面数','面','根据定子与转子的组合确定。'],
    ['AX_SIG','平均切向应力','Pa','假设每个有效工作面上的切向应力均匀。'],
    ['AX_AREA','单面环带面积','m²'],['AX_RM','等效作用半径','mm']
  ])
  group('直线电机', [
    ['LN_FORCE','工作点推力','N','同一时刻、沿运动方向的推力。'],
    ['LN_V','直线速度','m/s'],['LN_POWER','机械功率','W','工作点推力乘以同一时刻的速度。'],
    ['LN_STROKE','有效行程','mm'],['LN_KF','Kf 推力常数','N/A','按厂家指定的电机电流定义。'],
    ['LN_MASS','总移动质量','kg','动子、负载及所有随动部件的总质量。'],
    ['LN_ACC','加速度','m/s²'],['LN_LOAD','等效阻力','N','匀速无阻力或不加速时请显式填写对应的 0。'],
    ['LN_FA','惯性推力','N'],['LN_CONT','连续推力','N'],['LN_PEAK','峰值推力','N'],
    ['LN_GAP','法向工作气隙','mm'],['LN_TAU','单极极距','mm'],['LN_NORMAL','法向磁吸力','N']
  ])
  const words=s=>s.trim().split(/\s+/)
  const ac='PN NN UN INOM FN POLES TN ETAN PFN FRAME MODEL MAKER'
  const backEMF='SY_KELL EMF_LL EMF_N'
  const emfKinds=['bldc','pmsm','axial']
  const radial='DOUT LBODY DSHAFT MASS HAX LALL DS DI DR GAP LSTACK Q PP'
  const supply='UDC IDC ETASYS ETADRV'
  const rotary='N T POUT PIN ETA'
  const nameplateCodes='IECODE ICCODE'
  const acTest='AC_U0 I0 AC_S0 N0 '+nameplateCodes
  const acRun=rotary+' F UL IL PF '+supply
  // One definition drives both the form and the per-machine allowlist.
  function windingGroups(kind){
    const wire=['导线与电流密度','DWIRE NWIRE ACOND IP_WIRE JCU',
      '按相同圆线计算裸铜截面。并绕股数是每匝的股数，导体电流取一条支路的有效值。']
    if(kind==='dc')return [
      ['电阻记录','RLL R20','电刷两端的实测值填端间直流电阻。20 ℃ 相电阻仅用于保留单独的绕组记录。'],wire
    ]
    const simple=['linear','step'].includes(kind)
    const axes=['pmsm','syn'].includes(kind)
    return [
      ['电阻与电感','RPH LPH RLL TAUE'+(axes?' SY_LD SY_LQ':''),
        '相电阻和相电感取同一相的等效值。端间直流电阻单独记录。'],
      simple?['相数与接法','M CONN']:['接法与线圈','M CONN LAYERS PITCH COILS BRANCH NC NT KW'+(kind==='im1'?'':' QSLOT'),
        '跨距按槽距数填写。并联支路数按每相计，串联匝数按每条支路计。'],
      wire,
      ['绕组温度','R20 TEMP ALPHA20','用同一绕组的 20 ℃ 参考电阻和材料温度系数换算工作温度下的相电阻。']
    ]
  }
  const profiles={}
  function profile(kind,plate,shape,run,extra){
    const winding=windingGroups(kind).flatMap(g=>words(g[1]))
    profiles[kind]={plate:words(plate),shape:words(shape),winding,run:words(run),extra:words(extra)}
  }
  profile('unknown',ac,radial+' IM_Q2',acRun+' IM_S DC_UA DC_IA','N0 I0 SY_HM X_IM_BARS '+nameplateCodes)
  profile('im3',ac,radial+' IM_Q2',acRun+' IM_S',acTest+' X_IM_BARS')
  profile('im1',ac,radial+' IM_Q2',acRun+' IM_S','IM_CSTART IM_CRUN '+acTest+' X_IM_BARS')
  profile('pmsm',ac+' '+backEMF,radial+' SY_HM',acRun,'SY_KTR '+acTest)
  profile('syn',ac,radial,acRun+' SY_IF',acTest)
  const driveGroups=[
    ['厂家上限','KV BV_MAX BIMAX BPMAX BI_KIND BP_KIND BI_SEC BP_SEC'],
    ['最大转矩与工作点','KT N UDC IDC IKT ETASYS','Kt 配合最大电机电流估算电磁转矩。按功率推算轴端上界时，请填写带载转速。'],
    ['开路反电势',backEMF,'三项任选两项。Ke 按线间基波有效值定义，开路测试转速单独填写。'],
    ['空载试验','U0 I0 N0 P0DC','空载电压和电流取自同一时刻的直流母线。'],
    ['额定工作点与型号','BV_RATED INOM BIR_KIND PIN_N ETAN PN NN TN POLES MODEL MAKER','额定电流类型不明时可留空。仅用直流母线电流计算输入功率，系统效率含驱动器损耗。']
  ]
  profile('bldc',driveGroups.map(g=>g[1]).join(' '),radial+' SY_HM',
    'T POUT PIN ETA TEM ETADRV','KV0 FRAME '+nameplateCodes)
  profile('dc','UN INOM PN NN TN ETAN DC_KN DC_KT DC_U0 I0 N0 DC_P0 MODEL MAKER',radial.replace(' Q PP',''),
    'DC_UA DC_IA TEM DC_UF DC_IF '+rotary+' '+supply,'FRAME ICCODE')
  profile('step','ST_ANGLE ST_MICRO ST_HOLD ST_IMAX UDC IDC MODEL MAKER',radial.replace(' PP',''),
    'ST_FREQ '+rotary+' ETASYS ETADRV','ICCODE FRAME')
  profile('axial','AX_RO AX_RI AX_SIG AX_G PN NN TN POLES MODEL MAKER '+backEMF,
    'Q PP SY_HM DOUT LBODY LALL DSHAFT MASS','KT IKT TEM '+supply+' '+rotary+' F UL IL PF',
    'UN INOM FN PFN ETAN '+acTest)
  profile('linear','LN_FORCE LN_V LN_POWER LN_KF LN_MASS LN_ACC LN_LOAD IKT LN_CONT LN_PEAK LN_STROKE LN_GAP',
    'LN_TAU LN_NORMAL MASS LBODY LALL','UDC IDC ETASYS PDC','MODEL MAKER ICCODE')

  const tabs=['plate','shape','winding','run','extra']
  const rotors={inner:'内转子',outer:'外转子'}
  const isRadial=kind=>Object.hasOwn(profiles,kind)&&!['axial','linear'].includes(kind)
  const rotorOf=(kind,rotor)=>isRadial(kind)?rotor==='outer'?'outer':'inner':''
  const gapFields=rotor=>rotor==='outer'?['DS','DRI','GAP']:['DI','DR','GAP']
  const sections=(kind,rotor)=>{
    const form=profiles[kind]
    if(rotorOf(kind,rotor)!=='outer')return form
    return {...form,shape:form.shape.filter(id=>id!=='DI').map(id=>id==='DR'?'DRI':id)}
  }
  const primary=(kind,rotor)=>{const form=sections(kind,rotor);return tabs.flatMap(t=>form[t])}
  const common='TEMP ALPHA20 RTH RISE CTH TAUTH IP_WIRE ACOND JCU PCU'
  const shaft='W LOADR J JLOAD JREF JTR JTOT ACC TACC EK MROT RGYR RATIO ETAG NLOAD TLOAD PLOAD'
  // Extra physics fields must obey the same machine boundaries as the main form.
  function allowed(kind,physics,rotor){
    const list=new Set(primary(kind,rotor))
    if(kind==='unknown')for(const id of Object.keys(physics))list.add(id)
    let more=common
    if(kind!=='linear')more+=' '+shaft+' PIN_N PDC PLOSS'
    if(!['axial','linear'].includes(kind))more+=' DAVG SPLIT LFE SLOTPITCH POLEPITCH'
    if(['im3','im1','pmsm','syn','axial'].includes(kind))more+=' SAPP SAPP_N PROD PROD_N UP IP NS NS_N'
    if(['im3','im1'].includes(kind))more+=' IM_SN_RATED IM_F2 IM_F2_N'
    if(['im3','pmsm','syn','axial','bldc'].includes(kind))more+=' QSLOT'
    if(kind==='dc')more+=' DC_PA'
    for(const k of words(more))if(Object.hasOwn(physics,k))list.add(k)
    if(rotorOf(kind,rotor)==='outer')for(const id of ['DI','DR','SPLIT'])list.delete(id)
    else list.delete('DRI')
    return [...list]
  }
  const api={names,topologies,fields,profiles,primary,allowed,tabs,driveGroups,windingGroups,emfKinds,
    rotors,radial:isRadial,rotorOf,gapFields,sections}
  root.MMProfiles=api
  if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
