// SPDX-License-Identifier: GPL-3.0-only
// Deterministic, bounded design-space screening. All lengths in mm.
// A coil set and its operating point stay together through every filter.
(function(root){
 'use strict'
 const winding=root.MMWindingLayout||require('./winding-layout.js')
 const slots=root.MMSlotGeometry||require('./slot-geometry.js')
 const db=root.MMWireSizes||require('./wire-sizes.js')
 const section=root.MMSection||require('./pm-section.js')
 const materials=root.MMPMMaterials||require('./pm-materials.js')
 const platform=root.MMPMTopologies||require('./pm-topologies.js')
 const path=root.MMPMLossPath||require('./pm-loss-path.js')
 const lossModel=root.MMPMLosses||require('./pm-losses.js')
 const pi=Math.PI, sq=x=>x*x, round=(x,n=2)=>Number(x.toFixed(n)),blank=x=>x==null||x===''
 const wireList=[...new Set(db.rows.filter(r=>r.series.startsWith('gb')&&r.d>=.18&&r.d<=2).map(r=>r.d))].sort((a,b)=>b-a)
 const general={ipmSearch:'fixed',control:'foc',rotor:'inner',structure:'spm',mount:'frame',goal:'balanced',bus:48,watts:1000,rpm:3000,dia:100,fieldModel:'loaded',inductanceModel:'spectral',magnetization:'radial',magneticModel:'linear',magnetTemp:20,
   util:90,driveEff:96,otherLoss:0,temp:90,br:1.15,arc:78,fill:75,jMax:9,coat:.035,liner:.2,sep:.15,hollow:0,bridge:1.2,web:1.2,vAngle:120,slotShape:'rect',wedge:0}
 const presets={
   servo:{...general,emfModel:'slot',saturationModel:'spatial'},
   air:{...general,emfModel:'slot',saturationModel:'spatial',control:'six',rotor:'outer',mount:'bare',bus:22.2,watts:350,rpm:6000,dia:60,jMax:12,liner:.12,sep:.1,coat:.025,shaft:8},
   torque:{...general,emfModel:'slot',saturationModel:'spatial',mount:'bare',bus:48,watts:200,rpm:650,dia:130,hollow:36,shaft:44,goal:'short',Q:24,poles:22},
   flat:{...general,emfModel:'slot',saturationModel:'spatial',structure:'flat',bore:56,shaft:16,Q:36,poles:8,magnet:3,arc:80,bridge:.85,web:1,vAngle:140,stack:52},
   vee:{...general,emfModel:'slot',saturationModel:'spatial',structure:'vee',bore:56,shaft:16,Q:36,poles:8,magnet:3,arc:80,bridge:.85,web:1,vAngle:140,stack:52}
 }
 // One field definition is used by the importer, editor and solver.
 const choices={
   ipmSearch:[['fixed','固定转子参数'],['explore','比较邻近转子尺寸']],
   saturationModel:[['shared','主磁路饱和 · 0.9'],['local','局部饱和与交叉耦合'],['network','分区非线性磁路网络'],['spatial','逐槽空间磁路网络'],['adaptive','二维自适应磁阻网络'],['coupled','二维网络与交叉饱和']],
   emfModel:[['smooth','物理槽口 · 0.8'],['slot','齿肩磁密修正']],
   lossModel:[['peak','齿部峰值'],['distributed','沿齿高积分']],
   inductanceModel:[['spectral','分层谐波电感'],['uniform','均匀磁隙电感 · 0.7']],
   magnetization:[['radial','径向充磁'],['parallel','平行充磁']],
   fieldModel:[['loaded','带载磁路与分项电感'],['polar','极坐标磁场与分项电感'],['classic','旧版磁路与电感']],
   magneticModel:[['linear','快速初算'],['bh','铁心 B-H 曲线']],
   slotShape:[['rect','矩形槽'],['trap','梯形槽'],['u','圆底槽'],['auto','比较三种槽型']],
   demand:[['watts','轴端功率'],['torque','轴端转矩']],
   control:[['foc','PMSM · 正弦 FOC'],['six','BLDC · 120° 六步'],['auto','比较两种驱动']],
   rotor:[['inner','内转子'],['outer','外转子'],['auto','比较内外转子']],
   structure:[['spm','表贴式'],['flat','内埋 · 一字形'],['vee','内埋 · V 形']],
   mount:[['frame','含壳体余量'],['bare','无框 / 裸机']],
   goal:[['balanced','综合取舍'],['efficiency','高效率'],['copper','低铜耗'],['short','短叠长'],['margin','电压余量']]
 }
 const schema={
   turnExtra:['每匝两端总长修正','mm',-10000,10000],
   magnetTemp:['假设磁钢温度','°C',-40,250],rotorBack:['转子背铁厚度','mm',.1,600],statorYoke:['定子轭厚度','mm',.1,600],
   slotBottom:['槽身底宽','mm',.2,250],wedge:['槽楔占高','mm',0,349],
   torque:['轴端转矩','N·m',1e-6,1e7],busMin:['带载最低母线','V',.1,3000],
   speedLimit:['电机轴限速','r/min',1,1e7],rotorLimit:['转子工作直径上限','mm',1,1200],
   bus:['带载母线','V',.1,3000],watts:['轴端功率','W',.01,1e7],rpm:['带载转速','r/min',1,300000],dia:['最大外径','mm',12,1200],
   phaseLimit:['相电流有效值上限','A',0,1e5],busLimit:['母线平均限流','A',0,1e5],hzLimit:['基波上限','Hz',0,5e5],stackMax:['叠长上限','mm',1,2000],
   Q:['定子槽数','槽',3,180,1],poles:['总极数','极',2,180,1],turns:['每线圈匝数','匝',1,1500,1],branch:['每相并联支路','路',1,60,1],
   strands:['每匝并绕股数','股',1,60,1],wire:['单股裸径','mm',.018,5],pitch:['线圈跨距','槽',1,90,1],
   od:['铁心最大外径','mm',10,1200],bore:['定子气隙圆直径','mm',5,1199],shaft:['轴 / 支座直径','mm',1,1198],hollow:['中心通孔直径','mm',0,1198],
   gap:['单边气隙','mm',.05,25],magnet:['磁钢厚度','mm',.2,60],arc:['磁极覆盖率','%',20,95],
   stack:['有效叠长','mm',1,2000],slotDepth:['槽深（含槽口）','mm',1,350],slotWidth:['槽身宽度','mm',.2,250],opening:['槽口净宽','mm',.1,100],
   bridge:['外磁桥厚','mm',.1,30],web:['内侧间距','mm',.1,50],vAngle:['V 形夹角','°',60,170],
   barrierInner:['内端磁障长度','mm',0,600],barrierOuter:['外端磁障长度','mm',0,600],barrierShift:['磁钢向外偏移','mm',-600,600],
   barrierAngle:['磁障端壁斜角','°',0,60],barrierRadius:['磁桥圆角半径','mm',0,30],layerGap:['V 形层间距','mm',0,100],
   br:['工作温度下剩磁','T',.1,1.6],temp:['假设绕组温度','°C',-40,250],jMax:['电流密度上限','A/mm²',.1,100],fill:['机械槽满率上限','%',1,100],
   coat:['单边漆厚','mm',0,1],liner:['单边槽绝缘','mm',0,4],sep:['层间绝缘','mm',0,5],
   util:['可用电压比例','%',1,100],driveEff:['逆变器效率','%',1,100],otherLoss:['其余电机损耗','W',0,1e7]
 }
 function clean(input={}){
   const v={}
   for(const [id,opts] of Object.entries(choices))v[id]=opts.some(b=>b[0]===input?.[id])?input[id]:general[id]??opts[0][0]
   for(const id of Object.keys(schema)){
     const t=Object.hasOwn(input||{},id)?input[id]:general[id]
     if(t!=null)v[id]=typeof t==='number'||typeof t==='string'?(String(t).length>40?'无效':String(t).trim()):'无效'
   }
   if(input?.losses!=null)v.losses=lossModel.clean(input.losses)
   if(input?.material!=null){
     if(input.magneticModel!=='linear')v.magneticModel='bh'
     v.material=materials.validate(input.material).material
   }
   return v
 }
 const fieldList=Object.keys(schema)
 // Keep the other template's inputs for a return visit, but exclude them
 // from validation, sizing and reports until that template is active.
 function relevant(k,structure){
   const features=platform.resolve(structure).features
   if(k==='web'||k==='vAngle'||k==='layerGap'||k.startsWith('barrier'))return features.includes('split')
   if(k==='bridge')return features.includes('interior')
   return true
 }
 function read(input){
   const x=clean(input),errors=[]
   for(const [k,opts] of Object.entries(choices))if(input?.[k]!=null&&!opts.some(o=>o[0]===input[k]))errors.push('未知的设计选项 '+k+'。')
   for(const k of fieldList){
     if(!relevant(k,x.structure)||k==='slotBottom'&&x.slotShape!=='trap'){delete x[k];continue}
     if(k==='rotorBack'&&(x.rotor!=='inner'||x.structure!=='spm')||
        k==='statorYoke'&&x.rotor!=='outer'||
        k==='magnetTemp'&&x.magneticModel!=='bh'||
        k==='br'&&x.magneticModel==='bh'){delete x[k];continue}
     if((k==='watts'||k==='torque')&&k!==x.demand){delete x[k];continue}
     const [label,u,lo,hi,int]=schema[k]
     if(blank(x[k])){delete x[k];if(k in general||k===x.demand)errors.push('请填写'+label+'。');continue}
     const v=Number(x[k])
     if(!Number.isFinite(v)||v<lo||v>hi||(int&&!Number.isInteger(v)))errors.push(label+'应在 '+lo+'～'+hi+' '+u+' 范围内'+(int?'，取整数':'')+'。')
     x[k]=v
   }
   if(errors.length)return {x,errors}
   const model=platform.resolve(x.structure)
   const ipm=model.features.includes('interior')
   if(ipm){
     if(x.structure==='vee'&&((x.barrierShift??0)>(x.barrierOuter??0)||(x.barrierShift??0)<-(x.barrierInner??0)))
       errors.push('磁钢偏移超出磁槽。向外偏移不能超过外端磁障，向内不能超过内端磁障。')
     if(x.structure==='vee'&&(x.barrierAngle||x.barrierRadius)&&!x.barrierInner&&!x.barrierOuter)
       errors.push('请先设置内端或外端磁障长度。')
     if(!model.controls.includes(x.control))errors.push('内埋式仅支持三相正弦 FOC。')
     if(!model.rotors.includes(x.rotor))errors.push('内埋截面目前只支持内转子。')
     if(x.lossModel==='distributed')errors.push('内埋式铁损请选择齿部峰值法。')
   }
   if(x.losses){
     const fit=lossModel.validate(x.losses)
     if(!fit.ok){errors.push('请核对分项损耗参数和来源。');return {x,errors}}
     x.losses=fit.settings
   }
   if(x.magneticModel==='bh'){
     const checked=materials.validate(input?.material,x.magnetTemp)
     if(!checked.ok){errors.push(...checked.errors);return {x,errors}}
     x.br=checked.br
   }else delete x.material
   if(!ipm&&x.lossModel==='distributed'&&!(x.fieldModel==='loaded'&&x.material&&x.losses?.lossTable))
     errors.push('沿齿高积分需要带载磁路、铁心 B-H 曲线和多频铁损表。')
   if(x.demand==='torque'){
     x.watts=x.torque*pi*x.rpm/30
     if(x.watts>schema.watts[3]||x.watts<schema.watts[2])errors.push('转矩与转速换算的功率超出本模板的试算范围。')
   }
   if(x.busMin>x.bus)errors.push('最低母线电压不能超过带载母线电压。')
   const lowBus=x.busMin??x.bus
   if(x.Q%3)errors.push('三相对称绕组的槽数须为 3 的整数倍。')
   if(x.poles%2)errors.push('请填偶数个总极数。')
   if(x.hollow>=x.shaft)errors.push('通孔直径必须小于轴或支座直径。')
   if(x.stack>x.stackMax)errors.push('固定叠长超过叠长上限。')
   if(x.rpm>x.speedLimit)errors.push('目标转速超过电机轴限速 '+x.speedLimit+' r/min。')
   if(x.od>x.dia)errors.push('固定铁心外径超过允许外径。')
   if(lowBus*x.busLimit<(x.watts+x.otherLoss)/(x.driveEff/100))errors.push('母线供电不足。按所填损耗和驱动效率，在 '+lowBus+' V 时未计铜耗已需 '+round((x.watts+x.otherLoss)/(x.driveEff/100)/lowBus,3)+' A。')
   const hz=x.poles*x.rpm/120
   if(hz>x.hzLimit)errors.push(x.poles+' 极在目标转速需 '+round(hz,3)+' Hz，超过 '+x.hzLimit+' Hz。若保留极数，转速至多 '+Math.floor(120*x.hzLimit/x.poles)+' r/min。')
   return {x,errors}
 }
 const one=(v,a)=>v!=null?[v]:[...new Set(a)]
 // Explore paired perturbations around a specified rotor. Do not quietly
 // clamp out-of-range parameters or perturb a fixed magnet thickness.
 function rotorsAround(x){
   if(x.structure==='spm'||x.ipmSearch!=='explore')return [x]
   const rows=[x]
   for(const key of x.structure==='vee'?['arc','bridge','vAngle']:['arc','bridge']){
     const [, ,min,max]=schema[key]
     for(const sign of [-1,1]){
       const value=round(x[key]+sign*({arc:6,bridge:.2,vAngle:10})[key],6)
       if(value>=min&&value<=max)rows.push({...x,[key]:value})
     }
   }
   return rows
 }
 function layout(x,outer,od,bore,magnet,Q,poles){
   const gap=x.gap??round(Math.max(.25,od*.005)),R=bore/2,D=bore+(outer?gap:-gap)
   const shaft=x.shaft??round(Math.max(od*.18,x.hollow+od*.055))
   const arc=x.arc/100
   if(bore+(outer?2:-2)*gap>x.rotorLimit+1e-8)return '转子气隙侧工作直径超限'
   if(!(bore<od&&shaft<bore&&D>0&&shaft>x.hollow))return '轴径、气隙圆与外径不相容'
   const ipm=x.structure!=='spm'
   // Size unlocked iron from the zero-iron-MMF upper bound. The BH solve
   // below uses actual tooth and yoke dimensions once the section is known.
   const polar=!ipm&&x.fieldModel!=='classic'
   const muR=x.material?.muR??1.05
   let Bg=ipm?0:polar?x.br*magnet/(magnet+muR*gap):.86*x.br*magnet/(magnet+muR*1.15*gap)
   const reqY=ipm?Math.max(od*.055,.65*arc*pi*D/(2*poles*1.45*.95)):Bg*arc*pi*D/(2*poles*1.45*.95)
   const yMin=Math.max(1.2,reqY)
   const back=ipm?R-gap-shaft/2:outer?(od-bore)/2-gap-magnet:(x.rotorBack??round(yMin+.2))
   if(back<=0||(!outer&&R-gap-(ipm?0:magnet)-back<shaft/2-1e-8))return '转子背铁与轴空间冲突'
   const depth=x.slotDepth??round(outer?Math.min(bore*.132,R-shaft/2-(x.statorYoke??yMin)-1):(od-bore)/2-yMin-.55,2)
   const yoke=outer?(x.statorYoke??round(yMin+.1)):(od-bore)/2-depth
   if(depth<1||yoke<=0||outer&&R-depth-yoke<shaft/2)return '槽深、定子轭与轴空间冲突'
   const nearR=outer?R-depth:R+.8
   const period=2*nearR*Math.tan(pi/Q)
   const autoWidth=Math.min(period*(outer?.33:.51),pi*bore/Q*.56)
   const sw=x.slotWidth??round(x.slotShape==='trap'&&outer?autoWidth*1.18:autoWidth)
   const slotBottom=x.slotShape==='trap'?(x.slotBottom??round(sw*(outer?.82:1.22))):sw
   const opening=x.opening??round(Math.min(sw*.64,Math.max(1.15,sw*.36)))
   if(sw<.2||sw>250||slotBottom<.2||slotBottom>250||depth>350||opening<.1||opening>100)return '槽身尺寸超出模板范围'
   const g={structure:x.structure,rotor:outer?'outer':'inner',od,bore,gap,slotDepth:depth,slotWidth:sw,opening,magnet,arc,back,yoke,shaft,Q,poles,hollow:x.hollow,bridge:x.bridge,web:x.web,vAngle:x.vAngle,mount:x.mount,slotShape:x.slotShape,slotBottom,wedge:x.wedge}
   Object.assign(g,barriers(x))
   const {error,tooth,usefulY}=section.slotLimits(g)
   if(error)return error
   const field=platform.geometry({x,g,D,Bg,tooth,usefulY})
   return field.ok?{g,D,...field}:field.message||field.error
 }
 const keScale=c=>c==='foc'?Math.sqrt(1.5):pi*pi/6
 function compareDrive(x,a){
   const control=a.control==='foc'?'six':'foc'
   const ke=a.ke/keScale(a.control)*keScale(control)
   const point=platform.solve({x,a:{...a,control,ke}})
   if(!point.ok)return {control,ke,issues:[point.message],result:null}
   const r=point.result
   const J=a.J*r.current/a.result.current
   const issues=[...r.errors,...r.violations]
   if(J>x.jMax+1e-9)issues.push('电流密度超限')
   return {control,ke,J,issues,result:r,loaded:point?.loaded,losses:point?.losses??a.losses}
 }
 function candidate(x,shape,w,c,n,b,s,d,stack,geo,losses){
   const {g,Bg,toothB,yokeB}=shape, p=g.poles/2
   const N=n*w.Q/3/b, kw=w.kw
   // Both methods supply fundamental flux in Wb per mm of active length.
   // For six-step drive use the equivalent ideal trapezoid.
   const openFlux=shape.fluxPerMM*stack
   const openKe=N*kw*openFlux*p*pi/30*1000*keScale(c)
   const coilCircle=g.bore+(g.rotor==='outer'?-1:1)*(g.slotDepth+.8)
   const length=path.length({g,stack,pitch:w.PITCH,mlt:2*stack+2.3*coilCircle*Math.sin(pi*w.PITCH/g.Q)+8,extra:x.turnExtra})
   if(!length.ok)return '修正的匝长不足以连接两侧线圈'
   const mlt=length.mm
   const ac=s*pi*sq(d)/4
   const R20=.01724*mlt*.001*N/ac/b
   const resistance=R20*(1+.00393*(x.temp-20))
   const point=platform.solve({x,a:{g:{...g,stack},control:c,kw,series:N,pitch:w.PITCH,mlt,phi:openFlux,circuit:shape.circuit,resistance,ke:openKe,losses}})
   if(!point.ok)return point.message||point.error
   const {result,ke,phi,inductance,inductances}=point
   losses=point.losses
   if(!result.ok)return result.violations[0]||result.errors[0]||'工作点不适用'
   const J=result.current/b/ac
   if(J>x.jMax+1e-9)return '电流密度超限'
   const fill=100*(2*n*s)*pi*sq(d+2*x.coat)/4/geo.net
   return {g:{...g,stack},control:c,kw,branch:b,pitch:w.PITCH,turns:n,series:N,strands:s,wire:d,fill,J,R20,resistance,inductance,inductances,ke,mlt,mltArc:length.arc,phi,Bg,toothB,yokeB,circuit:shape.circuit,result,losses,loaded:point?.loaded,otherLoss:x.otherLoss,
     id:[g.rotor,g.od,g.bore,g.Q,g.poles,stack,c,b,n,s,d].join('-')+shapeKey(g)}
 }
 function barriers(g){
   const extended=g.barrierRadius||g.barrierAngle||g.layerGap
   if(g.structure!=='vee'||!(g.barrierInner||g.barrierOuter||g.barrierShift||extended))return {}
   return {barrierInner:g.barrierInner??0,barrierOuter:g.barrierOuter??0,barrierShift:g.barrierShift??0,
     ...(extended?{barrierAngle:g.barrierAngle??0,barrierRadius:g.barrierRadius??0,layerGap:g.layerGap??0}:{})}
 }
 const rotorKey=g=>g.structure==='spm'?'':'-'+[g.structure,g.magnet,g.arc,g.bridge,g.web,g.vAngle,...Object.values(barriers(g))].join('-')
 const shapeKey=g=>rotorKey(g)+(g.slotShape==='rect'?'':'-'+g.slotShape+'-'+g.slotBottom)
 function cavity(x,g){
   return slots.geometry({shape:g.slotShape||'rect',height:Number((g.slotDepth-.8).toPrecision(14)),top:g.slotWidth,bottom:g.slotBottom,liner:x.liner,separator:x.sep,wedge:x.wedge,opening:g.opening,layers:2})
 }
 function conductors(x,g,geo){
   const wires=one(x.wire,wireList)
   return wires.map(d=>{
     const coat=d+2*x.coat
     const byArea=Math.floor(x.fill/100*geo.net/(pi*sq(coat)/4)+1e-9)
     const packing=slots.pack(geo,{d:coat},2)
     return {d,max:Math.min(byArea,packing.capacity)}
   })
 }
 function rank(all,goal){
   if(!all.length)return []
   const min=(fn)=>all.reduce((m,a)=>Math.min(fn(a),m),Infinity)
   const minP=min(a=>a.result.copper),minL=min(a=>a.g.stack)
   const f=a=>a.result.margin/a.result.available
   const score=a=>goal==='efficiency'?-a.result.efficiency:goal==='short'?a.g.stack:goal==='margin'?-f(a):goal==='copper'?a.result.copper:
     a.result.copper/minP+.42*a.g.stack/minL+.4*(1-f(a))+.025*a.strands
   const sorted=all.sort((a,b)=>score(a)-score(b)||a.result.copper-b.result.copper||a.id.localeCompare(b.id,'en'))
   const result=[],seen=new Set()
   // Avoid filling the shortlist with gauges for the same wound geometry.
   const byShape=a=>a.g.slotShape
   const byPair=a=>[a.g.rotor,a.g.Q,a.g.poles].join('/')
   const separate=sorted[0].g.structure!=='spm'
   const byRotor=a=>rotorKey(a.g)
   for(const key of [a=>[a.g.rotor,a.control],byShape,...(separate?[byRotor]:[]),byPair,a=>[a.g.bore,a.g.stack,a.turns],a=>a.id]){
     const classes=new Set(key===byShape||separate?result.map(a=>String(key(a))):[])
     for(const a of sorted){
       const k=String(key(a))
       if(classes.has(k))continue
       const physical=[a.g.rotor,a.g.bore,a.g.od,a.g.Q,a.g.poles,a.g.stack,a.turns,a.branch,a.wire,a.strands].join('-')+shapeKey(a.g)
       if(seen.has(physical))continue
       classes.add(k)
       seen.add(physical);result.push(a)
       if(result.length>=8)return result
       if(key===byRotor&&result.length>=5)break
     }
   }
   return result
 }
 function generate(input={}){
   const {x,errors}=read(input)
   const model=platform.resolve(x.structure),ipm=model.features.includes('interior')
   const rejected={},all=[],drawings=[],out={x,errors,ipm,rejected,candidates:[],checked:0,passed:0,shapes:0}
   if(errors.length)return out
   const no=msg=>{rejected[msg]=(rejected[msg]||0)+1}
   const reserve=x.mount==='frame'?Math.max(1.5,Math.min(6,x.dia*.025)):0
   out.reserve=reserve
   const od=x.od??Math.min(x.dia-2*reserve,round(x.dia-2*reserve,5))
   if(od+2*reserve>x.dia+1e-8){errors.push('铁心外径加两侧装配余量超过最大外径。');return out}
   const rotors=x.rotor==='auto'?model.rotors:[x.rotor]
   const controls=x.control==='auto'?model.controls:[x.control]
   const shapes=x.slotShape==='auto'?['rect','trap','u']:[x.slotShape]
   const T=x.watts/(pi*x.rpm/30)
   for(const rotor of rotors){
     const outer=rotor==='outer'
     const options=(outer?[.78,.72,.81]:[.54,.61,.67]).map(f=>round(f*od,1))
     if(x.rotorLimit!=null){
       const atLimit=x.rotorLimit+(outer?-2:2)*(x.gap??round(Math.max(.25,od*.005)))
       if(atLimit>=5&&atLimit<od&&atLimit<=1199)options.push(atLimit)
     }
     const bores=one(x.bore,options)
     const pairs=ipm?[[36,8],[24,4],[24,8],[36,6],[12,8],[12,10]]:outer?[[12,14],[12,10],[18,16],[24,22],[12,8],[18,20]]:[[12,10],[12,8],[24,8],[36,6],[18,16],[36,4]]
     const layouts=x.poles!=null||x.Q!=null?
       one(x.Q,[12,18,24,36]).flatMap(q=>one(x.poles,[4,6,8,10,14,16,20,22]).map(p=>[q,p])):pairs
     for(const [Q,poles] of layouts){
       if(poles*x.rpm/120>x.hzLimit){no('基波频率超限');continue}
       const w=winding.solve({Q,POLES:poles,LAYERS:2,PITCH:x.pitch,BRANCH:x.branch??1})
       if(w&&!w.ok){no(w.issues[0]);continue}
       if(w&&w.kw<.55&&x.pitch==null){no('基波绕组系数低于自动筛选值');continue}
       for(const bore of bores)for(const slotShape of shapes)for(const variant of rotorsAround(x)){
         const magnet=x.magnet??round(Math.max(1.1,od*.031),1)
         const shape=layout({...variant,slotShape},outer,od,bore,magnet,Q,poles)
         if(typeof shape==='string'){no(shape);continue}
         const {g,D}=shape
         const loads=outer?[10,6,4.5,15]:[15,10,21]
         const trials=loads.map(tau=>Math.ceil(Math.max(od*.13,2e6*T/(pi*sq(D)*tau))))
         if(x.stackMax!=null)trials.push(x.stackMax)
         const lengths=one(x.stack,trials)
         const geo=cavity(x,g)
         if(geo&&!geo.ok){no(geo.error);continue}
         const wires=conductors(x,g,geo)
         for(const stack of lengths){
           if(stack>(x.stackMax??2000)||stack>2000){no('叠长超限');continue}
           out.shapes++
           const drawing={g:{...g,stack},id:[x.structure,g.rotor,g.bore,Q,poles,stack,g.magnet,g.arc,g.bridge,g.web,g.vAngle].join('-')+shapeKey(g)}
           if(drawings.length<8)drawings.push(drawing)
           const losses=!ipm&&x.losses&&x.fieldModel!=='loaded'?lossModel.solve({settings:x.losses,g:drawing.g,toothB:shape.toothB,
             yokeB:shape.yokeB,statorB:shape.circuit?.statorB,hz:x.rpm*poles/120,rpm:x.rpm}):null
           if(losses&&!losses.ok){
             const why={tableFrequency:'基波频率超出铁损表范围',tableTooth:'齿部磁密超出铁损表范围',tableYoke:'定子轭磁密超出铁损表范围'}
             no(why[losses.errors[0]]||'分项损耗计算所需的尺寸或磁密无效。');continue
           }
           for(const c of controls)for(const b of one(x.branch,w.parallel.filter(v=>v<=2))){
             const scale=keScale(c)
             const perTurn=(Q/3/b)*w.kw*shape.fluxPerMM*stack*(poles/2)*pi/30*x.rpm*scale
             const maxTurns=x.util/100*(x.busMin??x.bus)/(c==='foc'?Math.SQRT2:1)/perTurn
             const counts=one(x.turns,(ipm?[1.05,.88,.72,.58,.44,.32]:[.96,.88,.79,.68,.55]).map(r=>Math.max(1,Math.min(1500,Math.floor(maxTurns*r)))))
             for(const n of counts){
               if(!ipm&&n>maxTurns+1e-9){no('反电势已超过可用电压');continue}
               for(const s of one(x.strands,[1,2,3,4,6])){
                 const wire=wires.find(v=>v.max>=2*n*s)
                 if(!wire){no('净槽面积、槽口或试排不满足');continue}
                 out.checked++
                 const trial=candidate(x,shape,w,c,n,b,s,wire.d,stack,geo,losses)
                 if(typeof trial==='string')no(trial)
                 else all.push(trial)
               }
             }
           }
         }
       }
     }
   }
   out.passed=all.length
   out.candidates=rank(all,x.goal)
   for(const a of out.candidates){
     if(x.control==='auto')a.alternate=compareDrive(x,a)
     if(x.busMin!=null&&x.busMin<x.bus)a.nominal=platform.solve({x,a,bus:x.bus}).result
   }
   out.drawing=drawings[0]
   return out
 }
 function freeze(a){
   const g=a.g
   const v={rotor:g.rotor,od:g.od,bore:g.bore,gap:g.gap,slotDepth:g.slotDepth,slotWidth:g.slotWidth,opening:g.opening,magnet:g.magnet,shaft:g.shaft,stack:g.stack,Q:g.Q,poles:g.poles}
   v.slotShape=g.slotShape
   if(g.slotShape==='trap')v.slotBottom=g.slotBottom
   if(g.rotor==='outer')v.statorYoke=g.yoke
   else if(g.structure==='spm')v.rotorBack=g.back
   else{
     Object.assign(v,{structure:g.structure,ipmSearch:'fixed',arc:Number((100*g.arc).toPrecision(14)),bridge:g.bridge})
     if(g.structure==='vee')Object.assign(v,{web:g.web,vAngle:g.vAngle,
       barrierInner:0,barrierOuter:0,barrierShift:0,barrierAngle:0,barrierRadius:0,layerGap:0},barriers(g))
   }
   if(a.result)Object.assign(v,{pitch:a.pitch,control:a.control,branch:a.branch,turns:a.turns,strands:a.strands,wire:a.wire})
   return v
 }
 // Cross-topology screening preserves the requested load and all user locks.
 // Keep scores within a structure, as each score is normalized to its own pool.
 function screen(input={},structures=platform.catalog.map(m=>m.id)){
   if(!Array.isArray(structures)||!structures.length||structures.some(k=>!platform.resolve(k)))
      throw new TypeError('Unknown machine structure')
   return [...new Set(structures)].map(structure=>generate({...input,structure}))
 }
 root.MMPMDesign={platform,screen,schema,choices,presets,clean,generate,cavity,freeze,wireList}
 if(typeof module!=='undefined'&&module.exports)module.exports=root.MMPMDesign
})(globalThis)
