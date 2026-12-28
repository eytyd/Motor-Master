// SPDX-License-Identifier: GPL-3.0-only
/* Motor Master. Perturb observations, never write the simulated data to a project. */
(function(root){
'use strict'
const physical=root.MWPhysics||require('./physics.js')
const Limits=root.MMLimits||require('./limits.js')
const Profiles=root.MMProfiles||require('./profiles.js')
const MapData=root.MMMeasureMap||require('./measurement-map.js')
const Joint=root.MMJoint||require('./joint.js')
const Formulas=root.MMInterval||require('./interval.js')
const Engine=root.MMMaster||require('./engine.js')
const words=s=>s.split(' '), own=(o,k)=>Object.hasOwn(o,k)
const bldcVoltage=words('BV_RATED BV_MAX UDC U0')
const specLimits=Limits.ids
const specFields=new Set([...specLimits,...words('KV KT MODEL MAKER FRAME POLES PP M Q')])
const noLoad=words('N0 U0 I0 KV0 P0DC')
function currentPort(kind){
 if(kind==='bldc')return ['空载母线电流','取与空载母线电压同一时刻的直流输入电流，区分电机相电流。']
 if(kind==='dc')return ['空载电枢电流','取空载时电枢回路的直流电流，不含独立励磁电流。']
 if(kind==='im1')return ['空载端电流','取单相电机空载试验时的端电流有效值。']
 return ['空载线电流','取空载电压对应的电机端线电流有效值，按平衡三相计算。']
}
// Keep the goal picker and the automatic ranking on the same machine-specific targets.
function groupsFor(kind,rotor){
 const winding=kind==='dc'?[]:words('RPH LPH TAUE')
 const emf=Profiles.emfKinds.includes(kind)?words('SY_KELL EMF_LL EMF_N'):[]
 if(kind==='linear')return {
   rated:[],structure:[],winding,emf,
   run:words('LN_FORCE LN_POWER LN_V LN_FA LN_KF IKT PDC ETASYS')
 }
 const im=kind==='im3'||kind==='im1',ac=im||['syn','pmsm','axial'].includes(kind)
 const rated=kind==='step'?[]:words('TN PN NN PIN_N ETAN')
 if(ac||kind==='dc'||kind==='bldc')rated.push('INOM')
 if(kind==='bldc')rated.push('BV_RATED')
 const run=words('T POUT N PIN ETA PLOSS PDC ETASYS ETADRV')
 if(kind!=='step')run.push('LOADR')
 const structure=kind==='axial'?words('AX_AREA AX_RM AX_SIG TEM Q QSLOT POLES'):
   rotor==='outer'?words('GAP DAVG DS DRI LSTACK'):words('GAP DAVG DI DS DR LSTACK SPLIT')
 if(kind!=='dc'&&kind!=='axial')structure.push('Q')
 if(ac){
   rated.push('SAPP_N','PFN','PROD_N')
   run.push('SAPP')
 }
 if((ac&&kind!=='axial')||kind==='bldc')structure.push('SLOTPITCH','POLEPITCH','QSLOT')
 if(ac||kind==='bldc'||kind==='unknown'){
   rated.push('POLES')
   if(kind!=='axial')structure.push('POLES')
 }
 if(im){
   rated.push('NS_N','IM_SN_RATED','IM_F2_N')
   run.push('NS','IM_S','IM_F2')
   structure.push('IM_Q2')
 }
 if(kind==='im3')structure.push('LAYERS','COILS','PITCH','NT','KW')
 if(kind==='bldc'||kind==='axial')run.push('TEM','KT','IKT')
 if(kind==='bldc')run.push(...noLoad)
 if(ac)run.push('AC_U0','I0','AC_S0')
 if(kind==='dc')run.push('DC_U0','I0','DC_P0')
 if(kind==='dc')run.push('TEM','N0','DC_PA')
 if(kind==='step')run.push('ST_NCMD')
 return {rated,run,structure,winding,emf}
}
const running=words('T N POUT PIN ETA F UL IL PF IM_S UDC IDC ETASYS ETADRV DC_UA DC_IA DC_KN DC_KT PDC PLOSS KV KT IKT TEM ST_ANGLE ST_FREQ ST_MICRO')
const rated=words('TN PN NN UN FN INOM ETAN PFN PIN_N IM_SN_RATED POLES')
const discrete=new Set(words('POLES PP M Q IM_Q2 LAYERS COILS PITCH NT BRANCH ST_MICRO'))
const levels=['','铭牌或资料','外部观察','常规检测','专项测试','内部测绘','无法取得']
const modes={balance:'综合优先',easy:'易获取优先',precision:'精度优先'}
const goals={
 auto:'综合推断',rated:'额定性能',run:'运行性能',structure:'结构与绕组',winding:'相参数与时间常数',emf:'开路反电势试验',
 INOM:'额定电流',BV_RATED:'额定母线电压',SY_KELL:'反电势常数 Ke',EMF_LL:'开路线间反电势',EMF_N:'反电势测试转速',
 TN:'额定转矩',PN:'额定轴功率',NN:'额定转速',ETAN:'额定效率',PIN_N:'额定输入功率',PFN:'额定功率因数',IM_SN_RATED:'额定转差率',POLES:'总极数',
 T:'运行轴转矩',POUT:'运行轴功率',ETA:'电机效率',ETASYS:'系统效率',PDC:'母线输入功率',
 GAP:'单边机械气隙',DAVG:'气隙中径',DI:'定子内径',DR:'转子外径',DS:'定子铁心外径',DRI:'转子气隙侧内径',
 SLOTPITCH:'定子槽距',POLEPITCH:'极距',Q:'定子槽数',LAYERS:'绕组层数',
 N0:'空载转速',U0:'空载母线电压',I0:'空载电流',P0DC:'空载直流输入功率',KV0:'表观空载转速常数',
 AC_U0:'交流空载电压',AC_S0:'空载视在功率',DC_U0:'空载电枢电压',DC_P0:'空载电枢输入功率',
 RPH:'相电阻',LPH:'相电感',TAUE:'电气时间常数',
 B_TMAX:'最大转矩',TEM:'电磁转矩',KT:'转矩常数 Kt',IKT:'电机电流',ST_NCMD:'步进指令转速',
 AX_AREA:'单面环带面积',AX_RM:'等效作用半径',AX_SIG:'盘面平均切向应力',
 LN_FORCE:'切向推力',LN_POWER:'直线机械功率',LN_V:'动子速度',LN_FA:'惯性推力',LN_KF:'推力常数 Kf'
}
function goalsFor(kind,rotor){
 const ids=new Set(['auto'])
 if(kind==='bldc')ids.add('B_TMAX')
 for(const [name,group] of Object.entries(groupsFor(kind,rotor)))if(group.length){
   ids.add(name)
   for(const id of group)ids.add(id)
 }
 const list=Object.fromEntries(Object.entries(goals).filter(([id])=>ids.has(id)))
 if(ids.has('SLOTPITCH')){
   const side=rotor==='outer'?'（定子外圆）':'（定子内圆）'
   list.SLOTPITCH+=side
   list.POLEPITCH+=side
 }
 if(ids.has('I0'))list.I0=currentPort(kind)[0]
 if(kind==='bldc'){
   list.PIN_N='额定直流输入功率'
   list.ETAN='额定系统效率'
 }
 return list
}
const defaults={goal:'auto',mode:'balance',maxLevel:5,remain:20}
const cost={balance:[0,1,1.28,1.72,2.3,3.1],easy:[0,1,1.85,3,4.5,6.5],precision:[0,1,1.04,1.08,1.12,1.16]}
function clean(p={}){
 const o={...defaults,overrides:{}}
 if(!p||typeof p!=='object')return o
 if(own(goals,p.goal))o.goal=p.goal
 if(own(modes,p.mode))o.mode=p.mode
 if([1,2,3,4,5].includes(p.maxLevel))o.maxLevel=p.maxLevel
 if([0,10,20,50].includes(p.remain))o.remain=p.remain
 for(const [id,n] of Object.entries(p.overrides||{}))if(own(MapData.items,id)&&[1,2,3,4,5,6].includes(n))o.overrides[id]=n
 return o
}
const bounded=x=>x&&Number.isFinite(x.lo)&&Number.isFinite(x.hi)&&x.hi>=x.lo
const width=x=>x.hi-x.lo
const wide=x=>bounded(x)&&width(x)>Math.max(1,Math.abs(x.hi),Math.abs(x.lo))*1e-10
function hard(o,j,id){
 const a=o.known[id],r=o.byId[id],u=j?.ranges?.[id]
 if(r?.conflict)return null
 let b=Number.isFinite(a)?{lo:a,hi:a}:bounded(a)?a:null
 if(r&&['公式','校核'].includes(r.kind)&&bounded(r))b={lo:r.lo,hi:r.hi}
 if(bounded(u)&&j.status!=='infeasible'){
   if(!b)return {lo:u.lo,hi:u.hi}
   const narrowed={lo:Math.max(b.lo,u.lo),hi:Math.min(b.hi,u.hi)}
   if(bounded(narrowed))return narrowed
 }
 return b
}
function testsFor(id,band,remain){
 const {lo,hi}=band,d=width(band)
 if(discrete.has(id)){
   const jump=id==='POLES'?2:1,start=Math.ceil(lo/jump),end=Math.floor(hi/jump)
   return [...new Set([start,Math.floor((start+end)/2),end])].map(v=>v*jump).filter(v=>v>=lo&&v<=hi)
 }
 const w=d*remain/100
 return [0,.5,1].map(f=>{
   const l=lo+(d-w)*f
   return w?{lo:Math.max(lo,l),hi:Math.min(hi,l+w)}:l
 })
}
function probe(v,kind,branch,rotor){
 const g=Formulas.solve(v,kind,{rotor})
 const base={...Engine.summary(g.paths,g.issues,g.tips),known:v}
 if(base.conflicts.length)return null
 const joint=Joint.solve(v,kind,base,{fast:!branch,rotor})
 if(joint.status==='infeasible')return null
 return id=>hard(base,joint,id)
}
// The two limits describe different quantities. Use explicit spec and operating
// fields only, without adding a torque or a speed to the measurement graph.
function maxTorqueAdvice(v,push,tips){
 const positive=id=>(v[id]?.lo??v[id])>0
 const ask=(id,benefit,reason)=>push(id,{type:benefit>24?'measure':'seed',benefit,reason})
 const i=positive('BIMAX'),p=positive('BPMAX'),n=positive('N')
 const motor=i&&v.BI_KIND==='motor',bus=i&&v.BI_KIND==='bus'
 const volts=positive('UDC')||positive('BV_MAX')
 const supply=bus&&volts||p&&v.BP_KIND==='bus'
 const shaft=p&&v.BP_KIND==='shaft'
 const kt=positive('KT'),kv=positive('KV')
 const metrics=Limits.evaluate(v).torque?.metrics||[],ready=[]
 if(metrics.some(m=>m.key==='em'))ready.push(kt?'最大电磁转矩':'最大电磁转矩的理想参考值')
 if(metrics.some(m=>m.key==='power'))ready.push('该带载转速下的轴转矩上界')
 if(ready.length)tips.push('请在「最大转矩」卡片查看'+ready.join('和')+'。')
 if(!i&&(!p||v.BI_KIND))ask('BIMAX',24,'有最大电流时，先核对厂家标注的电流类型及适用时间。')
 if(!p&&(!i||v.BP_KIND))ask('BPMAX',24,'有最大功率时，可结合功率类型和带载转速估算轴转矩上界。')
 if(i){
   if(!v.BI_KIND)ask('BI_KIND',44,'先核对最大电流的端口。母线电流不能直接乘以 Kt。')
   if(v.BI_KIND==='phase')ask('BI_KIND',44,'仅标注相电流还不够。核对导通方式、峰值和有效值，确认与 Kt 一致后再选配套电流。')
   if(motor&&!kt){
     if(kv)tips.push('由 Kv 按理想互易关系换算，仅在电压、电流和换相定义匹配时供参考。')
     ask('KT',kv?16:44,'查与最大电流定义一致的 Kt，在线性区估算最大电磁转矩。')
     if(!kv)ask('KV',24,'若没有 Kt，可用 Kv 作理想互易估算，须核对电压、电流和换相定义。')
   }
   if(bus&&!volts){
     ask('UDC',44,'可用带载时的正母线电压和最大母线电流约束输入功率。')
     ask('BV_MAX',24,'缺少带载电压时，可用厂家最高电压作上界。电压和电流上限未必同时达到。')
   }
   if(!positive('BI_SEC'))ask('BI_SEC',14,'厂家若注明最大电流的持续时间，可单独记录。未注明时留空。')
 }
 if(p){
   if(!v.BP_KIND)ask('BP_KIND',44,'请核对最大功率指轴端输出还是直流输入。两者对应的转矩上界不同。')
   if(!positive('BP_SEC'))ask('BP_SEC',13,'可记录最大功率对应的持续时间，电流时限另计。')
 }
 if((shaft||supply||bus)&&!n){
   ask('N',44,'按功率推算轴转矩需正的带载转速。不能代入额定转速、空载转速或 Kv × 电压。')
   if(own(v,'N'))tips.push('带载转速为零或范围含零时，无法由功率推算堵转转矩。')
 }
 if(supply&&!own(v,'ETASYS')){
   ask('ETASYS',16,'可补充该点的直流至机械总效率，未填时只给理想上界。')
   if(n)tips.push('母线输入路径暂按理想无损上界估算。')
 }
 if(i||p)tips.push('按各自的持续时间和测试条件核对上限，不能据此认定连续出力。')
}
function rank(core,kind,joint,plans,p={},options={}){
 const rotor=Profiles.rotorOf(kind,options.rotor??core.rotor),outer=rotor==='outer'
 const groups=groupsFor(kind,rotor),prefs=clean(p)
 if(!own(goalsFor(kind,rotor),prefs.goal))prefs.goal='auto'
 const {goal,mode,remain,maxLevel,overrides}=prefs
 // Intersect caller constraints with actual form fields. AX_N is fixed by topology.
 const profile=new Set(Profiles.allowed(own(Profiles.names,kind)?kind:'unknown',physical.fields,rotor))
 const allowed=Array.isArray(options.allowed)?new Set(options.allowed):profile
 const available=id=>profile.has(id)&&allowed.has(id)
 const v=core.known,ids=Object.keys(v),items=[],blocked=[],tips=[]
 const result={items,blocked,tips,prefs,targets:[]}
 const single=goal!=='auto'&&!own(groups,goal)
 const isIM=['im1','im3'].includes(kind)
 const ac=isIM||['syn','pmsm','axial'].includes(kind)
 const linear=kind==='linear',axial=kind==='axial',bldc=kind==='bldc',dc=kind==='dc',step=kind==='step'
 const observed=id=>own(v,id)
 const runningData=linear||running.some(observed)||(bldc||dc||step)&&!ids.length||
   bldc&&(bldcVoltage.some(observed)||noLoad.some(observed))||
   ac&&['AC_U0','I0','AC_S0'].some(observed)||dc&&['DC_U0','I0','DC_P0'].some(observed)
 const ratedData=rated.some(observed)||bldc&&['BV_RATED','BIR_KIND'].some(observed)
 const windingData=groups.winding.some(observed),emfData=groups.emf.some(observed)
 const shapeData=groups.structure.some(id=>own(v,id)&&id!=='POLES')||v.FRAME||axial
 const auto=goal==='auto',shape=goal==='structure'||(auto&&!!shapeData)
 const active=auto?[...((!runningData&&!windingData&&!emfData)||ratedData?groups.rated:[]),...(runningData?groups.run:[]),
   ...(shape?groups.structure:[]),...(windingData?groups.winding:[]),...(emfData?groups.emf:[])]:
   goal==='structure'?[...groups.structure,...groups.winding]:groups[goal]||[goal]
 const targets=result.targets=Array.from(new Set(active))
 const push=(id,t)=>{
   if(!available(id))return
   const meta=MapData.items[id]||{level:3,how:'复核原始数据',note:'确认口径、单位与工况。'}
   const level=overrides[id]||meta.level
   const factor=cost[mode][level]||1
   const r={...meta,id,level,defaultLevel:meta.level,unlock:[],effects:[],partners:[],reason:'',...t,
     factor,score:Math.round(t.benefit/factor*10)/10}
   if(id==='I0'&&(ac||bldc||dc)){
     const [port,note]=currentPort(kind)
     r.how='查'+port+'试验记录'
     r.note=note
   }
   if(bldc){
     if(id==='INOM')r.note='取额定工作点的电流，核对端口。最大电流和实测工作电流不能代替额定电流。'
     if(id==='ETAN')r.note='取同一额定点的轴功率与直流母线输入功率之比，包含驱动器损耗。'
     if(id==='PIN_N')r.note='取同一额定点的直流母线输入功率，区分轴功率和最大输入功率。'
   }
   if(outer){
     if(id==='DS')r.note='取气隙侧定子齿顶外圆直径，核对与外转子内径相同的轴向截面。'
     if(id==='SLOTPITCH')r.note='取定子外圆上相邻槽中心之间的弧长，区分弦长。'
     if(id==='POLEPITCH')r.note='取定子外圆上一个磁极的弧长，区分磁钢宽度。'
   }
   if(level>maxLevel&&r.type!=='repair')blocked.push(r)
   else items.push(r)
 }
 const sort=()=>{
   for(const a of [items,blocked])a.sort((x,y)=>y.score-x.score||x.level-y.level||y.benefit-x.benefit||x.id.localeCompare(y.id,'en'))
   if(blocked.length)tips.push('按可用条件或单项设置，已隐藏 '+blocked.length+' 项。可以更改获取难度。')
   return result
 }
 if(Object.keys(core.invalid).length){
   for(const [id,msg] of Object.entries(core.invalid))push(id,{type:'repair',benefit:100,reason:msg+'。修正后再比较补测收益。'})
   return sort()
 }
 if(core.conflicts.length||joint.status==='infeasible'){
   const counts={}
   for(const r of core.conflicts){
     const sources=new Set(r.nodes.flatMap(n=>Engine.explain(n).filter(s=>s.source==='输入').map(s=>s.id)))
     for(const k of sources)if(own(v,k))counts[k]=(counts[k]||0)+1
   }
   for(const c of joint.conflicts||[])for(const id of new Set([c.id,...(c.inputs||[])]))if(own(v,id))counts[id]=(counts[id]||0)+1
   if(!Object.keys(counts).length)for(const k of ids)if(MapData.items[k])counts[k]=1
   tips.push('约束不相容。先复核读数、端口与工况，暂停精度试算。仅凭冲突不能判定哪一项有误。')
   if(bldc&&counts.INOM&&v.BIR_KIND==='bus')tips.push('核对额定电流类型。若原表列的是电机侧电流，不能与额定母线电压相乘。')
   if(groups.emf.some(k=>counts[k]))tips.push('核对 Ke 单位、线间基波有效值及同一开路试验的机械转速，留意 V/(kr/min) 与 V/(rad/s) 的区别。')
   for(const [id,n] of Object.entries(counts))push(id,{type:'review',benefit:60+Math.min(35,7*n),reason:'涉及 '+n+' 项冲突检查，先核对原记录与单位。'})
   return sort()
 }
 if(goal==='B_TMAX'){
   maxTorqueAdvice(v,push,tips)
   return sort()
 }
 // Catalog ceilings do not identify an operating point. With only a spec
 // sheet, prioritize the limits' meaning before asking for test data.
 if(auto&&bldc&&(observed('KV')||specLimits.some(observed))&&ids.every(id=>specFields.has(id))){
   result.targets=['N0']
   const suggest=(id,benefit,reason)=>push(id,{type:'seed',benefit,reason})
   const kv=observed('KV'),voltage=observed('BV_MAX')
   if(kv&&voltage)tips.push('已按 Kv 与最高电压估算理想空载转速。')
   else if(kv||voltage){
     push(kv?'BV_MAX':'KV',{type:'measure',benefit:44,unlock:['N0'],
       reason:'按厂家 Kv 和最高电压估算理想空载转速，实际空载值受驱动条件和损耗影响。'})
   }else{
     suggest('BV_MAX',24,'如有最高电压，可配合 Kv 估算理想空载转速。')
     suggest('KV',24,'如有厂家 Kv，可配合最高电压估算理想空载转速。')
   }
   if(observed('BIMAX')){
     if(!v.BI_KIND)suggest('BI_KIND',16,'核对最大电流位于母线侧还是电机侧，资料未注明时可保留未确认。')
     else if(v.BI_KIND==='phase')tips.push('相电流与 Kt 的定义尚未核对，暂不据此估算转矩。')
     else if(v.BI_KIND==='motor'&&!observed('KT'))suggest('KT',16,'可查同一电流定义下的 Kt，估算线性区内的电磁转矩上界。')
     if(!observed('BI_SEC'))suggest('BI_SEC',14,'可记录最大电流对应的持续秒数，未注明时留空。')
   }else if(v.BI_KIND||observed('BI_SEC'))suggest('BIMAX',16,'可补录与这项说明相对应的最大电流。')
   if(observed('BPMAX')){
     if(!v.BP_KIND)suggest('BP_KIND',15,'核对最大功率指母线输入还是轴端输出，资料未注明时可保留未确认。')
     if(!observed('BP_SEC'))suggest('BP_SEC',13,'可记录最大功率对应的持续秒数，电流时限另计。')
   }else if(v.BP_KIND||observed('BP_SEC'))suggest('BPMAX',15,'可补录与这项说明相对应的最大功率。')
   if(v.BI_KIND==='motor'&&observed('BIMAX')&&(v.KT||kv))
     tips.push(v.KT?'可在「最大转矩」卡片查看最大电磁转矩。':'「最大转矩」卡片按 Kv 给出理想参考值，需核对电压和电流定义。')
   if(v.BP_KIND&&observed('BPMAX')||v.BI_KIND==='bus'&&observed('BIMAX')&&voltage)
     tips.push('如需轴转矩上界，可选择「最大转矩」目标，并填写对应的带载转速。')
   if(observed('BIMAX')||observed('BPMAX'))tips.push('各项上限不一定同时达到，短时能力也不能直接当作连续能力。')
   return sort()
 }
 const baseline=id=>hard(core,joint,id)
 if(single&&baseline(goal)&&!wide(baseline(goal))){
   tips.push('所选目标已得到单值。可切换其他目标，或检查输入校核。')
   return sort()
 }
 const ratedGoal=auto||goal==='rated'||groups.rated.includes(goal)
 const checkPort=goal==='INOM'||observed('INOM')||observed('BV_RATED')&&(goal==='PIN_N'||baseline('PIN_N'))
 if(bldc&&ratedGoal&&checkPort){
   if(!v.BIR_KIND){
     push('BIR_KIND',{type:'measure',benefit:58,reason:'先确认额定电流的测量端口。仅确认是直流母线电流后，才能用额定母线电压与电流换算输入功率。'})
   }else if(v.BIR_KIND!=='bus'){
     tips.push('额定电流位于电机侧，不能用额定母线电压换算。可查同一额定点的直流输入功率。')
   }
 }
 const phaseNeeded=['syn','pmsm','axial'].includes(kind)&&!own(v,'M')
 const speedNote=bldc?'按 Kv 和所选电压估算理想空载转速，额定或最高电压可分别试算。':'按转速常数与电枢电压估算理想空载转速。'
 const can=vs=>new Set(MapData.reach(vs,kind,phaseNeeded&&vs.includes('M')?{...v,M:3}:v,{rotor}))
 // A terminal speed estimate satisfies the speed goal only. Calculating KV0
 // still needs an actual observation, even when a candidate N0 is available.
 const idealSpeed=set=>bldc&&set.has('KV')&&bldcVoltage.some(id=>set.has(id))||
   dc&&set.has('DC_KN')&&set.has('DC_UA')
 const reached=(set,id)=>set.has(id)||id==='N0'&&idealSpeed(set)
 const reach=can(ids),possible=id=>!own(v,id)&&!baseline(id)
 const ideal=idealSpeed(reach)
 if(goal==='N0'&&ideal&&!reach.has('N0')){
   tips.push(speedNote+'实际空载值需核对驱动条件和试验记录。')
   return sort()
 }
 const vars=targets.filter(t=>wide(baseline(t))&&(!own(v,t)||joint.ranges[t]?.changed))
 if(single&&wide(baseline(goal))&&!vars.includes(goal))vars.push(goal)
 const missing=targets.filter(t=>!reached(reach,t)&&(possible(t)||!own(v,t)&&wide(baseline(t))))
 const distinguish=new Map((plans.distinguish||[]).map(t=>[t.id,t]))
 const allowShape=shape||single&&groups.structure.includes(goal)
 function separates(id){
   if(!single)return true
   if(!groups.structure.includes(goal)||baseline(goal))return false
   const fields=plans.candidates.map(c=>[c.fields.find(x=>x.id===goal),c.fields.find(x=>x.id===id)])
   const disjoint=(a,b)=>a&&b&&(a.hi<b.lo||b.hi<a.lo)
   return fields.some(([a,b],i)=>fields.slice(i+1).some(([c,d])=>disjoint(a,c)&&disjoint(b,d)))
 }
 const canCheck=id=>!own(v,id)||wide(v[id])
 const useRun=goal==='run'||auto&&runningData&&!ratedData
 const seed=goal==='emf'||auto&&emfData&&!runningData&&!ratedData&&!windingData?groups.emf:
   goal==='winding'||auto&&windingData&&!runningData&&!ratedData?groups.winding:
   bldc&&(goal==='rated'||auto&&ratedData&&!runningData)?words('BV_RATED INOM PN NN TN ETAN PIN_N'):
   linear?words('LN_FORCE LN_V LN_KF IKT LN_MASS LN_ACC LN_LOAD UDC IDC'):
   axial&&(auto||shape)?words('AX_RO AX_RI AX_SIG KT IKT PN NN'):
   bldc&&(auto||goal==='run')?['KV',...bldcVoltage,'KT','IKT','IDC','I0','N','T']:
   dc&&useRun?words('DC_KN DC_UA DC_KT DC_IA N T'):
   step&&useRun?words('ST_ANGLE ST_MICRO ST_FREQ'):
   goal==='structure'?words('MODEL FRAME PN POLES FN'):useRun?words('N T PIN POUT'):words('PN NN UN INOM FN POLES')
 const anchors=Object.keys(MapData.items).filter(id=>{
   if(!available(id)||!canCheck(id)||id==='BIR_KIND')return false
   // A mean air-gap diameter is usually derived from the two measured
   // surfaces. Prefer those readings unless a separate source was specified.
   if(id==='DAVG'&&!observed(id)&&!own(overrides,id))return false
   if(bldc&&ideal&&(auto||goal==='run')&&!observed(id)&&['N','NN','N0'].includes(id))return false
   if(!own(Profiles.fields,id)&&!own(physical.fields,id)&&!distinguish.has(id)&&!['MODEL','FRAME'].includes(id))return false
   if(id==='M'&&isIM||id==='PP'&&goal!=='POLES')return false
   if(!ac&&!bldc&&['IM_Q2','QSLOT','SLOTPITCH','POLEPITCH'].includes(id))return false
   if(!isIM&&['IM_S','IM_SN_RATED','IM_Q2'].includes(id))return false
   if(!ac&&kind!=='unknown'&&['FN','F','PF','PFN'].includes(id))return false
   if(!ac&&!bldc&&kind!=='unknown'&&['POLES','PP','M'].includes(id))return false
   return true
 })
 const first=new Map()
 if(missing.length)for(const id of anchors){
    if(own(v,id)||reach.has(id))continue
    const newset=can([...ids,id])
    const add=missing.filter(t=>t!==id&&reached(newset,t)&&!(t==='POLES'&&id==='PP'&&auto))
    if(add.length)first.set(id,add)
 }
 // Show two complementary readings when neither alone determines the intended target.
 const partners=new Map()
 if(![...first.keys()].some(k=>(overrides[k]||MapData.items[k].level)<=maxLevel)&&(single||!ids.length||!reach.size||!vars.length)){
   const short=anchors.filter(k=>!reach.has(k)&&!own(v,k)&&(!single||k!==goal)&&!['MODEL','FRAME','MAKER'].includes(k))
     .filter(k=>single||seed.includes(k)||['DI','DR','DS','DRI','GAP','Q','LAYERS','POLES'].includes(k)&&goal==='structure')
   const buckets=short.filter(k=>overrides[k]!==6&&(overrides[k]||MapData.items[k].level)<=maxLevel)
   for(let n=0;n<buckets.length;n++)for(let m=n+1;m<buckets.length;m++){
     const a=buckets[n],b=buckets[m]
     const row=missing.filter(t=>t!==a&&t!==b&&(!auto||['TN','T','POUT','PIN_N','SAPP_N','TEM','N0','P0DC','TAUE','SY_KELL','ST_NCMD','LN_FORCE','LN_POWER','LN_FA','AX_AREA','AX_RM'].includes(t)))
     if(!row.length)continue
     const s=can([...ids,a,b])
     const pair=row.filter(t=>reached(s,t))
     if(!pair.length)continue
     for(const [k,l] of [[a,b],[b,a]]){
       const before=partners.get(k)
       if(!before||(overrides[l]||MapData.items[l].level)<(overrides[before.id]||MapData.items[before.id].level))partners.set(k,{id:l,targets:pair})
     }
   }
   // A few models need three independent readings even when the topology is known.
   // Only offer the complete group if no simpler combination is available.
   if(!partners.size){
     const triple=step?['ST_NCMD','ST_ANGLE','ST_FREQ','ST_MICRO']:
       linear?['LN_FORCE','LN_MASS','LN_ACC','LN_LOAD']:
       axial?['TEM','AX_RO','AX_RI','AX_SIG']:null
     if(triple){
       const [target,...inputs]=triple
       if(missing.includes(target)&&inputs.every(id=>buckets.includes(id))&&can([...ids,...inputs]).has(target)){
         for(const id of inputs)partners.set(id,{others:inputs.filter(k=>k!==id),targets:[target]})
       }
     }
   }
 }
 let skipped=0
 for(const id of anchors){
   const band=baseline(id),unlock=first.get(id)||[],effects=[]
   const hint=allowShape&&distinguish.has(id)&&separates(id)?distinguish.get(id):null
   const pair=partners.get(id)
   const ownGoal=single&&id===goal
   const useful=vars.filter(t=>t!==id||own(v,id)&&single)
   // Only perturb physical intervals, never a model band or probability estimate.
   if(wide(band)&&useful.length&&(own(v,id)||reach.has(id)||single)&&(!ownGoal||own(v,id))){
     const domain=joint.ranges[id]
     const choices=domain?.discrete?.length?domain.discrete:domain?.segments?.flatMap(s=>[s.lo,s.hi])
     const attempts=choices?.length?[...new Set([choices[0],choices[Math.floor(choices.length/2)],choices.at(-1)])]:testsFor(id,band,remain)
     const scenarios=attempts.map(x=>{
       const test={...v,[id]:x}
       if(Object.keys(Engine.check(test).invalid).length)return null
       const project=probe(test,kind,joint.boxes>1,rotor)
       return project?{x,project}:null
     }).filter(Boolean)
     if(scenarios.length!==attempts.length)skipped++
     for(const t of useful){
       const before=baseline(t)
       const tests=scenarios.map(({x,project})=>{
         const y=project(t)
         if(!bounded(y))return null
         const w=Math.max(0,width(y))
         return {x,y,gain:Math.min(100,Math.max(0,100*(1-w/width(before))))}
       }).filter(Boolean)
       if(!tests.length)continue
       const gains=tests.map(u=>u.gain).sort((a,b)=>a-b)
       const gain=gains[Math.floor((gains.length-1)/2)]
       if(gain>=.05)effects.push({id:t,before,tests,gain,min:gains[0],max:gains.at(-1),total:attempts.length})
     }
     effects.sort((x,y)=>y.gain-x.gain)
   }
   let reason='',base=0,type='measure'
   if(unlock.length)base=44+Math.min(24,8*(unlock.length-1))+(auto&&unlock.some(k=>['TN','T','POUT','ETA','GAP','TEM','LN_FORCE','LN_POWER'].includes(k))?10:0)
   const gain=effects[0]?.gain||0
   if(effects.length)base=Math.max(base,Math.min(92,12+.77*gain+Math.min(12,(effects.length-1)*3)))
   if(hint&&hint.eliminate>0){
     base=Math.max(base,30+60*hint.eliminate/Math.max(1,plans.candidates.length))
     reason=hint.reason||('有望排除至少 '+hint.eliminate+' 个结构候选。')
   }
   if(!base&&pair){
     type='pair';base=24;reason='这些读数需要配套取得，单独一项还不足以求解。'
   }
   if(!base&&!axial&&!linear&&!outer&&allowShape&&(!single||!baseline(goal))&&options.samples!==false&&['MODEL','FRAME','POLES','PN'].includes(id)&&possible(id)&&(!single||['DI','DR','Q','GAP','LAYERS'].includes(goal))){
     type='reference';base=id==='MODEL'?18:14
     reason=id==='MODEL'?'核对完整型号，缩小可比样本的检索范围。':'补充样本筛选条件，有助于核对整机结构。'
   }
   if(!base&&!single&&(auto||goal==='rated'||goal==='run')&&seed.includes(id)&&possible(id)&&!first.size&&!vars.length&&!partners.size){
     type='seed';base=16-seed.indexOf(id)
     reason='当前已知量较少，先确定同一工况的基础数据。'
   }
   if(!base)continue
   if(unlock.includes('N0')||type==='pair'&&pair.targets.includes('N0')){
     const readings=type==='pair'?[id,pair.id]:[id]
     reason+=bldc&&can([...ids,...readings]).has('N0')?'按同一空载试验点的表观常数与母线电压计算。':speedNote+'实际值另核。'
   }
   if(bldc&&(id==='N0'||pair?.id==='N0'))reason+='表观常数需用同一空载试验点的实际读数，不能代入理想空载转速。'
   if(groups.emf.includes(id))reason+='按同一开路试验的线间基波有效值与机械转速换算 Ke，不能直接代入空载母线读数。'
   if(bldc&&v.BIR_KIND==='bus'&&['INOM','BV_RATED','PIN_N'].includes(id))reason+='电压、电流和输入功率须对应同一额定母线工况。'
   if(phaseNeeded&&(id==='M'||type==='pair'&&pair?.id==='M'))reason+='须确认电机端为平衡三相。'
   if(effects.length&&own(v,id))type='refine'
   push(id,{reason,type,benefit:Math.round(base*10)/10,unlock,effects,band,partners:type==='pair'?pair.others||[pair.id]:[],paired:type==='pair'?pair.targets:[],eliminate:hint?.eliminate||0})
 }
 if(!items.length&&!blocked.length){
   if(single&&possible(goal)&&MapData.items[goal]&&available(goal))push(goal,{type:'direct',reason:'目前缺少可用的间接推算条件，可先查取目标本身的记录。',benefit:12})
   else if(emfData&&groups.emf.every(k=>baseline(k)&&!wide(baseline(k)))&&(goal==='emf'||auto))
     tips.push('开路反电势、测试转速和 Ke 已得到单值，可在公式结果或输入校核中查看。')
   else tips.push('没有找到可继续收窄的公式结果。可切换目标或补充同一工况的其他记录。')
 }
 if(skipped)tips.push('部分假设读数未通过公式校核，已从试算中排除。')
 return sort()
}
const api={rank,clean,goals,goalsFor,modes,levels,hard}
root.MMAdvisor=api
if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
